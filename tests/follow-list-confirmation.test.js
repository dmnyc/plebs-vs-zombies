import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { finalizeEvent, generateSecretKey, getPublicKey } from "nostr-tools";
import { setLazarusSocketFactory } from "../src/lib/lazarus/relays.js";

const secretKey = generateSecretKey();
const pubkey = getPublicKey(secretKey);

const makePk = (n) => n.toString(16).padStart(64, "0");
const makeFollowTags = (count, offset = 1) =>
  Array.from({ length: count }, (_, i) => ["p", makePk(offset + i)]);

function signedKind3(tags, createdAt, content = "") {
  return finalizeEvent(
    {
      kind: 3,
      created_at: createdAt,
      tags,
      content,
    },
    secretKey,
  );
}

// Fake WebSocket factory serving canned responses per relay URL for readLazarusCurrent
function installFakeRelays(relayMap) {
  setLazarusSocketFactory((url) => {
    const behavior = relayMap[url] ?? { outcome: "fail" };
    const socket = {
      readyState: 0,
      onopen: null,
      onmessage: null,
      onerror: null,
      onclose: null,
      send(raw) {
        const msg = JSON.parse(raw);
        if (msg[0] !== "REQ") return;
        const subId = msg[1];
        queueMicrotask(() => {
          if (behavior.outcome === "closed") {
            socket.onmessage?.({
              data: JSON.stringify(["CLOSED", subId, "error"]),
            });
            return;
          }
          for (const ev of behavior.events || []) {
            socket.onmessage?.({ data: JSON.stringify(["EVENT", subId, ev]) });
          }
          socket.onmessage?.({ data: JSON.stringify(["EOSE", subId]) });
        });
      },
      close() {
        socket.readyState = 3;
      },
    };
    queueMicrotask(() => {
      if (behavior.outcome === "fail") {
        socket.onerror?.(new Error("connect failed"));
        return;
      }
      socket.readyState = 1;
      socket.onopen?.();
    });
    return socket;
  });
}

const nostrService = (await import("../src/services/nostrService.js")).default;

beforeEach(() => {
  vi.restoreAllMocks();
  setLazarusSocketFactory(null);
  nostrService.pubkey = pubkey;
  nostrService.signingMethod = "nip07";
  nostrService.extensionConnected = true;
  nostrService.extensionAuthorized = true;
  nostrService.ownEvents.clear();
  nostrService.userRelayList = null;
  nostrService.userRelayListPubkey = null;
  nostrService.followListConflict = null;
  nostrService.lastFollowListEvent = null;
  nostrService.ndk = {
    pool: { relays: new Map() },
    fetchEvents: vi.fn().mockResolvedValue(new Set()),
  };
  vi.spyOn(nostrService, "initialize").mockResolvedValue();
  vi.spyOn(nostrService, "isSigningReady").mockReturnValue(true);
});

afterEach(() => {
  setLazarusSocketFactory(null);
  vi.restoreAllMocks();
});

describe("write-relay kind:3 reads and pre-publish confirmation", () => {
  it("prefers a newer kind:3 from a NIP-65 write relay over a stale default-relay copy", async () => {
    const staleDefault = signedKind3(makeFollowTags(120), 1000);
    const freshWrite = signedKind3(makeFollowTags(80), 2000);

    vi.spyOn(nostrService, "fetchUserRelayList").mockImplementation(async () => {
      const list = {
        readRelays: [],
        writeRelays: ["wss://write.example.com"],
        bothRelays: [],
        lastUpdated: 1500,
      };
      nostrService.userRelayList = list;
      nostrService.userRelayListPubkey = pubkey;
      return list;
    });
    nostrService.ndk.fetchEvents.mockResolvedValue(new Set([staleDefault]));
    installFakeRelays({
      "wss://write.example.com": { outcome: "eose", events: [freshWrite] },
    });

    const follows = await nostrService.getFollowList();
    expect(follows).toHaveLength(80);
    expect(nostrService.lastFollowListEvent.id).toBe(freshWrite.id);
    expect(nostrService.lastFollowListEvent.followCount).toBe(80);
    expect(nostrService.followListConflict).not.toBeNull();
  });

  it("refuses to sign or publish kind:3 when none of the user's NIP-65 write relays answer", async () => {
    const staleDefault = signedKind3(makeFollowTags(100), 1000);
    nostrService.userRelayList = {
      readRelays: [],
      writeRelays: ["wss://write.example.com"],
      bothRelays: [],
      lastUpdated: 900,
    };
    nostrService.userRelayListPubkey = pubkey;
    nostrService.ndk.fetchEvents.mockResolvedValue(new Set([staleDefault]));
    installFakeRelays({
      "wss://write.example.com": { outcome: "fail" },
    });

    const signSpy = vi.spyOn(nostrService, "signEventWithCurrentMethod");
    const pubSpy = vi.spyOn(nostrService, "publishEventToRelays");

    await expect(
      nostrService.createUnfollowEvent([makePk(1)]),
    ).rejects.toThrow(/Could not confirm your current follow list on any of your write relays/i);

    expect(signSpy).not.toHaveBeenCalled();
    expect(pubSpy).not.toHaveBeenCalled();
  });

  it("refuses to sign or publish when relays return a larger drifted kind:3 than scanned", async () => {
    const scanned = signedKind3(makeFollowTags(80), 2000);
    const clobbered = signedKind3(makeFollowTags(120), 2500);

    nostrService.userRelayList = {
      readRelays: [],
      writeRelays: ["wss://write.example.com"],
      bothRelays: [],
      lastUpdated: 1500,
    };
    nostrService.userRelayListPubkey = pubkey;

    // Initial scan observes 80 follows
    installFakeRelays({
      "wss://write.example.com": { outcome: "eose", events: [scanned] },
    });
    expect(await nostrService.getFollowList()).toHaveLength(80);

    // Before purge, another client republishes a stale 120-follow list with a newer timestamp
    installFakeRelays({
      "wss://write.example.com": { outcome: "eose", events: [clobbered] },
    });

    const signSpy = vi.spyOn(nostrService, "signEventWithCurrentMethod");
    const pubSpy = vi.spyOn(nostrService, "publishEventToRelays");

    await expect(
      nostrService.createUnfollowEvent([makePk(1), makePk(2)]),
    ).rejects.toThrow(/Follow list mismatch detected before publishing/i);

    expect(signSpy).not.toHaveBeenCalled();
    expect(pubSpy).not.toHaveBeenCalled();
  });

  it("refuses to publish when relays return an older kind:3 than scanned", async () => {
    const scanned = signedKind3(makeFollowTags(80), 2000);
    const older = signedKind3(makeFollowTags(82), 1500);

    nostrService.userRelayList = {
      readRelays: [],
      writeRelays: ["wss://write.example.com"],
      bothRelays: [],
      lastUpdated: 1500,
    };
    nostrService.userRelayListPubkey = pubkey;

    installFakeRelays({
      "wss://write.example.com": { outcome: "eose", events: [scanned] },
    });
    expect(await nostrService.getFollowList()).toHaveLength(80);

    // Relay now answers with an older event
    installFakeRelays({
      "wss://write.example.com": { outcome: "eose", events: [older] },
    });

    const signSpy = vi.spyOn(nostrService, "signEventWithCurrentMethod");
    await expect(
      nostrService.createUnfollowEvent([makePk(1)]),
    ).rejects.toThrow(/older follow list/i);
    expect(signSpy).not.toHaveBeenCalled();
  });

  it("loads write relays on demand, publishes to them, and supports consecutive batch purges", async () => {
    const initial = signedKind3(
      [["t", "bitcoin"], ...makeFollowTags(50)],
      2000,
    );

    vi.spyOn(nostrService, "fetchUserRelayList").mockImplementation(async () => {
      const list = {
        readRelays: [],
        writeRelays: ["wss://write.example.com"],
        bothRelays: [],
        lastUpdated: 1500,
      };
      nostrService.userRelayList = list;
      nostrService.userRelayListPubkey = pubkey;
      return list;
    });

    let liveEvent = initial;
    installFakeRelays({
      "wss://write.example.com": {
        outcome: "eose",
        get events() {
          return [liveEvent];
        },
      },
    });

    const signSpy = vi
      .spyOn(nostrService, "signEventWithCurrentMethod")
      .mockImplementation(async (draft) => finalizeEvent(draft, secretKey));

    const pubSpy = vi
      .spyOn(nostrService, "publishEventToRelays")
      .mockImplementation(async (signed) => {
        liveEvent = signed;
        return {
          successful: 2,
          failed: 0,
          total: 2,
          accepted: ["wss://write.example.com", "wss://relay.primal.net"],
          rejected: [],
        };
      });

    // Scan first (userRelayList starts null, as on a restored session)
    expect(await nostrService.getFollowList()).toHaveLength(50);

    // Batch 1: unfollow 2
    const res1 = await nostrService.createUnfollowEvent([makePk(1), makePk(2)]);
    expect(res1.success).toBe(true);
    expect(res1.newFollowCount).toBe(48);
    expect(res1.writeRelaysAccepted).toBe(1);
    expect(res1.writeRelaysTotal).toBe(1);
    expect(nostrService.getPublishRelays()).toContain("wss://write.example.com");

    // Batch 2: unfollow 3 more immediately in the same session
    const res2 = await nostrService.createUnfollowEvent([
      makePk(3),
      makePk(4),
      makePk(5),
    ]);
    expect(res2.success).toBe(true);
    expect(res2.newFollowCount).toBe(45);
    // Preserved non-p tags across both batches
    expect(signSpy.mock.calls[1][0].tags[0]).toEqual(["t", "bitcoin"]);
    expect(pubSpy).toHaveBeenCalledTimes(2);
  });

  it("ignores cached userRelayList from a previous account after switching pubkey", () => {
    nostrService.userRelayList = {
      readRelays: [],
      writeRelays: ["wss://other-account.example.com"],
      bothRelays: [],
    };
    nostrService.userRelayListPubkey = "different-pubkey";
    nostrService.pubkey = pubkey;

    expect(nostrService.getPublishRelays()).not.toContain(
      "wss://other-account.example.com",
    );
  });

  it("clamps backupService.applyImportedFollowList created_at above a future-dated live kind:3", async () => {
    const backupService = (await import("../src/services/backupService.js"))
      .default;
    const futureTs = Math.floor(Date.now() / 1000) + 600;
    const futureLive = signedKind3(makeFollowTags(100), futureTs);

    vi.spyOn(nostrService, "fetchCurrentFollowListEvents").mockResolvedValue({
      events: [futureLive],
      mostRecentEvent: futureLive,
      writeRelays: ["wss://write.example.com"],
      writeRelaysAnswered: 1,
      writeAnswers: [],
    });
    vi.spyOn(nostrService, "ensureUserRelayList").mockResolvedValue({
      readRelays: [],
      writeRelays: ["wss://write.example.com"],
      bothRelays: [],
    });

    const signSpy = vi
      .spyOn(nostrService, "signEventWithCurrentMethod")
      .mockImplementation(async (draft) => finalizeEvent(draft, secretKey));
    vi.spyOn(nostrService, "publishEventToRelays").mockResolvedValue({
      successful: 1,
      failed: 0,
      total: 1,
      accepted: ["wss://write.example.com"],
      rejected: [],
    });
    vi.spyOn(nostrService, "getFollowList").mockResolvedValue([makePk(1), makePk(2)]);

    const result = await backupService.applyImportedFollowList({
      pubkey,
      follows: [makePk(1), makePk(2)],
    });

    expect(result.success).toBe(true);
    expect(signSpy).toHaveBeenCalledTimes(1);
    expect(signSpy.mock.calls[0][0].created_at).toBe(futureTs + 1);
  });
});

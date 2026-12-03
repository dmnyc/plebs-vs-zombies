import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SimplePool } from "nostr-tools";
import { beforeEach, describe, expect, it, vi } from "vitest";

const nostrService = (await import("../src/services/nostrService.js")).default;
const zombieService = (await import("../src/services/zombieService.js")).default;

const PUBKEY = "c".repeat(64);
const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);

describe("Zombie Check false-positive fixes", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("fetchLivenessEvents", () => {
    it("runs kind-less and LIVENESS_KINDS concurrently even when kind-less returns a 75d-old event", async () => {
      // Previously, provesAlive() used the 120d threshold, so a 75d-old event
      // skipped LIVENESS_KINDS (e.g. purplepag.es) and caused a false
      // "Possible Infection" in Zombie Check (which uses a 60d cutoff).
      const staleForCheck = { id: "old75", kind: 1, created_at: now() - 75 * DAY, content: "" };
      const recentOnPurple = { id: "new2", kind: 0, created_at: now() - 2 * DAY, content: "" };

      const queries = [];
      const mockNdk = {
        pool: { relays: new Map() },
        subscribe: vi.fn((filter, opts) => {
          queries.push(filter);
          queueMicrotask(() => {
            opts.onEvent(filter.kinds ? recentOnPurple : staleForCheck);
            opts.onEose();
          });
          return { stop: vi.fn() };
        }),
      };

      const events = await nostrService.fetchLivenessEvents(PUBKEY, 10, {
        ndk: mockNdk,
        timeoutMs: 5000,
      });

      expect(queries.some((q) => q.kinds === undefined)).toBe(true);
      expect(queries.some((q) => Array.isArray(q.kinds))).toBe(true);
      expect(events[0].id).toBe("new2");
    });
  });

  describe("getProfileActivityDeep", () => {
    it("uses per-relay scanRelaysForLiveness, includes nprofile relayHints, normalizes URLs, and stops early when alive", async () => {
      const scanCalls = [];
      vi.spyOn(nostrService, "scanRelaysForLiveness").mockImplementation(
        async (relays) => {
          scanCalls.push(relays);
          if (scanCalls.length === 1) {
            // Pass 1 defaults return only a 200d-old event -> must escalate
            return {
              events: [{ id: "stale", kind: 1, created_at: now() - 200 * DAY, pubkey: PUBKEY }],
              reachable: true,
              answeredRelays: 1,
            };
          }
          // Pass 2 (nprofile hints + NIP-65 relays) returns a 1d-old event -> settles alive
          return {
            events: [{ id: "fresh", kind: 1, created_at: now() - 1 * DAY, pubkey: PUBKEY }],
            reachable: true,
            answeredRelays: 1,
          };
        },
      );
      vi.spyOn(SimplePool.prototype, "querySync").mockResolvedValue([
        {
          id: "nip65-old",
          kind: 10002,
          created_at: now() - 400 * DAY,
          tags: [["r", "wss://stale-old-relay.example"]],
        },
        {
          id: "nip65-new",
          kind: 10002,
          created_at: now() - 5 * DAY,
          tags: [
            ["r", "wss://user-read.example", "read"],
            ["r", "wss://user-write.example/", "write"],
            ["r", "wss://relay.primal.net/"], // already in defaults -> deduped
          ],
        },
      ]);
      vi.spyOn(SimplePool.prototype, "close").mockImplementation(() => {});

      const res = await nostrService.getProfileActivityDeep(PUBKEY, 10, null, {
        relayHints: ["wss://hint.example/", "wss://hint.example"],
      });

      expect(res.reachable).toBe(true);
      expect(res.events[0].id).toBe("fresh");
      // Pass 1 (defaults) + Pass 2 (hints + user relays), stopped before Pass 3 (deep)
      expect(scanCalls).toHaveLength(2);
      // Hint comes first, then NIP-65 write relay ahead of read relay, with
      // trailing-slash duplicates & already-queried default relays deduped.
      expect(scanCalls[1]).toEqual([
        "wss://hint.example/",
        "wss://user-write.example/",
        "wss://user-read.example",
      ]);
    });

    it("reports reachable: false when no relay answers across all passes", async () => {
      vi.spyOn(nostrService, "scanRelaysForLiveness").mockResolvedValue({
        events: [],
        reachable: false,
        answeredRelays: 0,
      });
      vi.spyOn(SimplePool.prototype, "querySync").mockResolvedValue([]);
      vi.spyOn(SimplePool.prototype, "close").mockImplementation(() => {});

      const res = await nostrService.getProfileActivityDeep(PUBKEY, 10);

      expect(res.reachable).toBe(false);
      expect(res.events).toEqual([]);
    });
  });

  describe("smartRelayRetry read-relay fallback", () => {
    it("falls back to read relays when a user's NIP-65 list has no write relays", async () => {
      const target = "d".repeat(64);
      nostrService.followsRelayLists.set(target, {
        bothRelays: [],
        writeRelays: [],
        readRelays: ["wss://read-only.example"],
      });
      const spy = vi
        .spyOn(nostrService, "fetchUserActivitySingle")
        .mockResolvedValue([{ id: "e1", kind: 1, created_at: now() - DAY }]);

      try {
        const res = await nostrService.smartRelayRetry([target]);
        expect(spy).toHaveBeenCalledWith(target, ["wss://read-only.example"], 5);
        expect(res.get(target)).toHaveLength(1);
      } finally {
        nostrService.followsRelayLists.delete(target);
      }
    });
  });

  describe("classifyZombies deleted-account cross-validation", () => {
    it("classifies an account as active (not burned) if they posted 14d ago after an older deleted flag", () => {
      const activityData = new Map([
        [PUBKEY, [{ id: "post", kind: 1, created_at: now() - 14 * DAY }]],
      ]);
      const profileData = new Map([
        [
          PUBKEY,
          {
            deleted: true,
            deletionTimeline: {
              markedDeletedAt: now() - 200 * DAY,
              deletionAge: 200 * DAY,
              profileUpdatesAfterDeletion: 0,
            },
          },
        ],
      ]);

      const result = zombieService.classifyZombies(activityData, profileData);
      expect(result.burned).toHaveLength(0);
      expect(result.active.map((u) => u.pubkey)).toContain(PUBKEY);
    });

    it("keeps genuinely deleted accounts as burned when last post was right around deletion", () => {
      const deletedAt = now() - 10 * DAY;
      const activityData = new Map([
        // Goodbye note 5 minutes after marking deleted
        [PUBKEY, [{ id: "bye", kind: 1, created_at: deletedAt + 300 }]],
      ]);
      const profileData = new Map([
        [
          PUBKEY,
          {
            deleted: true,
            deletionTimeline: {
              markedDeletedAt: deletedAt,
              deletionAge: 10 * DAY,
              profileUpdatesAfterDeletion: 0,
            },
          },
        ],
      ]);

      const result = zombieService.classifyZombies(activityData, profileData);
      expect(result.burned.map((u) => u.pubkey)).toContain(PUBKEY);
      expect(result.active).toHaveLength(0);
    });
  });

  describe("standalone public/zombiecheck.html parity", () => {
    const html = readFileSync(
      resolve(process.cwd(), "public/zombiecheck.html"),
      "utf8",
    );

    it("drops empty relay.noswhere.com and uses healthy default relays", () => {
      expect(html).not.toContain("'wss://relay.noswhere.com'");
      expect(html).toContain("'wss://relay.primal.net'");
      expect(html).toContain("'wss://relay.nos.social'");
      expect(html).toContain("'wss://relay.ditto.pub'");
      expect(html).toContain("'wss://relay.nostr.net'");
      expect(html).toContain("'wss://soloco.nl'");
    });

    it("tracks true EOSE reachability and cross-validates deletion against recent activity", () => {
      expect(html).toContain("subscribeSingleRelay");
      expect(html).toContain("if (!anyReachable)");
      expect(html).toContain("newest.created_at > markedDeletedAt + 3600");
      expect(html).toContain("pickBestProfile");
    });
  });
});

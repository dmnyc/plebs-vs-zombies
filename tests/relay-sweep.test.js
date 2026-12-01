import { describe, it, expect } from "vitest";
import { nip19 } from "nostr-tools";
import {
  DEFAULT_RELAYS,
  SWEEP_RELAYS,
  parseArgs,
  normalizePubkey,
  loadPubkeyInput,
  deterministicSample,
  summarizeSweep,
} from "../scripts/relay-sweep.js";

const PK_A = "a".repeat(64);
const PK_B = "b".repeat(64);
const PK_C = "c".repeat(64);
const PK_BURNED = "d".repeat(64);

describe("relay-sweep helpers", () => {
  it("normalizes hex, npub, and nprofile inputs and rejects invalid values", () => {
    const npub = nip19.npubEncode(PK_A);
    const nprofile = nip19.nprofileEncode({ pubkey: PK_B, relays: ["wss://relay.ditto.pub"] });

    expect(normalizePubkey(PK_A.toUpperCase())).toBe(PK_A);
    expect(normalizePubkey(npub)).toBe(PK_A);
    expect(normalizePubkey(nprofile)).toBe(PK_B);
    expect(normalizePubkey("not-a-pubkey")).toBeNull();
    expect(normalizePubkey("")).toBeNull();
  });

  it("parses CLI flags cleanly", () => {
    const opts = parseArgs([
      "--pubkeys",
      "zombies.json",
      "--days",
      "90",
      "--lookback",
      "180",
      "--sample",
      "all",
      "--batch",
      "20",
      "--extra-relays",
      "wss://example.com/,wss://other.net",
      "--out",
      "out.json",
      "--json",
    ]);

    expect(opts.pubkeysFile).toBe("zombies.json");
    expect(opts.days).toBe(90);
    expect(opts.lookback).toBe(180);
    expect(opts.sample).toBe(0);
    expect(opts.batch).toBe(20);
    expect(opts.extraRelays).toEqual(["wss://example.com", "wss://other.net"]);
    expect(opts.outFile).toBe("out.json");
    expect(opts.json).toBe(true);
  });

  it("loads pubkey arrays, Scout JSON exports, and pubkey-keyed maps", () => {
    const npubA = nip19.npubEncode(PK_A);

    const fromArray = loadPubkeyInput([npubA, PK_B, npubA, "junk"]);
    expect(fromArray.pubkeys).toEqual([PK_A, PK_B]);

    const fromScout = loadPubkeyInput({
      zombies: [
        { pubkey: PK_A, type: "fresh", daysSinceActivity: 125 },
        { pubkey: PK_BURNED, type: "burned", daysSinceActivity: 10 },
      ],
    });
    expect(fromScout.pubkeys).toEqual([PK_A, PK_BURNED]);
    expect(fromScout.meta[PK_A]).toEqual({ type: "fresh", days: 125 });
    expect(fromScout.meta[PK_BURNED]).toEqual({ type: "burned", days: 10 });

    const fromMap = loadPubkeyInput({
      [PK_C]: { type: "ancient", days: 400 },
    });
    expect(fromMap.pubkeys).toEqual([PK_C]);
    expect(fromMap.meta[PK_C]).toEqual({ type: "ancient", days: 400 });
  });

  it("samples deterministically for a given seed", () => {
    const items = Array.from({ length: 50 }, (_, i) => `pk-${i}`);
    const s1 = deterministicSample(items, 10, 42);
    const s2 = deterministicSample(items, 10, 42);
    const s3 = deterministicSample(items, 10, 99);

    expect(s1).toHaveLength(10);
    expect(s1).toEqual(s2);
    expect(s1).not.toEqual(s3);
    expect(deterministicSample(items, 0, 42)).toEqual(items);
  });

  it("scores default vs wide coverage, marginal rescues, burned exclusions, and rejections", () => {
    const now = 1_800_000_000;
    const recent = now - 20 * 86400; // alive (< 120d)
    const stale = now - 200 * 86400; // dormant (>= 120d)

    const summary = summarizeSweep({
      pubkeys: [PK_A, PK_B, PK_C, PK_BURNED],
      meta: { [PK_BURNED]: { type: "burned", days: 5 } },
      defaultRelays: ["wss://relay.primal.net", "wss://purplepag.es"],
      cutoffDays: 120,
      now,
      results: {
        "wss://relay.primal.net": {
          connect: true,
          connectMs: 120,
          dropped: false,
          kindless: { ok: 1, rej: {}, events: 2, ms: [200] },
          kinds: { ok: 1, rej: {}, events: 2, ms: [220] },
          newest: { [PK_A]: recent, [PK_C]: stale, [PK_BURNED]: recent },
        },
        "wss://purplepag.es": {
          connect: true,
          connectMs: 150,
          dropped: false,
          kindless: { ok: 0, rej: { "CLOSED:blocked: filters must specify at least one kind": 1 }, events: 0, ms: [100] },
          kinds: { ok: 1, rej: {}, events: 1, ms: [180] },
          newest: { [PK_A]: stale },
        },
        "wss://soloco.nl": {
          connect: true,
          connectMs: 250,
          dropped: false,
          kindless: { ok: 1, rej: {}, events: 1, ms: [300] },
          kinds: { ok: 1, rej: {}, events: 1, ms: [310] },
          // Only soloco has recent evidence for PK_B
          newest: { [PK_B]: recent },
        },
        "wss://relay.dead.example": {
          connect: false,
          connectMs: 7000,
          dropped: false,
          kindless: { ok: 0, rej: {}, events: 0, ms: [] },
          kinds: { ok: 0, rej: {}, events: 0, ms: [] },
          newest: {},
        },
      },
    });

    // PK_BURNED is excluded from false-inactive zombie evaluation
    expect(summary.totalPubkeys).toBe(4);
    expect(summary.burnedCount).toBe(1);
    expect(summary.evaluatedCount).toBe(3);

    // PK_A alive on defaults; PK_B rescued only by soloco.nl; PK_C stale everywhere
    expect(summary.aliveOnDefaults).toBe(1);
    expect(summary.aliveOnWide).toBe(2);
    expect(summary.missedByDefaultsCount).toBe(1);
    expect(summary.neverSeenCount).toBe(0);
    expect(summary.missedByDefaults[0].pubkey).toBe(PK_B);
    expect(summary.missedByDefaults[0].relays).toEqual([{ relay: "wss://soloco.nl", daysAgo: 20 }]);

    // Candidate ranking surfaces soloco.nl with 1 marginal rescue and 1 unique rescue
    expect(summary.candidateRanking).toEqual([
      { url: "wss://soloco.nl", marginalRescues: 1, uniqueToRelay: 1, provenAlive: 1 },
    ]);

    // Unreachable relay reported as blind spot, purplepag.es kind-less rejection surfaced
    expect(summary.unreachableRelays).toEqual(["wss://relay.dead.example"]);
    const purple = summary.relayStats.find((r) => r.url === "wss://purplepag.es");
    expect(purple.kindlessStatus).toContain("CLOSED:blocked");
    expect(purple.kindsStatus).toBe("OK (180ms)");
  });

  it("includes every shipped default relay in the wide sweep set", () => {
    for (const relay of DEFAULT_RELAYS) {
      expect(SWEEP_RELAYS).toContain(relay);
    }
  });
});

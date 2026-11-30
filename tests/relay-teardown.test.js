import { beforeEach, describe, expect, it, vi } from "vitest";

const nostrService = (await import("../src/services/nostrService.js")).default;

const PUBKEY = "a".repeat(64);
const DEFAULT_RELAY = "wss://default.example";

// Fake NDK: a pool of relay doubles, plus subscriptions the test drives by hand.
// A recent event: proves the user alive, so no fallback query follows.
const hit = { id: "hit", created_at: Math.floor(Date.now() / 1000) - 86400 };
const stale = { id: "stale", created_at: Math.floor(Date.now() / 1000) - 300 * 86400 };

function installFakeNdk() {
  const pool = { relays: new Map() };
  const subs = [];
  // NDK keys its pool with a trailing slash; mirror that so these tests catch
  // URL-normalization mismatches against our slash-less configured relays.
  const poolKey = (url) => (url.endsWith("/") ? url : `${url}/`);
  const addRelay = (url) => {
    const relay = { url: poolKey(url), disconnect: vi.fn() };
    pool.relays.set(poolKey(url), relay);
    return relay;
  };
  nostrService.relays = [DEFAULT_RELAY];
  nostrService.ndk = {
    pool,
    subscribe: vi.fn(() => {
      const handlers = {};
      const sub = {
        on: (name, fn) => { handlers[name] = fn; },
        stop: vi.fn(),
        fire: (name, arg) => handlers[name]?.(arg),
      };
      subs.push(sub);
      return sub;
    }),
  };
  return { pool, subs, addRelay };
}

describe("fetchUserActivitySingle relay cleanup", () => {
  let fake;
  beforeEach(() => {
    fake = installFakeNdk();
  });

  it("keeps a shared relay connected until the last concurrent lookup finishes", async () => {
    const shared = fake.addRelay("wss://shared.example");

    const first = nostrService.fetchUserActivitySingle(PUBKEY, ["wss://Shared.example"]);
    const second = nostrService.fetchUserActivitySingle(PUBKEY, ["wss://shared.example"]);

    // Each lookup opens two subscriptions (kind-less + kind list).
    fake.subs[0].fire("event", hit);
    fake.subs[0].fire("eose");
    fake.subs[1].fire("eose");
    await first;
    // Another lookup is still in flight on this relay: must not disconnect.
    expect(shared.disconnect).not.toHaveBeenCalled();
    expect(fake.pool.relays.has("wss://shared.example/")).toBe(true);

    fake.subs[2].fire("event", hit);
    fake.subs[2].fire("eose");
    fake.subs[3].fire("eose");
    await second;
    expect(shared.disconnect).toHaveBeenCalledTimes(1);
    expect(fake.pool.relays.has("wss://shared.example/")).toBe(false);
  });

  it("never disconnects the app's default relays", async () => {
    const def = fake.addRelay(DEFAULT_RELAY);
    const lookup = nostrService.fetchUserActivitySingle(PUBKEY, [DEFAULT_RELAY]);
    fake.subs[0].fire("event", hit);
    fake.subs[0].fire("eose");
    fake.subs[1].fire("eose");
    await lookup;
    expect(def.disconnect).not.toHaveBeenCalled();
    expect(fake.pool.relays.has(`${DEFAULT_RELAY}/`)).toBe(true);
  });

  it("never disconnects a default relay a user lists with a trailing slash or odd casing", async () => {
    const def = fake.addRelay(DEFAULT_RELAY);
    const lookup = nostrService.fetchUserActivitySingle(PUBKEY, [
      `${DEFAULT_RELAY}/`,
      "WSS://DEFAULT.example",
    ]);
    fake.subs[0].fire("event", hit);
    fake.subs[0].fire("eose");
    fake.subs[1].fire("eose");
    await lookup;
    expect(def.disconnect).not.toHaveBeenCalled();
    expect(fake.pool.relays.has(`${DEFAULT_RELAY}/`)).toBe(true);
  });

  it("releases the relay when the subscription errors", async () => {
    const relay = fake.addRelay("wss://flaky.example");
    const lookup = nostrService.fetchUserActivitySingle(PUBKEY, ["wss://flaky.example"]);
    fake.subs[0].fire("error");
    fake.subs[1].fire("error");
    await lookup;
    expect(relay.disconnect).toHaveBeenCalledTimes(1);
  });

  it("still asks with the kind list when the kind-less query only finds stale events, and keeps the newer one", async () => {
    // purplepag.es-style relays reject kind-less filters: the first query sees
    // only old events elsewhere, the kind-list query sees the recent one.
    const lookup = nostrService.fetchUserActivitySingle(PUBKEY, ["wss://p.example"]);
    fake.subs[0].fire("event", stale);
    fake.subs[0].fire("eose");
    await Promise.resolve();
    expect(nostrService.ndk.subscribe).toHaveBeenCalledTimes(2);
    fake.subs[1].fire("event", hit);
    fake.subs[1].fire("eose");
    const events = await lookup;
    expect(events.map((e) => e.id)).toEqual(["hit", "stale"]);
  });

  it("runs a kind-less and a kind-list query concurrently, and keeps the newer event", async () => {
    // purplepag.es-style relays reject kind-less filters: the kind-less query
    // sees only old events elsewhere, the kind-list query sees the recent one.
    const lookup = nostrService.fetchUserActivitySingle(PUBKEY, ["wss://p.example"]);
    const calls = nostrService.ndk.subscribe.mock.calls;
    expect(calls).toHaveLength(2);
    const kindLess = calls.findIndex(([f]) => f.kinds === undefined);
    const kinded = calls.findIndex(([f]) => Array.isArray(f.kinds));
    expect(kindLess).toBeGreaterThanOrEqual(0);
    expect(kinded).toBeGreaterThanOrEqual(0);
    expect(calls[kinded][0].kinds).toContain(10002); // relay-list edits count
    expect(calls[kinded][0].kinds).toContain(30023);

    fake.subs[kindLess].fire("event", stale);
    fake.subs[kindLess].fire("eose");
    fake.subs[kinded].fire("event", hit);
    fake.subs[kinded].fire("eose");
    const events = await lookup;
    expect(events.map((e) => e.id)).toEqual(["hit", "stale"]);
  });

  it("releases a shared relay once, after both queries finish", async () => {
    const relay = fake.addRelay("wss://y.example");
    const lookup = nostrService.fetchUserActivitySingle(PUBKEY, ["wss://y.example"]);
    fake.subs[0].fire("event", hit);
    fake.subs[0].fire("eose");
    await Promise.resolve();
    expect(relay.disconnect).not.toHaveBeenCalled(); // second query still running
    fake.subs[1].fire("eose");
    await lookup;
    expect(relay.disconnect).toHaveBeenCalledTimes(1);
  });
});

describe("closeNonPermanentRelays", () => {
  it("sweeps every non-default relay, spares defaults, and resets refcounts", async () => {
    const fake = installFakeNdk();
    const def = fake.addRelay(DEFAULT_RELAY);
    const a = fake.addRelay("wss://a.example");
    const b = fake.addRelay("wss://b.example");

    // Lookup in flight on a — sweep happens mid-flight (user hits Stop).
    const inFlight = nostrService.fetchUserActivitySingle(PUBKEY, ["wss://a.example"]);
    nostrService.closeNonPermanentRelays();

    expect(a.disconnect).toHaveBeenCalledTimes(1);
    expect(b.disconnect).toHaveBeenCalledTimes(1);
    expect(def.disconnect).not.toHaveBeenCalled();
    expect([...fake.pool.relays.keys()]).toEqual([`${DEFAULT_RELAY}/`]);

    // The swept lookup's own later cleanup must no-op safely, not double-disconnect.
    fake.subs[0].fire("event", hit);
    fake.subs[0].fire("eose");
    fake.subs[1].fire("eose");
    await inFlight;
    expect(a.disconnect).toHaveBeenCalledTimes(1);
  });

  it("is a no-op before NDK exists", () => {
    nostrService.ndk = null;
    expect(() => nostrService.closeNonPermanentRelays()).not.toThrow();
  });
});

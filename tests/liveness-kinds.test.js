import { beforeEach, describe, expect, it, vi } from "vitest";

const nostrService = (await import("../src/services/nostrService.js")).default;

const PUBKEY = "b".repeat(64);
const now = () => Math.floor(Date.now() / 1000);
const ev = { id: "e", kind: 10000, created_at: now() - 86400, content: "" };
const stale = { id: "s", kind: 1, created_at: now() - 300 * 86400, content: "" };

function installNdk(answer) {
  const fetchEvents = vi.fn(async (filter) => new Set(answer(filter).map((e) => ({ ...e }))));
  nostrService.ndk = { fetchEvents, pool: { relays: new Map() } };
  nostrService.initialize = vi.fn(async () => {});
  nostrService.relaySetFor = vi.fn(() => undefined);
  return fetchEvents;
}

describe("aggressiveActivityRetry", () => {
  beforeEach(() => vi.useRealTimers());

  it("asks for every kind, so a lone mute-list edit proves liveness", async () => {
    const fetchEvents = installNdk((f) => (f.kinds ? [] : [ev]));
    const res = await nostrService.aggressiveActivityRetry([PUBKEY]);
    expect(fetchEvents.mock.calls.some(([f]) => f.kinds === undefined)).toBe(true);
    expect(res.get(PUBKEY)).toHaveLength(1);
  });

  it("also asks with the explicit kind list, for relays that reject kind-less filters", async () => {
    const fetchEvents = installNdk((f) => (f.kinds ? [ev] : []));
    const res = await nostrService.aggressiveActivityRetry([PUBKEY]);
    const kinded = fetchEvents.mock.calls.find(([f]) => f.kinds)?.[0];
    expect(kinded.kinds).toContain(10000);
    expect(res.get(PUBKEY)).toHaveLength(1);
  });

  it("keeps the newer event when kind-less only finds stale ones", async () => {
    // purplepag.es rejects kind-less filters, so its recent event is only
    // reachable through the kind-list query.
    installNdk((f) => (f.kinds ? [ev] : [stale]));
    const res = await nostrService.aggressiveActivityRetry([PUBKEY]);
    expect(res.get(PUBKEY).map((e) => e.id).sort()).toEqual(["e", "s"]);
  });

  it("does not lose the other query's results when one times out", async () => {
    installNdk((f) => {
      if (!f.kinds) throw new Error("boom");
      return [ev];
    });
    const res = await nostrService.aggressiveActivityRetry([PUBKEY]);
    expect(res.get(PUBKEY)).toHaveLength(1);
  });
});

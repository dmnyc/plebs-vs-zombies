import { beforeEach, describe, expect, it, vi } from "vitest";

const nostrService = (await import("../src/services/nostrService.js")).default;

const PUBKEY = "b".repeat(64);
const ev = { id: "e", kind: 10000, created_at: 123, content: "" };

function installNdk(answers) {
  const fetchEvents = vi.fn(async () => new Set(answers.shift() ?? []));
  nostrService.ndk = { fetchEvents, pool: { relays: new Map() } };
  nostrService.initialize = vi.fn(async () => {});
  nostrService.relaySetFor = vi.fn(() => undefined);
  return fetchEvents;
}

describe("aggressiveActivityRetry", () => {
  beforeEach(() => vi.useRealTimers());

  it("asks for every kind first, so a lone mute-list edit proves liveness", async () => {
    const fetchEvents = installNdk([[ev]]);
    const res = await nostrService.aggressiveActivityRetry([PUBKEY]);
    expect(fetchEvents).toHaveBeenCalledTimes(1);
    expect(fetchEvents.mock.calls[0][0].kinds).toBeUndefined();
    expect(res.get(PUBKEY)).toHaveLength(1);
  });

  it("falls back to the explicit kind list when the kind-less query is empty", async () => {
    const fetchEvents = installNdk([[], [ev]]);
    const res = await nostrService.aggressiveActivityRetry([PUBKEY]);
    expect(fetchEvents.mock.calls[1][0].kinds).toContain(10000);
    expect(res.get(PUBKEY)).toHaveLength(1);
  });
});

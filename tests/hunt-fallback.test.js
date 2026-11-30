import { beforeEach, describe, expect, it, vi } from "vitest";

const ns = vi.hoisted(() => ({
  getFollowList: vi.fn(),
  fetchFollowsRelayLists: vi.fn(async () => new Map()),
  getProfilesActivity: vi.fn(),
  smartRelayRetry: vi.fn(),
  aggressiveActivityRetry: vi.fn(),
  getProfileMetadata: vi.fn(async () => new Map()),
}));
vi.mock("../src/services/nostrService.js", () => ({ default: ns }));
vi.mock("../src/services/nostrService", () => ({ default: ns }));
vi.mock("../src/services/immunityService", () => ({
  default: {
    init: vi.fn(async () => {}),
    getImmunePubkeys: () => [],
    hasImmunity: () => false,
    filterImmuneZombies: (z) => z,
  },
}));

const zombieService = (await import("../src/services/zombieService.js")).default;

const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);
const ev = (daysAgo) => [{ id: "e", kind: 1, created_at: now() - daysAgo * DAY }];
const pk = (n) => n.toString(16).padStart(64, "0");
const [STALE, GONE, FRESH] = [pk(1), pk(2), pk(3)];

let classified;

beforeEach(() => {
  vi.restoreAllMocks();
  Object.values(ns).forEach((f) => f.mockReset?.());
  ns.fetchFollowsRelayLists.mockResolvedValue(new Map());
  ns.getProfileMetadata.mockResolvedValue(new Map());
  ns.getFollowList.mockResolvedValue([STALE, GONE, FRESH]);
  // Broad scan finds nothing for any of them.
  ns.getProfilesActivity.mockResolvedValue(
    new Map([[STALE, []], [GONE, []], [FRESH, []]]),
  );
  classified = null;
  vi.spyOn(zombieService, "storeScanResults").mockResolvedValue();
  const real = zombieService.classifyZombies.bind(zombieService);
  vi.spyOn(zombieService, "classifyZombies").mockImplementation((map, ...rest) => {
    classified = map;
    return real(map, ...rest);
  });
});

describe("scanForZombies fallback", () => {
  it("still runs the aggressive fallback when smart retry found only stale events", async () => {
    ns.smartRelayRetry.mockResolvedValue(
      new Map([[STALE, ev(400)], [GONE, []], [FRESH, ev(2)]]),
    );
    ns.aggressiveActivityRetry.mockImplementation(async (keys) => {
      return new Map(keys.map((k) => [k, k === STALE ? ev(5) : []]));
    });

    await zombieService.scanForZombies(true, null, false);

    const asked = ns.aggressiveActivityRetry.mock.calls[0][0];
    expect(asked.sort()).toEqual([STALE, GONE].sort()); // fresh proof ends the search
    expect(classified.get(STALE)[0].created_at).toBeGreaterThan(now() - 10 * DAY);
  });

  it("never replaces newer evidence with staler fallback results", async () => {
    ns.smartRelayRetry.mockResolvedValue(
      new Map([[STALE, ev(200)], [GONE, []], [FRESH, ev(2)]]),
    );
    ns.aggressiveActivityRetry.mockImplementation(async (keys) =>
      new Map(keys.map((k) => [k, k === STALE ? ev(300) : []])),
    );

    await zombieService.scanForZombies(true, null, false);

    const newest = classified.get(STALE)[0].created_at;
    expect(newest).toBeGreaterThan(now() - 250 * DAY); // kept the 200-day event
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { nip19, generateSecretKey } from "nostr-tools";

// A private key pasted into a search box used to be sent to two outside search
// services as if it were a name.
const primal = vi.hoisted(() => ({ searchUsers: vi.fn(async () => []) }));
const brainstorm = vi.hoisted(() => ({ searchPubkeys: vi.fn(async () => []) }));
const relays = vi.hoisted(() => ({
  ndk: null,
  initialize: vi.fn(async () => {}),
  getProfileMetadata: vi.fn(async () => new Map()),
}));
vi.mock("../src/services/primalCacheService", () => ({ default: primal }));
vi.mock("../src/services/brainstormSearchService", () => brainstorm);
vi.mock("../src/services/nostrService", () => ({ default: relays }));

const { holdsSecret, SECRET_WARNING } = await import("../src/utils/secrets.js");
const profileSearchService = (await import("../src/services/profileSearchService.js")).default;
const ProfileSearchInput = (await import("../src/components/ProfileSearchInput.vue")).default;
const DashboardView = (await import("../src/views/DashboardView.vue")).default;

const nsec = nip19.nsecEncode(generateSecretKey());
const ncryptsec = "ncryptsec1qgg9947rlpvqu76pj5ecreduf9jxhselq2nae2kghhvd5g7dgjtcxfqtd67p9m0w57lspw8gsq6yphnm8623nsl8xn9j4jdzz84zm3frztj3z7s35vpzmqf6ksu8r89qk5z2zxfmu5gv8th8wclt0h4p";
const pasted = {
  "a private key": nsec,
  "a password-protected one": ncryptsec,
  "one in capitals": nsec.toUpperCase(),
  "one with a prefix": `nostr:${nsec}`,
  "one inside other text": `my key is ${nsec} thanks`,
};

const nothingLeft = () => {
  expect(primal.searchUsers).not.toHaveBeenCalled();
  expect(brainstorm.searchPubkeys).not.toHaveBeenCalled();
  expect(relays.initialize).not.toHaveBeenCalled();
  expect(relays.getProfileMetadata).not.toHaveBeenCalled();
};

/** The search box without a page around it. */
function searchBox(value) {
  const box = { ...ProfileSearchInput.data(), ...ProfileSearchInput.methods, $emit: vi.fn(), $refs: {} };
  box.inputValue = value;
  return box;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("holdsSecret", () => {
  it.each(Object.entries(pasted))("spots %s", (_, text) => {
    expect(holdsSecret(text)).toBe(true);
  });

  it("leaves names and public identifiers alone", () => {
    for (const text of ["satoshi", "nsec", "Nsecurity", "_@example.com", nip19.npubEncode("a".repeat(64)), "a".repeat(64), "", null, undefined]) {
      expect(holdsSecret(text)).toBe(false);
    }
  });
});

describe("the name search", () => {
  it.each(Object.entries(pasted))("sends nothing for %s", async (_, text) => {
    expect(await profileSearchService.searchProfiles(text, 15)).toEqual([]);
    nothingLeft();
  });

  it("still searches for a name", async () => {
    primal.searchUsers.mockResolvedValueOnce([]);
    relays.ndk = null;
    await profileSearchService.searchProfiles("satoshi", 15);
    expect(primal.searchUsers).toHaveBeenCalledWith("satoshi", 15);
    expect(brainstorm.searchPubkeys).toHaveBeenCalledWith("satoshi", 15);
  });
});

describe("the search box", () => {
  it.each(Object.entries(pasted))("warns about %s and looks nothing up", async (_, text) => {
    const box = searchBox(text);
    await box.handleInput();
    expect(box.validationMessage).toBe(SECRET_WARNING);
    expect(box.validationState).toBe("error");
    expect(box.showDropdown).toBe(false);
    expect(box.searching).toBe(false);

    expect(await box.validateAndFetch()).toEqual({ valid: false, error: SECRET_WARNING });
    nothingLeft();
  });
});

describe("the dashboard's tools", () => {
  const dashboard = (toolSearch) => ({
    ...DashboardView.methods,
    toolProfile: null,
    toolSearch,
    $router: { push: vi.fn() },
    $emit: vi.fn(),
  });

  it("never put a private key in the page address", () => {
    const view = dashboard(nsec);
    view.goToZombieCheck();
    view.goToScoutMode();
    expect(view.$router.push).not.toHaveBeenCalled();
  });

  it("still pass a name along", () => {
    const view = dashboard("satoshi");
    view.goToZombieCheck();
    view.goToScoutMode();
    expect(view.$router.push.mock.calls).toEqual([
      [{ path: "/zombiecheck", query: { q: "satoshi" } }],
      [{ path: "/scout", query: { q: "satoshi" } }],
    ]);
  });
});

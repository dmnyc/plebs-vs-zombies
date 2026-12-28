import { beforeEach, describe, expect, it, vi } from "vitest";

// Signing in without local backups used to publish the newest relay backup's
// follow list over the live one, without asking.
const memory = vi.hoisted(() => new Map());
vi.mock("localforage", () => ({
  default: {
    config: () => {},
    getItem: async (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: async (key, value) => { memory.set(key, value); },
    removeItem: async (key) => { memory.delete(key); },
  },
}));

vi.mock("../src/services/nostrService", () => ({
  default: { pubkey: "abc123" },
}));

const relay = vi.hoisted(() => ({ data: {} }));
vi.mock("../src/services/relayStorage", () => ({
  default: {
    listDataTypes: async () => Object.keys(relay.data),
    fetch: async (dTag) => structuredClone(relay.data[dTag] ?? null),
    publish: vi.fn(),
  },
}));

const settings = vi.hoisted(() => {
  const stub = () => ({ updateSettings: vi.fn(), getSettings: () => ({}) });
  return { batch: stub(), other: stub(), sync: vi.fn() };
});
vi.mock("../src/services/settings/batchSettings", () => ({ default: settings.batch }));
vi.mock("../src/services/settings/zombieClassificationSettings", () => ({ default: settings.other }));
vi.mock("../src/services/settings/scanSettings", () => ({ default: settings.other }));
vi.mock("../src/services/settings/relayConfigSettings", () => ({ default: settings.other }));
vi.mock("../src/services/settings/preferencesSettings", () => ({ default: settings.other }));
vi.mock("../src/services/settings/immunityListSettings", () => ({ default: settings.other }));
vi.mock("../src/services/syncManager", () => ({ default: { syncAll: settings.sync, register: vi.fn() } }));

const backupService = (await import("../src/services/backupService.js")).default;
const relayBackupService = (await import("../src/services/settings/relayBackupService.js")).default;

let applyFollowList;
beforeEach(() => {
  memory.clear();
  backupService.clearCache();
  vi.stubGlobal("localStorage", { getItem: () => null });
  settings.batch.updateSettings.mockClear();
  applyFollowList = vi
    .spyOn(backupService, "applyImportedFollowList")
    .mockResolvedValue({ success: true });
  applyFollowList.mockClear();
  relay.data = {
    "backup-1784637518:0": {
      version: 2,
      timestamp: 1784637518,
      totalChunks: 2,
      backupData: {
        settings: { batchSettings: { batchSize: 30 } },
        followList: { pubkey: "abc123", timestamp: 1784637518000, followCount: 3, follows: ["a", "b"] },
      },
    },
    "backup-1784637518:1": { follows: ["c"] },
  };
});

describe("signing in without local backups", () => {
  it("recovers settings but never publishes the old follow list", async () => {
    await backupService.init();
    expect(settings.batch.updateSettings).toHaveBeenCalledWith({ batchSize: 30 }, false);
    expect(applyFollowList).not.toHaveBeenCalled();
  });

  it("keeps the old list as a local backup, so the next sign-in skips recovery", async () => {
    await backupService.init();
    const backups = await backupService.getBackups(true);
    expect(backups).toHaveLength(1);
    expect(backups[0].follows).toEqual(["a", "b", "c"]);
    expect(backups[0].notes).toMatch(/^Copied from relay backup/);
    expect(backups[0].isRestored).toBeUndefined();

    await backupService.init();
    expect(settings.batch.updateSettings).toHaveBeenCalledTimes(1);
  });
});

describe("restoring a relay backup the user confirmed", () => {
  it("publishes the full follow list", async () => {
    const result = await relayBackupService.restoreBackup("backup-1784637518:0", { publishFollowList: true });
    expect(applyFollowList).toHaveBeenCalledTimes(1);
    expect(applyFollowList.mock.calls[0][0].follows).toEqual(["a", "b", "c"]);
    expect(result.followListRestored).toBe(true);
    expect((await backupService.getBackups(true))[0].isRestored).toBe(true);
  });
});

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildShareNote,
  ZOMBIECHECK_BASE_URL,
} from "../src/lib/sharing/noteText.js";
import { loadImageAsBase64 } from "../src/services/imageUpload.js";

const aliveResult = {
  emoji: "🫀",
  label: "Alive!",
  detail: "Active — last seen less than a day ago.",
  deletionStatus: { icon: "✅", text: "No deletion request found." },
  displayName: "Wallet of Satoshi",
  profile: {
    pubkey: "a".repeat(64),
    npub: "npub1hcwcj72example000000000000000000000000000j4h9rq",
    name: "wallet",
  },
};

const zombieResult = {
  emoji: "💀",
  label: "Ancient Zombie",
  detail: "Gone for 2 years, 3 months.",
  deletionStatus: { icon: "⚠️", text: "This profile is currently flagged as deleted." },
  displayName: "Ghost Account",
  profile: {
    pubkey: "b".repeat(64),
    npub: "npub1ghostexample00000000000000000000000000000000",
    name: "ghost",
  },
};

describe("buildShareNote", () => {
  it("opens first-person with the subject as a bare nostr: mention", () => {
    const { content } = buildShareNote(aliveResult);
    const firstLine = content.split("\n")[0];
    expect(firstLine).toBe(
      "I just ran a zombie check on nostr:npub1hcwcj72example000000000000000000000000000j4h9rq and here's what I found:",
    );
  });

  it("states the verdict on its own line, then detail and deletion status", () => {
    const { content } = buildShareNote(zombieResult);
    const lines = content.split("\n");
    expect(lines[2]).toBe("💀 Ancient Zombie");
    expect(content).toContain("Gone for 2 years, 3 months.");
    expect(content).toContain("⚠️ This profile is currently flagged as deleted.");
  });

  it("links back to the bare tool URL — the subject already rides in the mention", () => {
    const { content } = buildShareNote(aliveResult);
    expect(content).toContain(
      `Run your own zombie check: ${ZOMBIECHECK_BASE_URL}`,
    );
    expect(content).not.toContain("?npub=");
  });

  it("appends the image URL on its own line so clients render it", () => {
    const imageUrl = "https://blossom.nostr.build/abc123.png";
    const { content } = buildShareNote(aliveResult, { imageUrl });
    const lines = content.split("\n");
    const urlIndex = lines.indexOf(imageUrl);
    expect(urlIndex).toBeGreaterThan(0);
    expect(lines[urlIndex - 1]).toBe("");
  });

  it("omits the image section when no image was uploaded", () => {
    const { content } = buildShareNote(aliveResult);
    expect(content).not.toMatch(/https?:\/\/blossom/);
  });

  it("tags the subject first when a pubkey is present", () => {
    const { tags } = buildShareNote(aliveResult);
    expect(tags[0]).toEqual(["p", aliveResult.profile.pubkey]);
    expect(tags).toContainEqual(["t", "ZombieCheck"]);
    expect(tags).toContainEqual(["t", "PlebsVsZombies"]);
    expect(tags).toContainEqual(["client", "Plebs vs. Zombies"]);
  });

  it("leaves out the p-tag when the profile has no pubkey", () => {
    const { tags } = buildShareNote({
      ...aliveResult,
      profile: { npub: aliveResult.profile.npub },
    });
    expect(tags.every(([name]) => name !== "p")).toBe(true);
  });

  it("falls back to a plain name only when there is no npub to mention", () => {
    const { content } = buildShareNote({
      ...aliveResult,
      displayName: "",
      profile: { pubkey: aliveResult.profile.pubkey },
    });
    expect(content).toContain(
      "I just ran a zombie check on Anonymous and here's what I found:",
    );
    expect(content).toContain(`Run your own zombie check: ${ZOMBIECHECK_BASE_URL}`);
  });
});

describe("loadImageAsBase64", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("falls back to direct CORS fetch when image proxies fail (e.g. Imgur 429 to wsrv.nl)", async () => {
    const avatarUrl = "https://i.imgur.com/ziUXMu9.jpg";
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const fetchMock = vi.fn(async (input) => {
      const requested = String(input);
      if (requested === avatarUrl) {
        return new Response(jpegBytes, {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      }
      return new Response(
        JSON.stringify({
          status: "error",
          code: 404,
          message: "The requested URL returned error: 429",
        }),
        {
          status: 404,
          headers: { "content-type": "application/json" },
        },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const dataUrl = await loadImageAsBase64(avatarUrl, true);
    expect(dataUrl).toBe("data:image/jpeg;base64,/9j/2Q==");
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock).toHaveBeenLastCalledWith(avatarUrl);
  });

  it("returns null when all proxy and direct attempts fail", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    const dataUrl = await loadImageAsBase64(
      "https://example.invalid/missing.png",
      true,
    );
    expect(dataUrl).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe("Zombie Check Mutable-parity redesign", () => {
  const root = resolve(process.cwd());
  const vueSrc = readFileSync(
    resolve(root, "src/components/ZombieCheck.vue"),
    "utf8",
  );
  const htmlSrc = readFileSync(
    resolve(root, "public/zombiecheck.html"),
    "utf8",
  );

  it("ships the Zombie Check wordmark asset", () => {
    expect(existsSync(resolve(root, "public/zombie_check_wordmark.svg"))).toBe(
      true,
    );
  });

  for (const [label, src] of [
    ["ZombieCheck.vue", vueSrc],
    ["public/zombiecheck.html", htmlSrc],
  ]) {
    it(`${label} uses the 540x540 (1080x1080 @ 2x) dark share frame with the wordmark and PVZ footer`, () => {
      expect(src).toContain("width: 540px");
      expect(src).toContain("height: 540px");
      expect(src).toContain("/zombie_check_wordmark.svg");
      expect(src).toContain("#14161d 0%, #0e0f14 100%");
      expect(src).toContain("plebsvszombies.cc/zombiecheck");
    });

    it(`${label} keeps the PVZ-only byline in the result card and omits Mutable branding`, () => {
      expect(src).toContain('src="/logo.svg"');
      expect(src).toContain("Plebs vs. Zombies");
      expect(src).not.toContain("mutable_logo");
      expect(src).not.toContain("mutable.top");
      expect(src).toContain("top = '0.5em'");
      expect(src).not.toContain("watermark.remove()");
    });

    it(`${label} uses Mutable's translucent verdict tints and unconditional anatomical heart SVG`, () => {
      expect(src).toContain("border-green-500/40 bg-green-500/10");
      expect(src).toContain("/heart-anatomical.svg");
      expect(src).not.toContain("supportsAnatomicalHeart");
    });
  }
});

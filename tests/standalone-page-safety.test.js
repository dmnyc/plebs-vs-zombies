import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as NostrTools from "nostr-tools";

// The two standalone pages build HTML from profiles that strangers write, and
// have boxes people paste keys into. These tests run each page's own script
// against a bare-bones page.
const nsec = NostrTools.nip19.nsecEncode(NostrTools.generateSecretKey());
const ncryptsec = "ncryptsec1qgg9947rlpvqu76pj5ecreduf9jxhselq2nae2kghhvd5g7dgjtcxfqtd67p9m0w57lspw8gsq6yphnm8623nsl8xn9j4jdzz84zm3frztj3z7s35vpzmqf6ksu8r89qk5z2zxfmu5gv8th8wclt0h4p";
const pubkey = "a".repeat(64);

function fakeElement() {
  const classes = new Set();
  return {
    value: "",
    textContent: "",
    innerHTML: "",
    style: {},
    dataset: {},
    children: [],
    listeners: {},
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      toggle: (name, on = !classes.has(name)) => (on ? classes.add(name) : classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    addEventListener(type, run) { this.listeners[type] = run; },
    appendChild(child) { this.children.push(child); return child; },
    querySelector: () => null,
    querySelectorAll: () => [],
    setAttribute() {},
    focus() {},
  };
}

/** Run one page's inline script and hand back its elements and its scope. */
function openPage(file, { search = "", globals = {} } = {}) {
  const html = readFileSync(resolve(__dirname, "../public", file), "utf8");
  const script = [...html.matchAll(/<script(?: type="module")?>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1])
    .sort((a, b) => b.length - a.length)[0]
    .replace(/^\s*import .*$/gm, "");

  const elements = {};
  const byId = (id) => (elements[id] ??= fakeElement());
  const network = { sockets: [], fetches: [], queries: [] };
  class FakePool {
    async querySync(relays, filter) { network.queries.push(filter); return []; }
    subscribeMany() { return { close() {} }; }
    publish() { return []; }
    close() {}
  }
  const context = vm.createContext({
    document: {
      getElementById: byId,
      querySelector: () => ({ value: "npub" }),
      querySelectorAll: () => [],
      createElement: fakeElement,
      addEventListener() {},
      body: fakeElement(),
    },
    location: { search, pathname: `/${file}`, origin: "https://plebsvszombies.cc" },
    WebSocket: class { constructor(url) { network.sockets.push({ url, sent: [] }); } send() {} close() {} },
    fetch: async (...args) => { network.fetches.push(args); return { ok: false }; },
    SimplePool: FakePool,
    window: { NostrTools: { ...NostrTools, SimplePool: FakePool } },
    navigator: {},
    html2canvas: async () => null,
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    URL,
    URLSearchParams,
    AbortSignal,
    ...NostrTools,
    ...globals,
  });
  vm.runInContext(script, context, { filename: file });
  return { byId, network, run: (code) => vm.runInContext(code, context) };
}

const quiet = (network) => {
  expect(network.sockets).toEqual([]);
  expect(network.fetches).toEqual([]);
  expect(network.queries).toEqual([]);
};

afterEach(() => {
  vi.useRealTimers();
});

describe("the standalone Zombie Check page", () => {
  it.each([["nsec", nsec], ["ncryptsec", ncryptsec]])("sends nothing when an %s is pasted", async (_, key) => {
    vi.useFakeTimers();
    const { byId, network } = openPage("zombiecheck.html", { globals: { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout } });
    byId("npub-input").value = key;
    byId("npub-input").listeners.input();
    await vi.advanceTimersByTimeAsync(5000);
    expect(byId("error").textContent).toMatch(/private key/);

    await byId("check-btn").listeners.click();
    expect(byId("error").textContent).toMatch(/private key/);
    expect(byId("check-btn").disabled).toBe(false);
    quiet(network);
  });

  it("sends nothing when the key arrives in the link", async () => {
    const { byId, network } = openPage("zombiecheck.html", { search: `?q=${nsec}` });
    await vi.waitFor(() => expect(byId("error").textContent).toMatch(/private key/));
    quiet(network);
  });

  it("clears the warning and searches once a name is typed", async () => {
    vi.useFakeTimers();
    const { byId, network } = openPage("zombiecheck.html", { globals: { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout } });
    const input = byId("npub-input");
    input.value = nsec;
    input.listeners.input();
    input.value = "satoshi";
    input.listeners.input();
    expect(byId("error").textContent).toBe("");
    await vi.advanceTimersByTimeAsync(500);
    expect(network.sockets.map((s) => s.url)).toEqual(["wss://cache2.primal.net/v1"]);
  });

  it("shows a crafted picture address as an address, not as code", () => {
    const { byId, run } = openPage("zombiecheck.html");
    run(`renderSearchResults([{
      pubkey: "${pubkey}",
      name: "<b>mallory</b>",
      picture: 'x" onerror="alert(1)" title="',
      nip05: '"><script>alert(2)</scr' + 'ipt>',
    }])`);
    const row = byId("search-results").children[0].innerHTML;
    expect(row).toContain('src="x&quot; onerror=&quot;alert(1)&quot; title=&quot;"');
    expect(row.match(/onerror="/g)).toHaveLength(1); // the page's own fallback
    expect(row).not.toMatch(/<b>|<script/);
  });

  it("leaves an ordinary picture address working", () => {
    const { byId, run } = openPage("zombiecheck.html");
    run(`renderSearchResults([{ pubkey: "${pubkey}", name: "alice", picture: "https://example.com/a.png" }, { pubkey: "${pubkey}" }])`);
    const [alice, nobody] = byId("search-results").children.map((row) => row.innerHTML);
    expect(alice).toContain('src="https://example.com/a.png"');
    expect(nobody).toContain('src="/default-avatar.svg"');
  });
});

describe("the standalone Resurrector page", () => {
  it("shows a deleted profile as text, never as HTML", () => {
    const { byId, run } = openPage("resurrector.html");
    run(`deletedProfiles = [{
      eventId: "${"e".repeat(64)}",
      createdAt: 1700000000,
      metadata: { name: "<img src=x onerror=alert(1)>", about: "</pre><script>alert(2)</scr" + "ipt>", deleted: true },
    }]; displayResults(null);`);
    const html = byId("results-section").innerHTML;
    expect(html).not.toMatch(/<img|<script/);
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("Event ID: eeeeeeeeeeeeeeee...");
  });

  it.each([
    ["an nsec", nsec],
    ["an ncryptsec", ncryptsec],
    ["a prefixed nsec", `nostr:${nsec}`],
    ["anything that isn't a public key", "satoshi"],
  ])("never sends %s to the relays from the public key box", async (_, text) => {
    const { byId, network, run } = openPage("resurrector.html");
    byId("npub-input").value = text;
    run("pool = new window.NostrTools.SimplePool()");
    byId("relay-input").value = "wss://relay.example.com";
    await run("scanProfile()");
    quiet(network);
  });

  it("still scans a public key", async () => {
    const { byId, network, run } = openPage("resurrector.html");
    byId("npub-input").value = NostrTools.nip19.npubEncode(pubkey);
    run("pool = new window.NostrTools.SimplePool()");
    byId("relay-input").value = "wss://relay.example.com";
    await run("scanProfile()");
    expect(network.queries).toEqual([{ kinds: [0], authors: [pubkey] }]);
  });
});

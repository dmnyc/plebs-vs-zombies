#!/usr/bin/env node
/**
 * Relay coverage & false-zombie verification sweep — dev tool (#100 item 8).
 *
 * Unlike scripts/relay-health.js (which probes connectivity with a generic
 * `{ kinds: [0], limit: 5 }` query), this script measures real liveness
 * coverage across a wide set of public relays for a specific set of pubkeys:
 *
 *   - Verify a Hunt/Scout zombie export against ~25+ relays to measure the
 *     false-zombie rate and see which relays hold missed recent events.
 *   - Sample an account's follow list (kind 3) to compare shipped default
 *     relays against candidate additions.
 *   - Probe both kind-less and explicit kind-list queries per relay so filter
 *     rejections (e.g. purplepag.es requiring `kinds`, or relays requiring
 *     NIP-42 auth) show up explicitly.
 *
 * Usage:
 *   node scripts/relay-sweep.js --pubkeys zombies.json [--days 120] [--out sweep.json]
 *   node scripts/relay-sweep.js --npub npub1... [--sample 250] [--days 120]
 *   node scripts/relay-sweep.js --pubkey npub1... [--pubkey <hex>]
 *
 * Accepted --pubkeys JSON formats:
 *   1. Array of hex pubkeys or npubs: ["<hex>", "npub1..."]
 *   2. Scout export object: { zombies: [{ pubkey, type, daysSinceActivity }, ...] }
 *   3. Map keyed by pubkey: { "<hex>": { type, days }, ... }
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";
import { nip19 } from "nostr-tools";

const HEX_PUBKEY_RE = /^[0-9a-f]{64}$/i;
const ORIGIN = "https://plebsvszombies.cc";

// Mirrors LIVENESS_KINDS in src/services/nostrService.js.
export const LIVENESS_KINDS = [
  0, 1, 3, 4, 5, 6, 7, 8, 16, 20, 40, 41, 42, 1063, 1068, 1111, 1311, 1617,
  1621, 1984, 1985, 9734, 9802, 10000, 10001, 10002, 10003, 10015, 10030,
  30000, 30001, 30002, 30003, 30008, 30009, 30017, 30018, 30023, 30024, 30078,
  30311, 30315, 30402, 30617, 30618, 31922, 31923, 31924, 31925, 31989, 31990,
  34235, 34550,
  2, 9, 10, 11, 12, 21, 22, 43, 44, 1018, 1222, 1244, 9021,
  9041, 10005, 10006, 10007, 10009, 10012, 10050, 10063, 30004, 30005, 30015,
  30030, 30063, 30818, 31890,
];

// Shipped Hunt + Scout defaults (keep in sync with nostrService.js / scoutService.js).
export const DEFAULT_RELAYS = [
  "wss://relay.primal.net",
  "wss://purplepag.es",
  "wss://relay.nos.social",
  "wss://relay.snort.social",
  "wss://relay.ditto.pub",
  "wss://relay.nostr.net",
  "wss://soloco.nl",
];

// Additional public / archival / regional relays checked during a wide sweep.
export const CANDIDATE_RELAYS = [
  "wss://atlas.nostr.land",
  "wss://hist.nostr.land",
  "wss://eden.nostr.land",
  "wss://relay.lexingtonbitcoin.org",
  "wss://offchain.pub",
  "wss://purplerelay.com",
  "wss://nostr.bitcoiner.social",
  "wss://relay.vertexlab.io",
  "wss://relay.noswhere.com",
  "wss://relay.nostrplebs.com",
  "wss://relay.azzamo.net",
  "wss://relay.utxo.one",
  "wss://relay.powr.build",
  "wss://relay.nostr.wirednet.jp",
  "wss://relay.damus.io",
  "wss://nos.lol",
  "wss://nostr.mom",
  "wss://relay.nostr.bg",
  "wss://nostr.wine",
];

export const SWEEP_RELAYS = [...new Set([...DEFAULT_RELAYS, ...CANDIDATE_RELAYS])];

const FOLLOW_LIST_RELAYS = [
  "wss://relay.primal.net",
  "wss://purplepag.es",
  "wss://relay.nos.social",
  "wss://relay.ditto.pub",
  "wss://relay.nostr.net",
];

export function normalizeRelayUrl(url) {
  return String(url || "").trim().replace(/\/+$/, "").toLowerCase();
}

export function normalizePubkey(input) {
  const s = String(input || "").trim();
  if (!s) return null;
  if (HEX_PUBKEY_RE.test(s)) return s.toLowerCase();
  if (s.startsWith("npub1") || s.startsWith("nprofile1")) {
    try {
      const decoded = nip19.decode(s);
      if (decoded.type === "npub" && typeof decoded.data === "string") {
        return decoded.data.toLowerCase();
      }
      if (decoded.type === "nprofile" && typeof decoded.data?.pubkey === "string") {
        return decoded.data.pubkey.toLowerCase();
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function parseArgs(argv) {
  const opts = {
    npub: null,
    pubkeysFile: null,
    pubkeys: [],
    sample: 250,
    seed: 42,
    days: 120,
    lookback: 365,
    batch: 10,
    timeoutMs: 8000,
    connectTimeoutMs: 7000,
    relays: null,
    extraRelays: [],
    outFile: null,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${a}`);
      return argv[++i];
    };
    if (a === "-h" || a === "--help") {
      opts.help = true;
    } else if (a === "--npub") {
      opts.npub = next();
    } else if (a === "--pubkeys") {
      opts.pubkeysFile = next();
    } else if (a === "--pubkey") {
      opts.pubkeys.push(next());
    } else if (a === "--sample") {
      const v = next();
      opts.sample = v === "all" ? 0 : Number(v);
    } else if (a === "--seed") {
      opts.seed = Number(next());
    } else if (a === "--days") {
      opts.days = Number(next());
    } else if (a === "--lookback") {
      opts.lookback = Number(next());
    } else if (a === "--batch") {
      opts.batch = Math.max(1, Number(next()));
    } else if (a === "--timeout") {
      opts.timeoutMs = Math.max(1000, Number(next()));
    } else if (a === "--relays") {
      opts.relays = next()
        .split(",")
        .map(normalizeRelayUrl)
        .filter(Boolean);
    } else if (a === "--extra-relays") {
      opts.extraRelays.push(
        ...next()
          .split(",")
          .map(normalizeRelayUrl)
          .filter(Boolean),
      );
    } else if (a === "--out") {
      opts.outFile = next();
    } else if (a === "--json") {
      opts.json = true;
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }

  return opts;
}

/**
 * Parse a JSON pubkey input payload into `{ pubkeys: string[], meta: Record<string, { type?, days? }> }`.
 * Supports:
 *   - string[] of hex pubkeys or npubs
 *   - Scout export `{ zombies: [{ pubkey, type, daysSinceActivity }, ...] }`
 *   - Object map `{ [pubkey]: { type, days } }`
 */
export function loadPubkeyInput(rawData) {
  const seen = new Set();
  const pubkeys = [];
  const meta = {};

  const add = (rawKey, info = null) => {
    const pk = normalizePubkey(rawKey);
    if (!pk) return;
    if (!seen.has(pk)) {
      seen.add(pk);
      pubkeys.push(pk);
    }
    if (info && typeof info === "object") {
      meta[pk] = {
        ...(info.type != null ? { type: info.type } : {}),
        ...(info.days != null
          ? { days: info.days }
          : info.daysSinceActivity != null
            ? { days: info.daysSinceActivity }
            : {}),
      };
    }
  };

  if (Array.isArray(rawData)) {
    for (const item of rawData) {
      if (typeof item === "string") add(item);
      else if (item && typeof item === "object" && item.pubkey) add(item.pubkey, item);
    }
  } else if (rawData && typeof rawData === "object") {
    if (Array.isArray(rawData.zombies)) {
      for (const z of rawData.zombies) add(z?.pubkey, z);
    } else {
      for (const [k, v] of Object.entries(rawData)) {
        add(k, v);
      }
    }
  }

  return { pubkeys, meta };
}

export function deterministicSample(items, limit, seed = 42) {
  if (!limit || limit <= 0 || items.length <= limit) return [...items];
  let s = seed >>> 0;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, limit);
}

function connectRelay(url, timeoutMs) {
  return new Promise((resolve) => {
    let ws;
    let settled = false;
    const finish = (sock) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(sock);
    };
    const timer = setTimeout(() => {
      try {
        ws?.terminate();
      } catch {}
      finish(null);
    }, timeoutMs);
    try {
      ws = new WebSocket(url, { headers: { Origin: ORIGIN } });
    } catch {
      finish(null);
      return;
    }
    ws.on("open", () => finish(ws));
    ws.on("error", () => finish(null));
    ws.on("close", () => finish(null));
  });
}

function queryRelay(ws, filter, timeoutMs) {
  return new Promise((resolve) => {
    const subId = "sw" + Math.random().toString(36).slice(2, 8);
    const events = [];
    const t0 = Date.now();
    let settled = false;

    const done = (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ws.off("message", onMessage);
      ws.off("close", onClose);
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(["CLOSE", subId]));
        }
      } catch {}
      resolve({ events, status, ms: Date.now() - t0 });
    };

    const onClose = () => done("DROPPED");
    const onMessage = (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!Array.isArray(msg) || msg[1] !== subId) return;
      if (msg[0] === "EVENT" && msg[2]) {
        events.push({
          pubkey: String(msg[2].pubkey || "").toLowerCase(),
          created_at: Number(msg[2].created_at) || 0,
          kind: msg[2].kind,
        });
      } else if (msg[0] === "EOSE") {
        done("EOSE");
      } else if (msg[0] === "CLOSED") {
        done("CLOSED:" + String(msg[2] || "").slice(0, 60));
      }
    };

    const timer = setTimeout(() => done("TIMEOUT"), timeoutMs);
    ws.on("message", onMessage);
    ws.on("close", onClose);

    try {
      ws.send(JSON.stringify(["REQ", subId, filter]));
    } catch {
      done("SENDFAIL");
    }
  });
}

async function fetchFollowList(hexPubkey, timeoutMs) {
  let newestEvent = null;

  await Promise.all(
    FOLLOW_LIST_RELAYS.map(async (url) => {
      const ws = await connectRelay(url, timeoutMs);
      if (!ws) return;
      try {
        const subId = "fl" + Math.random().toString(36).slice(2, 8);
        const event = await new Promise((resolve) => {
          let best = null;
          const finish = () => {
            clearTimeout(t);
            ws.off("message", onMsg);
            resolve(best);
          };
          const t = setTimeout(finish, timeoutMs);
          const onMsg = (raw) => {
            let msg;
            try {
              msg = JSON.parse(raw.toString());
            } catch {
              return;
            }
            if (msg[1] !== subId) return;
            if (msg[0] === "EVENT" && msg[2]) {
              if (!best || msg[2].created_at > best.created_at) best = msg[2];
            } else if (msg[0] === "EOSE" || msg[0] === "CLOSED") {
              finish();
            }
          };
          ws.on("message", onMsg);
          ws.send(JSON.stringify(["REQ", subId, { authors: [hexPubkey], kinds: [3], limit: 3 }]));
        });
        if (event && (!newestEvent || event.created_at > newestEvent.created_at)) {
          newestEvent = event;
        }
      } catch {
        // Ignore individual relay failure
      } finally {
        try {
          ws.close();
        } catch {}
      }
    }),
  );

  if (!newestEvent || !Array.isArray(newestEvent.tags)) return [];
  const seen = new Set();
  const follows = [];
  for (const tag of newestEvent.tags) {
    if (tag[0] === "p" && HEX_PUBKEY_RE.test(tag[1] || "")) {
      const pk = tag[1].toLowerCase();
      if (!seen.has(pk)) {
        seen.add(pk);
        follows.push(pk);
      }
    }
  }
  return follows;
}

async function sweepRelay(url, batches, { since, now, timeoutMs, connectTimeoutMs }) {
  const rec = {
    url,
    connect: false,
    connectMs: null,
    dropped: false,
    kindless: { ok: 0, rej: {}, events: 0, ms: [] },
    kinds: { ok: 0, rej: {}, events: 0, ms: [] },
    newest: {},
    newestKindless: {},
    newestKinds: {},
  };

  const t0 = Date.now();
  const ws = await connectRelay(url, connectTimeoutMs);
  rec.connectMs = Date.now() - t0;
  if (!ws) return rec;
  rec.connect = true;

  const maxValidTs = now + 300; // Guard against bogus far-future timestamps

  for (const batch of batches) {
    const batchSet = new Set(batch);
    const queries = [
      ["kindless", { authors: batch, since, limit: 300 }],
      ["kinds", { authors: batch, kinds: LIVENESS_KINDS, since, limit: 300 }],
    ];

    for (const [mode, filter] of queries) {
      const res = await queryRelay(ws, filter, timeoutMs);
      const stats = rec[mode];
      stats.ms.push(res.ms);

      if (res.status === "EOSE") {
        stats.ok += 1;
        stats.events += res.events.length;
        const modeMap = mode === "kindless" ? rec.newestKindless : rec.newestKinds;
        for (const ev of res.events) {
          if (!batchSet.has(ev.pubkey)) continue;
          if (ev.created_at <= 0 || ev.created_at > maxValidTs) continue;
          if ((rec.newest[ev.pubkey] || 0) < ev.created_at) {
            rec.newest[ev.pubkey] = ev.created_at;
          }
          if ((modeMap[ev.pubkey] || 0) < ev.created_at) {
            modeMap[ev.pubkey] = ev.created_at;
          }
        }
      } else {
        stats.rej[res.status] = (stats.rej[res.status] || 0) + 1;
      }

      if (ws.readyState !== WebSocket.OPEN) {
        rec.dropped = true;
        break;
      }
    }
    if (rec.dropped) break;
  }

  try {
    ws.close();
  } catch {}
  return rec;
}

function median(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

function modeStatusLabel(stats) {
  if (stats.ok > 0 && Object.keys(stats.rej).length === 0) {
    const med = median(stats.ms);
    return med != null ? `OK (${med}ms)` : "OK";
  }
  const topRej = Object.entries(stats.rej).sort((a, b) => b[1] - a[1])[0];
  if (!topRej) return "-";
  if (stats.ok > 0) return `PARTIAL (${topRej[0].slice(0, 24)})`;
  return topRej[0].slice(0, 32);
}

/**
 * Pure summary & scoring function — exported for unit tests and offline re-scoring.
 */
export function summarizeSweep({
  pubkeys,
  meta = {},
  results,
  defaultRelays = DEFAULT_RELAYS,
  cutoffDays = 120,
  now = Math.floor(Date.now() / 1000),
}) {
  const cutoffTs = now - cutoffDays * 86400;
  const defaultSet = new Set(defaultRelays.map(normalizeRelayUrl));

  // pubkey -> { [normalizedRelayUrl]: newestTs }
  const byPubkey = new Map();
  const connectedRelays = [];
  const unreachableRelays = [];
  const droppedRelays = [];

  for (const [rawUrl, rec] of Object.entries(results)) {
    const url = normalizeRelayUrl(rawUrl);
    if (!rec.connect) {
      unreachableRelays.push(url);
      continue;
    }
    connectedRelays.push(url);
    if (rec.dropped) droppedRelays.push(url);
    for (const [pk, ts] of Object.entries(rec.newest || {})) {
      if (!byPubkey.has(pk)) byPubkey.set(pk, {});
      byPubkey.get(pk)[url] = ts;
    }
  }

  const burnedPubkeys = new Set(
    pubkeys.filter((pk) => meta[pk]?.type === "burned"),
  );
  const nonBurnedPubkeys = pubkeys.filter((pk) => !burnedPubkeys.has(pk));

  const aliveWide = [];
  const aliveDefaults = [];
  const missedByDefaults = [];
  const neverSeen = [];

  for (const pk of nonBurnedPubkeys) {
    const map = byPubkey.get(pk);
    if (!map || Object.keys(map).length === 0) {
      neverSeen.push(pk);
      continue;
    }
    const maxAny = Math.max(...Object.values(map));
    const defaultVals = Object.entries(map)
      .filter(([u]) => defaultSet.has(u))
      .map(([, ts]) => ts);
    const maxDefault = defaultVals.length ? Math.max(...defaultVals) : 0;

    if (maxAny > cutoffTs) {
      aliveWide.push(pk);
      if (maxDefault > cutoffTs) {
        aliveDefaults.push(pk);
      } else {
        missedByDefaults.push({
          pubkey: pk,
          newestTs: maxAny,
          daysAgo: Math.floor((now - maxAny) / 86400),
          relays: Object.entries(map)
            .filter(([, ts]) => ts > cutoffTs)
            .sort((a, b) => b[1] - a[1])
            .map(([u, ts]) => ({ relay: u, daysAgo: Math.floor((now - ts) / 86400) })),
        });
      }
    }
  }

  // Per-relay table metrics
  const relayStats = Object.entries(results).map(([rawUrl, rec]) => {
    const url = normalizeRelayUrl(rawUrl);
    const isDefault = defaultSet.has(url);
    let provenAlive = 0;
    let marginalRescues = 0;
    let uniqueToRelay = 0;

    if (rec.connect) {
      for (const pk of nonBurnedPubkeys) {
        const ts = rec.newest?.[pk] || 0;
        if (ts > cutoffTs) {
          provenAlive += 1;
        }
      }
      for (const item of missedByDefaults) {
        const ts = rec.newest?.[item.pubkey] || 0;
        if (ts > cutoffTs) {
          marginalRescues += 1;
          if (item.relays.length === 1 && item.relays[0].relay === url) {
            uniqueToRelay += 1;
          }
        }
      }
    }

    return {
      url,
      isDefault,
      connect: Boolean(rec.connect),
      connectMs: rec.connectMs ?? null,
      dropped: Boolean(rec.dropped),
      kindlessStatus: rec.connect ? modeStatusLabel(rec.kindless) : "UNREACHABLE",
      kindsStatus: rec.connect ? modeStatusLabel(rec.kinds) : "UNREACHABLE",
      provenAlive,
      marginalRescues,
      uniqueToRelay,
    };
  });

  relayStats.sort((a, b) => {
    if (a.connect !== b.connect) return a.connect ? -1 : 1;
    if (b.marginalRescues !== a.marginalRescues) return b.marginalRescues - a.marginalRescues;
    return b.provenAlive - a.provenAlive;
  });

  const candidateRanking = relayStats
    .filter((r) => !r.isDefault && r.marginalRescues > 0)
    .map(({ url, marginalRescues, uniqueToRelay, provenAlive }) => ({
      url,
      marginalRescues,
      uniqueToRelay,
      provenAlive,
    }));

  return {
    totalPubkeys: pubkeys.length,
    burnedCount: burnedPubkeys.size,
    evaluatedCount: nonBurnedPubkeys.length,
    cutoffDays,
    connectedRelayCount: connectedRelays.length,
    unreachableRelays,
    droppedRelays,
    aliveOnDefaults: aliveDefaults.length,
    aliveOnWide: aliveWide.length,
    missedByDefaultsCount: missedByDefaults.length,
    neverSeenCount: neverSeen.length,
    missedByDefaults,
    candidateRanking,
    relayStats,
  };
}

function printUsage() {
  console.log(`Usage:
  node scripts/relay-sweep.js --pubkeys <file.json> [options]
  node scripts/relay-sweep.js --npub <npub|hex> [--sample 250] [options]
  node scripts/relay-sweep.js --pubkey <npub|hex> [--pubkey ...] [options]

Options:
  --days <N>            Liveness cutoff in days (default: 120)
  --lookback <N>        Event lookback window in days (default: 365)
  --sample <N|all>      Deterministic follow-list sample size for --npub (default: 250)
  --seed <N>            PRNG seed for --sample (default: 42)
  --batch <N>           Authors per REQ batch (default: 10)
  --timeout <ms>        Per-query timeout in ms (default: 8000)
  --relays <csv>        Override the full sweep relay list
  --extra-relays <csv>  Add extra candidate relays to the sweep list
  --out <file.json>     Write full raw sweep results + summary JSON to disk
  --json                Emit summary JSON to stdout instead of a table
  -h, --help            Show this help`);
}

function formatTable(summary) {
  const pad = (s, n) => String(s ?? "").padEnd(n);
  const pct = (num, den) => (den > 0 ? `${((100 * num) / den).toFixed(1)}%` : "0.0%");

  console.log("\n=== Per-Relay Coverage ===");
  console.log(
    pad("relay", 30) +
      pad("set", 6) +
      pad("alive", 7) +
      pad("+miss", 7) +
      pad("only", 6) +
      pad("kind-less", 28) +
      "kind-list",
  );
  for (const r of summary.relayStats) {
    const short = r.url.replace(/^wss?:\/\//, "");
    const flag = r.dropped ? " [drop]" : "";
    const klCell = (r.kindlessStatus + flag).slice(0, 26);
    console.log(
      pad(short, 30) +
        pad(r.isDefault ? "DEF" : "cand", 6) +
        pad(r.connect ? r.provenAlive : "-", 7) +
        pad(r.connect ? r.marginalRescues : "-", 7) +
        pad(r.connect ? r.uniqueToRelay : "-", 6) +
        pad(klCell, 28) +
        r.kindsStatus,
    );
  }

  console.log("\n=== Summary ===");
  console.log(
    `Pubkeys evaluated:  ${summary.evaluatedCount}` +
      (summary.burnedCount > 0 ? ` (excluded ${summary.burnedCount} burned/deleted)` : "") +
      ` · cutoff < ${summary.cutoffDays}d`,
  );
  console.log(
    `Relays connected:   ${summary.connectedRelayCount}/${summary.connectedRelayCount + summary.unreachableRelays.length}` +
      (summary.droppedRelays.length ? ` (dropped mid-sweep: ${summary.droppedRelays.length})` : ""),
  );
  console.log(
    `Alive on defaults:  ${summary.aliveOnDefaults}/${summary.evaluatedCount} (${pct(summary.aliveOnDefaults, summary.evaluatedCount)})`,
  );
  console.log(
    `Alive on wide set:  ${summary.aliveOnWide}/${summary.evaluatedCount} (${pct(summary.aliveOnWide, summary.evaluatedCount)})`,
  );
  console.log(
    `Missed by defaults: ${summary.missedByDefaultsCount} (${pct(summary.missedByDefaultsCount, summary.evaluatedCount)}) · never seen in lookback: ${summary.neverSeenCount}`,
  );

  if (summary.candidateRanking.length > 0) {
    console.log("\n=== Candidate Relays Rescuing Defaults Misses ===");
    for (const c of summary.candidateRanking.slice(0, 10)) {
      console.log(
        `  ${pad(c.url.replace(/^wss?:\/\//, ""), 30)} rescues=${c.marginalRescues}  unique=${c.uniqueToRelay}  total_alive=${c.provenAlive}`,
      );
    }
  }

  if (summary.missedByDefaults.length > 0 && summary.missedByDefaults.length <= 25) {
    console.log("\n=== Pubkeys Alive on Wide Set but Missed by Defaults ===");
    for (const m of summary.missedByDefaults) {
      const top = m.relays
        .slice(0, 4)
        .map((x) => `${x.relay.replace(/^wss?:\/\//, "")}(${x.daysAgo}d)`)
        .join(", ");
      console.log(`  ${m.pubkey.slice(0, 12)}…  newest=${m.daysAgo}d  on: ${top}`);
    }
  }

  if (summary.unreachableRelays.length > 0) {
    console.log(
      `\nUnreachable relays (blind spot): ${summary.unreachableRelays.map((u) => u.replace(/^wss?:\/\//, "")).join(", ")}`,
    );
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || (!opts.npub && !opts.pubkeysFile && opts.pubkeys.length === 0)) {
    printUsage();
    process.exit(opts.help ? 0 : 1);
  }

  const allPubkeys = [];
  const meta = {};
  const addPubkeys = (list, m = {}) => {
    for (const pk of list) {
      if (!allPubkeys.includes(pk)) allPubkeys.push(pk);
      if (m[pk]) meta[pk] = m[pk];
    }
  };

  if (opts.pubkeysFile) {
    const raw = JSON.parse(fs.readFileSync(opts.pubkeysFile, "utf8"));
    const loaded = loadPubkeyInput(raw);
    addPubkeys(loaded.pubkeys, loaded.meta);
  }

  if (opts.pubkeys.length > 0) {
    const loaded = loadPubkeyInput(opts.pubkeys);
    addPubkeys(loaded.pubkeys, loaded.meta);
  }

  if (opts.npub) {
    const hex = normalizePubkey(opts.npub);
    if (!hex) throw new Error(`Invalid --npub value: ${opts.npub}`);
    if (!opts.json) {
      console.log(`Fetching follow list for ${hex.slice(0, 12)}…`);
    }
    const follows = await fetchFollowList(hex, opts.timeoutMs);
    if (follows.length === 0) {
      throw new Error(`Could not fetch kind:3 follow list for ${opts.npub}`);
    }
    const sampled = deterministicSample(follows, opts.sample, opts.seed);
    if (!opts.json) {
      console.log(`Loaded ${follows.length} follows (sweeping ${sampled.length})`);
    }
    addPubkeys(sampled);
  }

  if (allPubkeys.length === 0) {
    throw new Error("No valid pubkeys found to sweep.");
  }

  const relayList = [
    ...new Set([
      ...(opts.relays || SWEEP_RELAYS),
      ...opts.extraRelays,
    ]),
  ];

  const now = Math.floor(Date.now() / 1000);
  const since = now - opts.lookback * 86400;
  const batches = [];
  for (let i = 0; i < allPubkeys.length; i += opts.batch) {
    batches.push(allPubkeys.slice(i, i + opts.batch));
  }

  if (!opts.json) {
    console.log(
      `Sweeping ${allPubkeys.length} pubkey(s) in ${batches.length} batch(es) across ${relayList.length} relays (lookback ${opts.lookback}d, cutoff ${opts.days}d)…`,
    );
  }

  const results = {};
  await Promise.all(
    relayList.map(async (url) => {
      results[url] = await sweepRelay(url, batches, {
        since,
        now,
        timeoutMs: opts.timeoutMs,
        connectTimeoutMs: opts.connectTimeoutMs,
      });
    }),
  );

  const summary = summarizeSweep({
    pubkeys: allPubkeys,
    meta,
    results,
    defaultRelays: DEFAULT_RELAYS,
    cutoffDays: opts.days,
    now,
  });

  if (opts.outFile) {
    fs.writeFileSync(
      opts.outFile,
      JSON.stringify(
        {
          generatedAt: new Date(now * 1000).toISOString(),
          cutoffDays: opts.days,
          lookbackDays: opts.lookback,
          defaults: DEFAULT_RELAYS,
          pubkeys: allPubkeys,
          results,
          summary,
        },
        null,
        2,
      ),
    );
    if (!opts.json) {
      console.log(`Wrote full sweep output to ${opts.outFile}`);
    }
  }

  if (opts.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    formatTable(summary);
  }

  process.exit(0);
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  main().catch((err) => {
    console.error(`relay-sweep error: ${err.message}`);
    process.exit(1);
  });
}

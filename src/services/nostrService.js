import NDK, {
  NDKEvent,
  NDKNip07Signer,
  NDKRelaySet,
} from "@nostr-dev-kit/ndk";
import { nip19, nip04, nip44, finalizeEvent, SimplePool, verifyEvent } from "nostr-tools";
import nip46Service from "./nip46Service.js";
import syncManager from "./syncManager.js";
import primalCacheService from "./primalCacheService.js";
import * as vertexRelayService from "./vertexRelayService.js";
import zombieClassificationSettings from "./settings/zombieClassificationSettings.js";
import { provesAlive } from "./activityEvidence.js";
import { markDeliberateEdit } from "../lib/lazarus/deliberate.js";
import { readLazarusCurrent } from "../lib/lazarus/relays.js";

// Liveness detection: any event a user signs proves their key is still in use.
// A lurker who only reacts, zaps, or edits their mute list is alive, not a
// zombie — so activity queries deliberately omit `kinds` and match everything.
// Narrowing to a handful of "social" kinds was the main source of false
// positives: article-only writers, NIP-22 commenters and quiet reactors all
// looked dead.
//
// LIVENESS_KINDS is only a fallback for relays that mishandle kind-less
// filters. Note kind 9735 (zap receipt) is absent on purpose — receipts are
// signed by the recipient's zapper service, not by the user, so they never
// match an `authors` filter and prove nothing. Kind 9734 (the zap request the
// user actually signs) is what counts.
const LIVENESS_KINDS = [
  0, 1, 3, 4, 5, 6, 7, 8, 16, 20, 40, 41, 42, 1063, 1068, 1111, 1311, 1617,
  1621, 1984, 1985, 9734, 9802, 10000, 10001, 10002, 10003, 10015, 10030,
  30000, 30001, 30002, 30003, 30008, 30009, 30017, 30018, 30023, 30024, 30078,
  30311, 30315, 30402, 30617, 30618, 31922, 31923, 31924, 31925, 31989, 31990,
  34235, 34550,
  // Beyond the core set: other kinds a real account signs that relays keep.
  // Only the fallback for relays that mishandle kind-less filters, so it can
  // afford to be generous — but never list kinds the user doesn't sign
  // (9735/7000-series results, 1059 gift wraps) or ephemeral kinds.
  2, 9, 10, 11, 12, 21, 22, 43, 44, 1018, 1222, 1244, 9021,
  9041, 10005, 10006, 10007, 10009, 10012, 10050, 10063, 30004, 30005, 30015,
  30030, 30063, 30818, 31890,
];

// Reference counts of concurrent activity lookups per non-default relay.
// fetchUserActivitySingle runs in parallel batches, so cleanup must be
// reference-counted: a relay socket is disconnected only when the last
// concurrent user of it finishes. See fetchUserActivitySingle.
const activityRelayUses = new Map();

// Canonical form for comparing relay URLs. NDK keys its pool with a trailing
// slash ("wss://relay.primal.net/") while our configured defaults and users'
// NIP-65 lists are written both ways, so every permanent-relay check must
// compare normalized forms — otherwise the app's own default relays look
// disposable and get disconnected by the cleanup paths.
// Merge two plain-event lists by id, newest first, capped at `limit`.
const mergeNewest = (a, b, limit) => {
  const byId = new Map();
  for (const e of [...a, ...b]) if (e?.id && !byId.has(e.id)) byId.set(e.id, e);
  return [...byId.values()]
    .sort((x, y) => y.created_at - x.created_at)
    .slice(0, limit);
};

const relayKey = (url) => String(url || "").trim().toLowerCase().replace(/\/+$/, "");

// NDKRelayStatus.CONNECTED is 5 in NDK 2.x (1 is DISCONNECTED). Older code in
// this file compared against 1, which counted *disconnected* relays as ready
// and made the connection-wait loops meaningless. Accept both so a version
// bump can't silently reintroduce that.
// Below this many days the Zombie Check verdict is "Alive" and no additional
// relay or kind list can change it — used to stop scanning early.
const ZOMBIE_CHECK_ALIVE_DAYS = 60;

// High-retention public relays, scanned only when the activity verdict is
// still unsettled (stale or missing). They keep events long after the
// default relays have pruned them, so an account that looks years-dead on
// the defaults sometimes has recent activity here — a false zombie.
// Read-open at the time of writing; curated list, extend as needed.
const DEEP_SCAN_RELAYS = [
  "wss://soloco.nl",
  "wss://atlas.nostr.land",
  "wss://relay.ditto.pub",
  "wss://relay.nostr.net",
  "wss://relay.snort.social",
  "wss://nostr.bitcoiner.social",
];

function isRelayConnected(relay) {
  const status = relay?.connectivity?.status;
  return status === 5 || status === 8; // CONNECTED | AUTHENTICATED
}

class NostrService {
  constructor() {
    this.ndk = null;
    this.pubkey = null;
    this.userProfile = null;
    this.follows = new Map();
    // Newest of the user's own replaceable events this session has published
    // or restored, per kind. See rememberOwnEvent().
    this.ownEvents = new Map();
    this.relays = [
      "wss://relay.primal.net",
      "wss://purplepag.es",
      "wss://relay.nos.social",
      "wss://relay.ditto.pub",
      "wss://relay.nostr.net",
      "wss://soloco.nl",
      // Removed problematic relays: relay.nostrich.de, relay.current.fyi, nostr.mutinywallet.com, relay.snort.social, nostr.wine
      // Removed dead relays (relay-health findings, cross-checked): relay.damus.io, nos.lol
    ];

    // Signing method management
    this.signingMethod = "nip07"; // 'nip07' | 'nip46'
    this.nip46Service = nip46Service;

    // NIP-07 specific state
    this.extensionConnected = false;
    this.extensionAuthorized = false;
    this.connectionPromise = null; // Prevent multiple simultaneous connections

    // NIP-65 relay lists
    this.userRelayList = null; // User's own relay preferences
    this.userRelayListPubkey = null; // Pubkey owning userRelayList
    this.followsRelayLists = new Map(); // Map of pubkey -> relay list
    this.followListConflict = null; // Split-brain detection from the last getFollowList()
    this.lastFollowListEvent = null; // Last observed/published kind:3 summary for pre-publish guard

    // Cross-scan last-seen cache (liveness-positive only — see
    // getProfilesActivity's prefilter). Loaded lazily per scan so a
    // storage failure never breaks service construction.
    this.LAST_SEEN_CACHE_KEY = "pvz_last_seen_cache_v1";

    // Restore signing method preference and connections
    this.restoreSigningMethod();
  }

  /**
   * Cross-scan last-seen cache: pubkey → newest created_at this app has
   * ever observed for that pubkey (relay evidence only). Read strictly to
   * prove users ALIVE, never to prove absence — so a stale or corrupt
   * entry can only cause extra relay queries, never a false zombie.
   */
  loadLastSeenCache() {
    try {
      const raw = localStorage.getItem(this.LAST_SEEN_CACHE_KEY);
      if (!raw) return new Map();
      const obj = JSON.parse(raw);
      const map = new Map();
      for (const [pk, ts] of Object.entries(obj)) {
        if (typeof ts === "number" && ts > 0) map.set(pk, ts);
      }
      return map;
    } catch (error) {
      console.warn("⚠️ Last-seen cache unreadable, starting empty:", error.message);
      return new Map();
    }
  }

  saveLastSeenCache(map) {
    try {
      const obj = Object.fromEntries(map);
      localStorage.setItem(this.LAST_SEEN_CACHE_KEY, JSON.stringify(obj));
    } catch (error) {
      console.warn("⚠️ Last-seen cache save failed (non-fatal):", error.message);
    }
  }

  async initialize() {
    if (!this.ndk) {
      console.log("🔧 Initializing NDK with relays:", this.relays);
      console.log("🔍 NDK instance check - creating new NDK instance");

      // Create NDK with appropriate signer based on signing method
      let signer = null;

      if (
        this.signingMethod === "nip07" &&
        typeof window.nostr !== "undefined"
      ) {
        signer = new NDKNip07Signer();
      }
      // NIP-46: signing is handled directly through nip46Service, not through NDK's signer

      this.ndk = new NDK({
        explicitRelayUrls: this.relays,
        signer: signer,
      });

      console.log("🔗 Connecting to NDK...");

      // Start connection
      this.ndk.connect().catch((error) => {
        console.warn("⚠️ NDK connection error (non-blocking):", error.message);
      });

      // Wait for at least one relay to connect (with timeout)
      const maxWaitTime = 5000; // 5 seconds max
      const checkInterval = 100; // Check every 100ms
      const startTime = Date.now();

      while (Date.now() - startTime < maxWaitTime) {
        const connectedRelays = Array.from(
          this.ndk?.pool?.relays?.values() || [],
        ).filter((r) => isRelayConnected(r));

        if (connectedRelays.length > 0) {
          console.log(
            `✅ NDK initialized with ${connectedRelays.length} connected relay(s) (more may connect in background)`,
          );
          break;
        }

        await new Promise((resolve) => setTimeout(resolve, checkInterval));
      }

      const finalConnected = Array.from(
        this.ndk?.pool?.relays?.values() || [],
      ).filter((r) => isRelayConnected(r)).length;

      if (finalConnected === 0) {
        console.warn("⚠️ No relays connected after 5s, but continuing anyway");
      }
    }
    return this.ndk;
  }

  /**
   * Get the appropriate signer for the current signing method
   */
  getSigner() {
    if (this.signingMethod === "nip07" && typeof window.nostr !== "undefined") {
      return new NDKNip07Signer();
    }
    // NIP-46: signing is handled directly through nip46Service.signEvent()
    return null;
  }

  /**
   * Encrypt data to self, preferring NIP-44 with NIP-04 fallback.
   * @param {string} plaintext
   * @param {string} pubkey
   * @returns {Promise<{ciphertext: string, algorithm: string}>}
   */
  async encryptData(plaintext, pubkey) {
    if (this.signingMethod === 'nip07') {
      // Try NIP-44 first (modern extensions support it)
      if (window.nostr?.nip44?.encrypt) {
        try {
          const ciphertext = await window.nostr.nip44.encrypt(pubkey, plaintext);
          return { ciphertext, algorithm: 'nip44' };
        } catch (e) {
          console.warn('[NostrService] NIP-44 encrypt failed, falling back to NIP-04:', e.message);
        }
      }
      // Fall back to NIP-04
      if (window.nostr?.nip04?.encrypt) {
        const ciphertext = await window.nostr.nip04.encrypt(pubkey, plaintext);
        return { ciphertext, algorithm: 'nip04' };
      }
      throw new Error('No encryption method available from your Nostr signer');
    }

    if (this.signingMethod === 'nip46') {
      if (!this.nip46Service.isConnected()) {
        throw new Error('NIP-46 bunker not connected');
      }
      // NIP-46 bunkers prefer NIP-44 (many deny NIP-04)
      try {
        const ciphertext = await this.nip46Service.nip44Encrypt(pubkey, plaintext);
        return { ciphertext, algorithm: 'nip44' };
      } catch (e) {
        console.warn('[NostrService] NIP-46 nip44_encrypt failed, trying nip04:', e.message);
        try {
          const ciphertext = await this.nip46Service.nip04Encrypt(pubkey, plaintext);
          return { ciphertext, algorithm: 'nip04' };
        } catch (e2) {
          throw new Error(`Encryption failed: NIP-44 (${e.message}), NIP-04 (${e2.message})`);
        }
      }
    }

    throw new Error('No signing method configured');
  }

  /**
   * Decrypt data using the algorithm specified by the enc tag.
   * @param {string} ciphertext
   * @param {string} pubkey
   * @param {string} algorithm - 'nip44' or 'nip04' (from enc tag, defaults to nip04 for legacy)
   * @returns {Promise<string>}
   */
  async decryptData(ciphertext, pubkey, algorithm = 'nip04') {
    if (this.signingMethod === 'nip07') {
      if (algorithm === 'nip44' && window.nostr?.nip44?.decrypt) {
        return await window.nostr.nip44.decrypt(pubkey, ciphertext);
      }
      if (algorithm === 'nip04' && window.nostr?.nip04?.decrypt) {
        return await window.nostr.nip04.decrypt(pubkey, ciphertext);
      }
      throw new Error(`Decryption not available for ${algorithm} from your Nostr signer`);
    }

    if (this.signingMethod === 'nip46') {
      if (!this.nip46Service.isConnected()) {
        throw new Error('NIP-46 bunker not connected');
      }
      if (algorithm === 'nip44') {
        return await this.nip46Service.nip44Decrypt(pubkey, ciphertext);
      }
      if (algorithm === 'nip04') {
        return await this.nip46Service.nip04Decrypt(pubkey, ciphertext);
      }
      throw new Error(`Unknown encryption algorithm: ${algorithm}`);
    }

    // A local key decrypts directly. Without this branch every nsec session
    // fell through to "No signing method configured".
    if (this.signingMethod === 'nsec') {
      if (!this.secretKey) throw new Error('No secret key available');
      if (algorithm === 'nip44') {
        return nip44.decrypt(ciphertext, nip44.getConversationKey(this.secretKey, pubkey));
      }
      if (algorithm === 'nip04') {
        return nip04.decrypt(this.secretKey, pubkey, ciphertext);
      }
      throw new Error(`Unknown encryption algorithm: ${algorithm}`);
    }

    throw new Error('No signing method configured');
  }

  /**
   * Proper NIP-07 extension connection and authorization
   * This should be called once at app startup, not repeatedly
   */
  async connectExtension() {
    if (this.connectionPromise) {
      // Already connecting, wait for existing connection
      console.log("🔄 Connection already in progress, waiting...");
      return this.connectionPromise;
    }

    this.connectionPromise = Promise.race([
      this._connectExtensionImpl(),
      new Promise((_, reject) =>
        setTimeout(
          () =>
            reject(new Error("Overall connection timeout after 75 seconds")),
          75000,
        ),
      ),
    ]).finally(() => {
      // Clear the connection promise when done (success or failure)
      this.connectionPromise = null;
    });
    return this.connectionPromise;
  }

  async _connectExtensionImpl() {
    console.log("🔌 Starting NIP-07 extension connection...");

    // Check if extension or in-client signer is available
    if (typeof window.nostr === "undefined") {
      this.extensionConnected = false;
      throw new Error(
        "No Nostr signer found. Open in a Nostr client browser (like Amethyst) or install a NIP-07 extension such as Sidecar, Alby, or nos2x.",
      );
    }

    try {
      // Test signer responsiveness first
      console.log("🔍 Testing NIP-07 signer responsiveness...");

      // Allow enough time for interactive permission sheets (e.g. Amethyst's built-in signer dialog)
      const pubkey = await Promise.race([
        window.nostr.getPublicKey(),
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("Signer connection timeout")),
            60000,
          ),
        ),
      ]);

      this.pubkey = pubkey;
      this.extensionConnected = true;
      this.extensionAuthorized = true;

      console.log("✅ NIP-07 signer connected successfully");
      console.log("👤 Public key:", pubkey.substring(0, 8) + "...");

      // Initialize NDK after successful extension connection
      console.log("🔧 Initializing NDK...");
      await this.initialize();
      console.log("✅ NDK initialization complete");

      // Load user profile
      console.log("👤 Loading user profile...");
      await this.loadUserProfile();
      console.log("✅ User profile loaded");

      // Fetch user's relay list (NIP-65)
      console.log("📡 Fetching user relay list...");
      try {
        await this.fetchUserRelayList();
        if (this.userRelayList) {
          const writeRelays = this.getWriteRelays(this.userRelayList);
          const readRelays = this.getReadRelays(this.userRelayList);
          console.log(
            `✅ User relay list loaded: ${writeRelays.length} write, ${readRelays.length} read relays`,
          );
        } else {
          console.log("ℹ️ No user relay list found, using default relays");
        }
      } catch (error) {
        console.warn("⚠️ Failed to fetch user relay list:", error);
      }

      // Save session
      this.saveSession();

      // Trigger relay sync (non-blocking, delayed to allow initialization)
      setTimeout(() => {
        console.log("🔄 Triggering automatic relay sync...");
        syncManager
          .syncAll()
          .then((result) => {
            if (result.success) {
              console.log(
                `✅ Auto-sync complete: synced ${result.synced.length} services`,
              );
            } else {
              console.warn(
                "⚠️ Auto-sync failed:",
                result.error || result.message,
              );
            }
          })
          .catch((error) => {
            console.warn("⚠️ Auto-sync error:", error);
          });
      }, 1000); // Delay 1 second to allow full initialization

      return {
        success: true,
        pubkey: this.pubkey,
        extensionType: window.nostr.constructor?.name || "unknown",
      };
    } catch (error) {
      this.extensionConnected = false;
      this.extensionAuthorized = false;

      console.error("❌ NIP-07 signer connection failed:", error);

      if (error.message.includes("timeout")) {
        throw new Error(
          "Signer connection timed out. Please make sure your Nostr signer is unlocked and responding.",
        );
      } else if (
        error.message.toLowerCase().includes("user rejected") ||
        error.message.toLowerCase().includes("denied")
      ) {
        throw new Error(
          "Connection was denied. Please approve the connection request in your Nostr signer.",
        );
      } else {
        throw new Error(
          `Failed to connect to Nostr signer: ${error.message}`,
        );
      }
    }
  }

  /**
   * Set the signing method to use
   */
  setSigningMethod(method) {
    if (!["nip07", "nip46", "nsec"].includes(method)) {
      throw new Error('Invalid signing method. Must be "nip07", "nip46", or "nsec"');
    }

    // Only change if it's different
    if (this.signingMethod === method) {
      console.log(`ℹ️ Signing method already set to ${method}`);
      return;
    }

    console.log(
      `🔄 Switching signing method from ${this.signingMethod} to ${method}`,
    );
    this.signingMethod = method;

    // Reset NDK to force recreation with new signer
    this.ndk = null;

    // Save preference
    localStorage.setItem("signing_method", method);
  }

  /**
   * Get the current signing method
   */
  getSigningMethod() {
    return this.signingMethod;
  }

  /**
   * Live relay-pool status for UI indicators (user menu): how many pool
   * relays are currently connected/authenticated, out of how many the pool
   * holds. Before initialize() the pool is empty, so total falls back to
   * the configured default list with zero connected.
   */
  getRelayStatus() {
    const poolRelays = Array.from(this.ndk?.pool?.relays?.values() || []);
    return {
      connected: poolRelays.filter((r) => isRelayConnected(r)).length,
      total: poolRelays.length || this.relays.length,
    };
  }

  /**
   * Restore signing method preference
   */
  restoreSigningMethod() {
    try {
      const savedMethod = localStorage.getItem("signing_method");
      if (savedMethod && ["nip07", "nip46"].includes(savedMethod)) {
        this.signingMethod = savedMethod;
        console.log(`📋 Restored signing method: ${savedMethod}`);
      }
    } catch (error) {
      console.warn("Failed to restore signing method preference:", error);
    }
  }

  /**
   * Check if extension is properly connected and authorized
   */
  isExtensionReady() {
    return (
      this.signingMethod === "nip07" &&
      this.extensionConnected &&
      this.extensionAuthorized &&
      this.pubkey &&
      typeof window.nostr !== "undefined"
    );
  }

  /**
   * Check if NIP-46 bunker is connected and ready
   */
  isBunkerReady() {
    return this.signingMethod === "nip46" && this.nip46Service.isConnected();
  }

  /**
   * Check if any signing method is ready
   */
  isNsecReady() {
    return this.signingMethod === "nsec" && this.secretKey && this.pubkey;
  }

  isSigningReady() {
    return this.isExtensionReady() || this.isBunkerReady() || this.isNsecReady();
  }

  /**
   * Sign an event using the current signing method (NIP-07, NIP-46, or nsec).
   * Centralizes signing logic so callers don't need to branch on signingMethod.
   */
  async signEventWithCurrentMethod(event) {
    if (this.signingMethod === "nsec") {
      if (!this.secretKey) throw new Error("No secret key available");
      return finalizeEvent(event, this.secretKey);
    } else if (this.signingMethod === "nip46") {
      return await this.nip46Service.signEvent(event);
    } else if (this.signingMethod === "nip07") {
      return await Promise.race([
        window.nostr.signEvent(event),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Signing timeout - please approve the signing request in your Nostr signer")), 60000)
        ),
      ]);
    }
    throw new Error(`No signing method available (${this.signingMethod})`);
  }

  async getPublicKey() {
    // Return pubkey if already set
    if (this.pubkey) {
      return this.pubkey;
    }

    // Get public key based on signing method
    if (this.signingMethod === "nip07") {
      if (!this.isExtensionReady()) {
        await this.connectExtension();
      }
      return this.pubkey;
    } else if (this.signingMethod === "nip46") {
      if (!this.isBunkerReady()) {
        throw new Error(
          "NIP-46 bunker not connected. Please connect your bunker first.",
        );
      }
      if (!this.pubkey) {
        this.pubkey = await this.nip46Service.getPublicKey();
      }
      return this.pubkey;
    } else {
      throw new Error("No signing method available");
    }
  }

  async loadUserProfile() {
    if (!this.pubkey) return null;

    try {
      await this.initialize();

      // Check for cached profile data first
      const cacheKey = `profile_${this.pubkey}`;
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          const cachedProfile = JSON.parse(cached);
          // Use cached data if it's less than 1 hour old
          if (Date.now() - cachedProfile.timestamp < 3600000) {
            console.log("📋 Using cached profile data");
            this.userProfile = {
              pubkey: this.pubkey,
              name: cachedProfile.name || null,
              display_name:
                cachedProfile.display_name || cachedProfile.displayName || null,
              about: cachedProfile.about || null,
              picture: cachedProfile.picture || null,
              nip05: cachedProfile.nip05 || null,
            };

            // Dispatch event immediately with cached data
            if (this.userProfile && this.signingMethod === "nip46") {
              console.log(
                "📡 Dispatching cached user-profile-loaded event for NIP-46",
              );
              const profileEvent = new CustomEvent("user-profile-loaded", {
                detail: this.userProfile,
              });
              window.dispatchEvent(profileEvent);
            }
          }
        }
      } catch (cacheError) {
        console.warn("Failed to load cached profile:", cacheError);
      }

      const filter = {
        kinds: [0],
        authors: [this.pubkey],
        limit: 1,
      };

      // Add timeout to prevent long delays
      const events = await Promise.race([
        this.ndk.fetchEvents(filter),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Profile fetch timeout")), 5000),
        ),
      ]);
      const eventArray = Array.from(events);

      if (eventArray.length > 0) {
        const profileEvent = eventArray[0];
        let profileData;

        try {
          profileData = JSON.parse(profileEvent.content);
        } catch (jsonError) {
          console.warn(
            `Failed to parse user profile JSON: ${jsonError.message}`,
          );
          // Create basic profile with just pubkey if JSON is invalid
          this.userProfile = {
            pubkey: this.pubkey,
            name: null,
            display_name: null,
            about: null,
            picture: null,
            nip05: null,
          };
          return this.userProfile;
        }

        this.userProfile = {
          pubkey: this.pubkey,
          name: profileData.name || null,
          display_name:
            profileData.display_name || profileData.displayName || null,
          about: profileData.about || null,
          picture: profileData.picture || null,
          nip05: profileData.nip05 || null,
        };
      } else {
        // Create a basic profile even if no events found
        this.userProfile = {
          pubkey: this.pubkey,
          name: null,
          display_name: null,
          about: null,
          picture: null,
          nip05: null,
        };
      }

      // Cache the profile data if we successfully loaded it
      if (
        this.userProfile &&
        (this.userProfile.name ||
          this.userProfile.display_name ||
          this.userProfile.picture)
      ) {
        try {
          const cacheKey = `profile_${this.pubkey}`;
          const cacheData = {
            ...this.userProfile,
            timestamp: Date.now(),
          };
          localStorage.setItem(cacheKey, JSON.stringify(cacheData));
          console.log("💾 Cached profile data");
        } catch (cacheError) {
          console.warn("Failed to cache profile data:", cacheError);
        }
      }

      // Dispatch event to update UI with loaded profile data
      if (this.userProfile && this.signingMethod === "nip46") {
        console.log("📡 Dispatching user-profile-loaded event for NIP-46");
        const profileEvent = new CustomEvent("user-profile-loaded", {
          detail: this.userProfile,
        });
        window.dispatchEvent(profileEvent);
      }

      // Save session after profile is loaded
      this.saveSession();

      return this.userProfile;
    } catch (error) {
      console.error("Failed to load user profile:", error);
      return null;
    }
  }

  npubToHex(npub) {
    try {
      const { data } = nip19.decode(npub);
      return data;
    } catch (error) {
      console.error("Invalid npub format:", error);
      return null;
    }
  }

  hexToNpub(hex) {
    try {
      // Validate hex format: should be exactly 64 characters (32 bytes)
      if (
        !hex ||
        typeof hex !== "string" ||
        hex.length !== 64 ||
        !/^[0-9a-fA-F]+$/.test(hex)
      ) {
        console.warn(
          `Invalid pubkey format: "${hex}" (length: ${hex?.length || 0})`,
        );
        return null;
      }
      return nip19.npubEncode(hex);
    } catch (error) {
      console.error("Invalid hex format:", error);
      return null;
    }
  }

  async debugSpecificUser(pubkey) {
    console.log(
      `=== DEBUG: Testing activity detection for ${pubkey.substring(0, 8)}... ===`,
    );

    await this.initialize();

    // Test multiple queries
    const queries = [
      {
        name: "Recent posts (30 days)",
        filter: {
          kinds: [1],
          authors: [pubkey],
          limit: 10,
          since: Math.floor((Date.now() - 30 * 24 * 60 * 60 * 1000) / 1000),
        },
      },
      {
        name: "Any posts (no time limit)",
        filter: {
          kinds: [1],
          authors: [pubkey],
          limit: 10,
        },
      },
      {
        name: "All activity types (30 days)",
        filter: {
          kinds: [0, 1, 3, 6, 7, 9735],
          authors: [pubkey],
          limit: 20,
          since: Math.floor((Date.now() - 30 * 24 * 60 * 60 * 1000) / 1000),
        },
      },
      {
        name: "Profile updates only",
        filter: {
          kinds: [0],
          authors: [pubkey],
          limit: 5,
        },
      },
    ];

    for (const query of queries) {
      try {
        console.log(`Testing: ${query.name}`);
        const events = await this.ndk.fetchEvents(query.filter);
        console.log(`  Found ${events.size} events`);

        for (const event of events) {
          console.log(
            `  - Kind ${event.kind} at ${new Date(event.created_at * 1000).toISOString()}`,
          );
          if (event.content && event.content.length > 0) {
            console.log(
              `    Content: ${event.content.substring(0, 100)}${event.content.length > 100 ? "..." : ""}`,
            );
          }
        }
      } catch (error) {
        console.error(`  Error: ${error.message}`);
      }
    }

    console.log(`=== END DEBUG ===`);
  }

  async getProfileMetadata(pubkeys, progressCallback = null) {
    if (!pubkeys || pubkeys.length === 0) {
      return new Map();
    }

    await this.initialize();

    // Filter out invalid pubkeys first
    const validPubkeys = pubkeys.filter((pubkey) => {
      if (
        !pubkey ||
        typeof pubkey !== "string" ||
        pubkey.length !== 64 ||
        !/^[0-9a-fA-F]+$/.test(pubkey)
      ) {
        console.warn(
          `Skipping invalid pubkey: "${pubkey}" (length: ${pubkey?.length || 0})`,
        );
        return false;
      }
      return true;
    });

    console.log(
      `Filtered pubkeys: ${validPubkeys.length} valid out of ${pubkeys.length} total`,
    );

    const profileMap = new Map();

    // Initialize with empty profiles (only for valid pubkeys)
    validPubkeys.forEach((pubkey) => {
      profileMap.set(pubkey, {
        pubkey,
        name: null,
        display_name: null,
        about: null,
        picture: null,
        nip05: null,
        deleted: false,
        npub: this.hexToNpub(pubkey),
        lastSeen: null,
      });
    });

    // Batch in groups of 25 for profile metadata (use validPubkeys)
    const batchSize = 25;
    for (let i = 0; i < validPubkeys.length; i += batchSize) {
      const batch = validPubkeys.slice(i, i + batchSize);

      try {
        const batchNumber = Math.floor(i / batchSize) + 1;
        const totalBatches = Math.ceil(validPubkeys.length / batchSize);
        console.log(
          `Fetching profiles for batch ${batchNumber}/${totalBatches}...`,
        );

        // Report batch progress to UI
        if (progressCallback) {
          progressCallback({
            total: validPubkeys.length,
            processed: i,
            stage: `Fetching profiles for batch ${batchNumber}/${totalBatches}`,
            currentNpub: "",
          });
        }

        // Get kind 0 (profile) events - fetch more to track deletion history
        const profileFilter = {
          kinds: [0],
          authors: batch,
          limit: 100, // Increased to get more profile history
          // Removed 'since' filter to get all profile events, not just recent ones
        };

        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Profile fetch timeout")), 8000),
        );

        const events = await Promise.race([
          this.ndk.fetchEvents(profileFilter, {}, this.relaySetFor()),
          timeoutPromise,
        ]);

        // Process all profile events to track deletion timeline
        const profileEventsByUser = new Map();
        for (const event of events) {
          if (!profileEventsByUser.has(event.pubkey)) {
            profileEventsByUser.set(event.pubkey, []);
          }
          profileEventsByUser.get(event.pubkey).push(event);
        }

        // Sort events by timestamp for each user
        for (const [pubkey, userEvents] of profileEventsByUser) {
          userEvents.sort((a, b) => b.created_at - a.created_at); // Most recent first
        }

        // Relays prune events from inactive accounts — the very accounts this
        // tool inspects — so profiles sometimes survive only in caches. Ask
        // Primal for anyone the relays came up empty on. Its user_search
        // matches on the pubkey string for the profiles it holds; keep only
        // validly-signed kind-0 events authored by the target. NDK events are
        // unwrapped to their raw form for signature verification.
        const missingProfiles = batch.filter(
          (pubkey) => !profileEventsByUser.has(pubkey),
        );
        if (missingProfiles.length) {
          const cached = await Promise.allSettled(
            missingProfiles.map((pubkey) =>
              // Primal's user_search matches the bech32 npub string, not the
              // raw hex, so search by npub and filter back down to the key.
              primalCacheService.searchUsers(this.hexToNpub(pubkey), 10),
            ),
          );
          cached.forEach((settled, i) => {
            if (settled.status !== "fulfilled" || !Array.isArray(settled.value)) {
              return;
            }
            const pubkey = missingProfiles[i];
            const owned = (settled.value || []).filter(
              (e) => e && e.kind === 0 && e.pubkey === pubkey,
            );
            const valid = [];
            for (const e of owned) {
              try {
                const raw = typeof e.rawEvent === "function" ? e.rawEvent() : e;
                if (verifyEvent(raw)) valid.push(raw);
              } catch (_) {}
            }
            if (valid.length) {
              valid.sort((a, b) => b.created_at - a.created_at);
              profileEventsByUser.set(pubkey, valid);
            }
          });
        }

        // Parse profile data with deletion timeline tracking
        for (const [pubkey, userEvents] of profileEventsByUser) {
          try {
            const latestEvent = userEvents[0];
            let latestProfile;

            try {
              latestProfile = JSON.parse(latestEvent.content);
            } catch (jsonError) {
              console.warn(
                `Failed to parse profile JSON for ${pubkey.substring(0, 8)}...: ${jsonError.message}`,
              );
              // Skip this profile if JSON is invalid
              continue;
            }

            const existingProfile = profileMap.get(pubkey);

            // Track deletion status changes
            let deletionTimeline = null;
            let currentlyDeleted =
              latestProfile.deleted === true ||
              latestProfile.deleted === "true";

            if (currentlyDeleted) {
              // Find when deletion was first marked
              for (let i = userEvents.length - 1; i >= 0; i--) {
                try {
                  let eventProfile;
                  try {
                    eventProfile = JSON.parse(userEvents[i].content);
                  } catch (jsonError) {
                    console.warn(
                      `Failed to parse deletion timeline JSON for ${pubkey.substring(0, 8)}...: ${jsonError.message}`,
                    );
                    continue; // Skip this event if JSON is invalid
                  }
                  const wasDeleted =
                    eventProfile.deleted === true ||
                    eventProfile.deleted === "true";
                  if (wasDeleted) {
                    deletionTimeline = {
                      markedDeletedAt: userEvents[i].created_at,
                      deletionAge: Math.floor(
                        Date.now() / 1000 - userEvents[i].created_at,
                      ),
                      profileUpdatesAfterDeletion: 0,
                    };

                    // Count profile updates after deletion
                    for (let j = i - 1; j >= 0; j--) {
                      if (userEvents[j].created_at > userEvents[i].created_at) {
                        deletionTimeline.profileUpdatesAfterDeletion++;
                      }
                    }
                    break;
                  }
                } catch (e) {
                  console.warn(
                    `Failed to parse profile event for deletion timeline: ${pubkey}`,
                  );
                }
              }
            }

            // Track whether a deletion flag has EVER appeared in this
            // profile's history, even if a later update reversed it (e.g.
            // via the Resurrector). `currentlyDeleted`/`deletionTimeline`
            // above only reflect the latest event, so a resurrected profile
            // would otherwise look as if deletion was never requested.
            let everMarkedDeleted = currentlyDeleted;
            let firstMarkedDeletedAt = deletionTimeline?.markedDeletedAt ?? null;
            if (!currentlyDeleted) {
              for (const evt of userEvents) {
                try {
                  const evtProfile = JSON.parse(evt.content);
                  const wasDeleted =
                    evtProfile.deleted === true || evtProfile.deleted === "true";
                  if (wasDeleted) {
                    everMarkedDeleted = true;
                    if (
                      firstMarkedDeletedAt === null ||
                      evt.created_at < firstMarkedDeletedAt
                    ) {
                      firstMarkedDeletedAt = evt.created_at;
                    }
                  }
                } catch (_) {
                  // Already logged during the primary parse pass above.
                }
              }
            }

            const updatedProfile = {
              ...existingProfile,
              name: latestProfile.name || null,
              display_name:
                latestProfile.display_name || latestProfile.displayName || null,
              about: latestProfile.about || null,
              picture: latestProfile.picture || null,
              nip05: latestProfile.nip05 || null,
              deleted: currentlyDeleted,
              deletionTimeline: deletionTimeline,
              everMarkedDeleted: everMarkedDeleted,
              firstMarkedDeletedAt: firstMarkedDeletedAt,
              profileEventCount: userEvents.length,
              lastSeen: latestEvent.created_at,
            };

            profileMap.set(pubkey, updatedProfile);

            if (deletionTimeline) {
              console.log(
                `🔥 User ${pubkey.substring(0, 8)}... marked deleted ${Math.floor(deletionTimeline.deletionAge / (24 * 60 * 60))} days ago, ${deletionTimeline.profileUpdatesAfterDeletion} profile updates since`,
              );
            }
          } catch (error) {
            console.error(`Failed to parse profile for ${pubkey}:`, error);
          }
        }

        // Add small delay between batches
        if (i + batchSize < pubkeys.length) {
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
      } catch (error) {
        console.error(
          `Failed to fetch profiles for batch starting at ${i}:`,
          error,
        );
      }
    }

    console.log(
      `Profile fetch complete. Found metadata for ${Array.from(profileMap.values()).filter((p) => p.name || p.display_name).length} out of ${pubkeys.length} profiles.`,
    );

    // Final rung: the Vertex relay (wss://relay.vertexlab.io) — an indexer
    // relay that retains kind-0 profiles the regular relays prune, which is
    // exactly who this rung is for. Plain NIP-01 REQ for the unresolved
    // pubkeys. Only fills fields the relays and the Primal cache left empty.
    const unresolved = validPubkeys.filter((pubkey) => {
      const p = profileMap.get(pubkey);
      return p && !p.name && !p.display_name && !p.picture;
    });
    if (unresolved.length) {
      const cachedEvents = await vertexRelayService.fetchProfiles(unresolved);
      cachedEvents.forEach((event, pubkey) => {
        const p = profileMap.get(pubkey);
        if (!p) return;
        const m = vertexRelayService.parseProfileEvent(event);
        if (!m || (!m.name && !m.display_name && !m.picture)) return;
        const name = m.display_name || m.name || null;
        if (name && !p.name) p.name = name;
        if (name && !p.display_name) p.display_name = name;
        if (m.picture && !p.picture) p.picture = m.picture;
        if (m.nip05 && !p.nip05) p.nip05 = m.nip05;
        if (m.about && !p.about) p.about = m.about;
      });
    }

    // Final progress update
    if (progressCallback) {
      progressCallback({
        total: validPubkeys.length,
        processed: validPubkeys.length,
        stage: "Profile fetching complete",
        currentNpub: "",
      });
    }

    return profileMap;
  }

  countValidFollowPubkeys(event) {
    if (!event || !Array.isArray(event.tags)) return 0;
    const valid = new Set();
    for (const tag of event.tags) {
      if (tag[0] !== "p" || !tag[1] || typeof tag[1] !== "string") continue;
      if (tag[1].length === 64 && /^[0-9a-fA-F]+$/.test(tag[1])) {
        valid.add(tag[1]);
      }
    }
    return valid.size;
  }

  /**
   * Ensure the active account's NIP-65 relay list is loaded (including after
   * restored sessions, NIP-46 reconnects, or in-session account switches).
   */
  async ensureUserRelayList() {
    if (!this.pubkey) return null;
    if (this.userRelayList && this.userRelayListPubkey === this.pubkey) {
      return this.userRelayList;
    }
    try {
      return await this.fetchUserRelayList();
    } catch (error) {
      console.warn("⚠️ Failed to load user relay list:", error.message);
      return null;
    }
  }

  /**
   * Fetch kind:3 follow list events from both NDK's default relays and the
   * user's NIP-65 write relays so a stale default relay cannot hide a newer
   * follow list living on the user's write relays.
   */
  async fetchCurrentFollowListEvents() {
    if (!this.pubkey) {
      throw new Error("Public key not set");
    }

    await this.initialize();
    await this.ensureUserRelayList();

    const writeRelays =
      this.userRelayList &&
      (!this.userRelayListPubkey || this.userRelayListPubkey === this.pubkey)
        ? this.getWriteRelays(this.userRelayList)
        : [];

    const followListFilter = {
      kinds: [3],
      authors: [this.pubkey],
      limit: 5, // Get a few recent events to ensure we have the latest
    };

    const [ndkResult, writeAnswers] = await Promise.all([
      this.ndk
        .fetchEvents(followListFilter, {}, this.relaySetFor())
        .catch((error) => {
          console.warn("⚠️ NDK kind:3 fetch failed:", error.message);
          return new Set();
        }),
      writeRelays.length > 0
        ? readLazarusCurrent(3, this.pubkey, writeRelays).catch((error) => {
            console.warn("⚠️ Write-relay kind:3 fetch failed:", error.message);
            return [];
          })
        : Promise.resolve([]),
    ]);

    const byId = new Map();
    for (const event of Array.from(ndkResult || [])) {
      if (event && event.id && (!event.pubkey || event.pubkey === this.pubkey)) {
        byId.set(event.id, event);
      }
    }
    for (const answer of writeAnswers) {
      for (const event of answer.events || []) {
        if (event && event.id && event.pubkey === this.pubkey) {
          byId.set(event.id, event);
        }
      }
    }

    const events = Array.from(byId.values());
    const writeRelaysAnswered = writeAnswers.filter((a) => a.answered).length;
    const mostRecentEvent = this.newestWithOwnCopy(3, events);

    return {
      events,
      mostRecentEvent,
      writeRelays,
      writeRelaysAnswered,
      writeAnswers,
    };
  }

  async getFollowList() {
    if (!this.pubkey) {
      throw new Error("Public key not set");
    }

    console.log("Fetching follow list...");
    const { events: eventArray, mostRecentEvent } =
      await this.fetchCurrentFollowListEvents();

    if (!mostRecentEvent) {
      console.log("No follow list events found");
      return [];
    }

    // Detect split-brain: when several distinct follow-list versions exist
    // across relays, a client holding a stale copy can republish it and
    // clobber the newest version (seen live with dueling 867/1093 lists).
    // Surface the disagreement so views can warn before the user acts on
    // the list.
    const versions = eventArray.map((e) => ({
      id: e.id,
      createdAt: e.created_at,
      count: (e.tags || []).filter((t) => t[0] === "p" && t[1]).length,
    }));
    this.followListConflict = null;
    if (versions.length >= 2) {
      const sortedVersions = [...versions].sort(
        (a, b) => b.createdAt - a.createdAt,
      );
      const newest = sortedVersions[0];
      const conflicting = sortedVersions
        .slice(1)
        .filter(
          (v) =>
            Math.abs(v.count - newest.count) >= 25 ||
            (newest.count > 0 &&
              Math.abs(v.count - newest.count) / newest.count >= 0.1),
        );
      if (conflicting.length > 0) {
        this.followListConflict = {
          newest: { count: newest.count, createdAt: newest.createdAt },
          conflicting: conflicting.map((v) => ({
            count: v.count,
            createdAt: v.createdAt,
          })),
        };
        console.warn(
          `⚠️ Follow list conflict across relays: newest has ${newest.count} follows, but ${conflicting.length} differing version(s) exist (${conflicting.map((v) => v.count).join(", ")})`,
        );
      }
    }

    console.log(
      `Found ${eventArray.length} follow list events, using most recent from ${new Date(mostRecentEvent.created_at * 1000)}`,
    );

    // Extract and validate follow list - only include valid 64-character hex pubkeys,
    // and dedupe (clients can accumulate duplicate p entries over time).
    const rawFollowList = mostRecentEvent.tags
      .filter((tag) => tag[0] === "p" && tag[1]) // Ensure tag[1] exists
      .map((tag) => tag[1]);

    console.log(`Raw follow list contains ${rawFollowList.length} entries`);

    const validFollowSet = new Set();
    for (const pubkey of rawFollowList) {
      if (!pubkey || typeof pubkey !== "string") {
        console.warn(
          `Filtering out non-string follow entry: ${typeof pubkey} "${pubkey}"`,
        );
        continue;
      }

      if (pubkey.length !== 64) {
        console.warn(
          `Filtering out invalid length pubkey: "${pubkey}" (length: ${pubkey.length})`,
        );
        continue;
      }

      if (!/^[0-9a-fA-F]+$/.test(pubkey)) {
        console.warn(`Filtering out non-hex pubkey: "${pubkey}"`);
        continue;
      }

      validFollowSet.add(pubkey);
    }

    const validFollowList = [...validFollowSet];

    const filteredCount = rawFollowList.length - validFollowList.length;
    if (filteredCount > 0) {
      console.warn(
        `⚠️ Filtered out ${filteredCount} invalid/duplicate entries from follow list`,
      );
    }

    this.lastFollowListEvent = {
      pubkey: this.pubkey,
      id: mostRecentEvent.id,
      created_at: mostRecentEvent.created_at,
      followCount: validFollowList.length,
    };

    console.log(`Valid follow list contains ${validFollowList.length} follows`);
    return validFollowList;
  }

  /**
   * Fetch a single user's most recent events for liveness classification.
   *
   * Deliberately unconstrained: no `kinds` (any signed event proves the key is
   * in use) and no `since` (so a long-dormant account reports a real last-seen
   * date instead of "nothing in the past year"). If the kind-less query comes
   * back empty we retry with an explicit kind list, since a few relays handle
   * kind-less filters poorly and an empty result is what produces a false
   * zombie.
   *
   * @returns {Promise<Array>} events sorted newest-first, capped at `limit`
   */
  async fetchLivenessEvents(pubkey, limit = 10, options = {}) {
    const { ndk = this.ndk, timeoutMs = 10000, onRelayProgress = null } = options;

    const toPlain = (events) =>
      Array.from(events)
        .sort((a, b) => b.created_at - a.created_at)
        .slice(0, limit)
        .map((e) => ({
          id: e.id,
          created_at: e.created_at,
          content: e.content,
          kind: e.kind,
        }));

    const relaySet = this.relaySetFor(ndk);
    const relayCount =
      relaySet?.relays?.size || ndk?.pool?.relays?.size || 0;

    // Subscribe rather than fetchEvents: fetchEvents overrides onEvent/onEose
    // with its own, so it can only report a result at the very end. A deep
    // lookup can run for ten seconds, and a UI that says nothing for that long
    // looks broken — so collect the events here and report each relay as it
    // answers, the way the standalone /zombiecheck page does.
    const run = (filter) =>
      new Promise((resolve) => {
        const collected = new Map();
        const namedSoFar = new Set();
        let sub = null;
        let ticker = null;
        let done = false;

        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          clearInterval(ticker);
          try {
            sub?.stop();
          } catch (_) {}
          resolve(collected.size > 0 ? toPlain(collected.values()) : []);
        };

        const timer = setTimeout(finish, timeoutMs);

        // eosesSeen counts relays that answered at all, including the ones with
        // nothing to say — onEvent alone would only ever see the relays that
        // had a match, which is the number least useful to someone waiting.
        let lastReported = -1;
        const tick = () => {
          if (done || !onRelayProgress) return;
          const seen = Array.from(sub?.eosesSeen || []);
          // Key on the displayed form: the pool can hold the same relay under
          // both `wss://host` and `wss://host/`, which would otherwise get
          // announced twice under one name.
          const fresh = seen
            .map((relay) => relay?.url?.replace(/\/$/, ""))
            .filter((url) => url && !namedSoFar.has(url));
          // Nothing moved since the last tick — repeating the line would just
          // make a stalled lookup look like a stuttering one.
          if (fresh.length === 0 && seen.length === lastReported) return;
          fresh.forEach((url) => namedSoFar.add(url));
          lastReported = seen.length;
          onRelayProgress({
            answered: seen.length,
            total: relayCount,
            latest: fresh[fresh.length - 1] || null,
            events: Array.from(collected.values()),
          });
        };

        sub = ndk.subscribe(filter, {
          closeOnEose: true,
          relaySet,
          onEvent: (event) => {
            if (event?.id) collected.set(event.id, event);
          },
          onEose: finish,
        });

        if (onRelayProgress) ticker = setInterval(tick, 250);
      });

    const base = { authors: [pubkey], limit: Math.max(limit, 10) };

    // Ask for every kind and, concurrently, with the explicit kind list, then
    // merge: relays like purplepag.es reject kind-less filters, so older events
    // elsewhere must not hide what only they hold (and Zombie Check's 60-day
    // alive band is stricter than the 120-day hunt cutoff). Running both at
    // once costs no extra latency over running one.
    const [anyKind, kinded] = await Promise.all([
      run(base),
      run({ ...base, kinds: LIVENESS_KINDS }),
    ]);
    return mergeNewest(anyKind, kinded, limit);
  }

  /**
   * Query a set of relays independently via SimplePool for a single user's
   * liveness events. Each relay gets its own timeout and runs both a kind-less
   * filter (catches every signed kind) and an explicit LIVENESS_KINDS filter
   * (catches relays like purplepag.es that reject kind-less filters) in
   * parallel.
   *
   * Unlike NDK's subscribe(), which fires EOSE 0-500ms after the fastest half
   * of already-connected relays respond and drops slower or still-connecting
   * relays, every relay here gets a full independent window unless activity
   * inside `aliveDays` has already settled the verdict.
   */
  async scanRelaysForLiveness(relayUrls, pubkey, limit = 10, options = {}) {
    const {
      timeoutMs = 5000,
      aliveDays = ZOMBIE_CHECK_ALIVE_DAYS,
      onRelayProgress = null,
      pool = null,
    } = options;

    const urls = [];
    const seenKeys = new Set();
    for (const raw of relayUrls || []) {
      const key = relayKey(raw);
      if (key && /^wss?:\/\//.test(key) && !seenKeys.has(key)) {
        seenKeys.add(key);
        urls.push(raw.trim());
      }
    }
    if (urls.length === 0) {
      return { events: [], reachable: false, answeredRelays: 0 };
    }

    const ownedPool = !pool;
    const activePool = pool || new SimplePool();
    const byId = new Map();
    let answered = 0;
    let reachableCount = 0;
    let settledEarly = false;
    let resolveEarly;
    const early = new Promise((resolve) => {
      resolveEarly = resolve;
    });

    const queryLimit = Math.max(limit, 10);
    const anyKindFilter = { authors: [pubkey], limit: queryLimit };
    const kindedFilter = {
      authors: [pubkey],
      kinds: LIVENESS_KINDS,
      limit: queryLimit,
    };

    const currentEvents = () =>
      Array.from(byId.values())
        .sort((a, b) => b.created_at - a.created_at)
        .slice(0, limit);

    const isSettledAlive = () => {
      if (aliveDays == null || byId.size === 0) return false;
      let newest = 0;
      for (const e of byId.values()) {
        if (e.created_at > newest) newest = e.created_at;
      }
      const days = Math.floor((Date.now() / 1000 - newest) / 86400);
      return days < aliveDays;
    };

    const queryOne = (url, filter) =>
      new Promise((resolve) => {
        const events = [];
        let gotEose = false;
        let settled = false;
        let closer = null;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ ok: gotEose || events.length > 0, events });
        };
        const timer = setTimeout(() => {
          try {
            closer?.close("timeout");
          } catch (_) {}
          done();
        }, timeoutMs + 500);

        try {
          closer = activePool.subscribe([url], filter, {
            maxWait: timeoutMs,
            onevent(event) {
              events.push(event);
            },
            oneose() {
              gotEose = true;
              try {
                closer?.close("eose");
              } catch (_) {}
              done();
            },
            onclose() {
              done();
            },
          });
        } catch (_) {
          done();
        }
      });

    try {
      const all = Promise.all(
        urls.map(async (url) => {
          const [r1, r2] = await Promise.all([
            queryOne(url, anyKindFilter),
            queryOne(url, kindedFilter),
          ]);
          if (r1.ok || r2.ok) reachableCount++;
          for (const e of [...r1.events, ...r2.events]) {
            if (e?.id && !byId.has(e.id)) {
              byId.set(e.id, {
                id: e.id,
                created_at: e.created_at,
                content: e.content,
                kind: e.kind,
              });
            }
          }
          answered++;
          if (onRelayProgress) {
            onRelayProgress({
              answered,
              total: urls.length,
              latest: url.replace(/\/+$/, ""),
              events: currentEvents(),
            });
          }
          if (!settledEarly && isSettledAlive()) {
            settledEarly = true;
            resolveEarly();
          }
        }),
      );

      await Promise.race([all, early]);
    } finally {
      if (ownedPool) {
        try {
          activePool.close(urls);
        } catch (_) {}
      }
    }

    return {
      events: currentEvents(),
      reachable: reachableCount > 0 || byId.size > 0,
      answeredRelays: reachableCount,
    };
  }

  /**
   * Deep single-user activity lookup, used by the Zombie Check.
   *
   * Unlike a bulk scan we can afford to be thorough for one pubkey: we query
   * each relay independently (avoiding NDK's early-EOSE cutoff on slower
   * relays), resolve the subject's own NIP-65 relay list (plus any nprofile
   * relay hints), and escalate to high-retention relays whenever the verdict
   * isn't already settled inside the 60-day alive band.
   *
   * @returns {Promise<{events: Array, relaysQueried: string[], reachable: boolean}>}
   *   `reachable: false` means no relay answered — the caller must surface an
   *   error rather than treat the silence as proof of death.
   */
  async getProfileActivityDeep(pubkey, limit = 10, onProgress = null, options = {}) {
    const { relayHints = [] } = options || {};

    const report = (stage) => {
      if (typeof onProgress === "function") onProgress(stage);
    };

    const results = [];
    let reachable = false;
    const queriedRelays = [];
    const queriedKeys = new Set();
    const recordQueried = (urls) => {
      for (const u of urls || []) {
        const k = relayKey(u);
        if (k && !queriedKeys.has(k)) {
          queriedKeys.add(k);
          queriedRelays.push(u.trim());
        }
      }
    };

    const newestDays = () => {
      if (results.length === 0) return null;
      const newest = Math.max(...results.map((e) => e.created_at));
      return Math.floor((Date.now() / 1000 - newest) / 86400);
    };

    const describeNewest = (events) => {
      if (!events.length) return "nothing yet";
      const newest = Math.max(...events.map((e) => e.created_at));
      const days = Math.floor((Date.now() / 1000 - newest) / 86400);
      if (days < 1) return "newest today";
      if (days < 30) return `newest ${days} day${days === 1 ? "" : "s"} ago`;
      if (days < 365) {
        const months = Math.floor(days / 30);
        return `newest ${months} month${months === 1 ? "" : "s"} ago`;
      }
      const years = Math.floor(days / 365);
      return `newest ${years} year${years === 1 ? "" : "s"} ago`;
    };

    // Name each relay as it answers. A silent UI during a ten-second lookup
    // reads as broken, and the running count is what makes a "nothing found"
    // verdict checkable afterwards.
    const relayProgress =
      (label) =>
      ({ answered, total, latest, events }) => {
        const where = latest
          ? ` (${latest.replace(/^wss?:\/\//, "").replace(/\/$/, "")})`
          : "";
        report(
          `Searching ${label} — ${answered}/${total} answered${where} · ` +
            `${events.length} events, ${describeNewest(events)}`,
        );
      };

    const pool = new SimplePool();

    const fetchNip65FromPool = async (urls) => {
      const events = [];
      await Promise.all(
        urls.map(async (url) => {
          try {
            const evs = await Promise.race([
              pool.querySync([url], { kinds: [10002], authors: [pubkey], limit: 5 }, { maxWait: 5000 }),
              new Promise((resolve) => setTimeout(() => resolve([]), 5500)),
            ]);
            if (Array.isArray(evs)) events.push(...evs);
          } catch (_) {}
        }),
      );
      if (!events.length) return null;
      events.sort((a, b) => b.created_at - a.created_at);
      return this.parseRelayList(events[0]);
    };

    try {
      // Pass 1: default relays. The subject's NIP-65 relay list rides along in
      // parallel over the same SimplePool so slower relays are never cut off.
      recordQueried(this.relays);
      report(`Searching ${this.relays.length} default relays…`);
      const [defaultScan, relayList] = await Promise.all([
        this.scanRelaysForLiveness(this.relays, pubkey, limit, {
          pool,
          timeoutMs: 5000,
          aliveDays: ZOMBIE_CHECK_ALIVE_DAYS,
          onRelayProgress: relayProgress("default relays"),
        }).catch((error) => {
          console.warn("⚠️ Default-relay activity lookup failed:", error.message);
          return { events: [], reachable: false, answeredRelays: 0 };
        }),
        fetchNip65FromPool(this.relays).catch((error) => {
          console.warn("⚠️ Could not resolve NIP-65 relays:", error.message);
          return null;
        }),
      ]);

      results.push(...defaultScan.events);
      reachable = defaultScan.reachable;

      // Prioritize nprofile relay hints and NIP-65 write/both relays ahead of
      // read-only relays, deduped with URL normalization against defaults.
      const candidateExtra = [];
      for (const hint of relayHints || []) candidateExtra.push(hint);
      if (relayList) {
        for (const u of this.getWriteRelays(relayList)) candidateExtra.push(u);
        for (const u of this.getReadRelays(relayList)) candidateExtra.push(u);
      }
      const extraRelays = [];
      const extraKeys = new Set();
      for (const raw of candidateExtra) {
        const k = relayKey(raw);
        if (!k || !/^wss?:\/\//.test(k)) continue;
        if (queriedKeys.has(k) || extraKeys.has(k)) continue;
        extraKeys.add(k);
        extraRelays.push(raw.trim());
        if (extraRelays.length >= 10) break;
      }

      // Escalate to their own relays only when the verdict could still change.
      // Activity already inside the "alive" band can't be improved on, so don't
      // spend another several seconds connecting to more relays.
      const days = newestDays();
      const verdictSettled = days !== null && days < ZOMBIE_CHECK_ALIVE_DAYS;

      if (verdictSettled) {
        report(`Active ${days} days ago — no further relays needed.`);
      } else {
        if (extraRelays.length > 0) {
          recordQueried(extraRelays);
          console.log(
            `📡 Also scanning ${extraRelays.length} relay(s) advertised by ${pubkey.substring(0, 8)}...`,
          );
          const ownLabel = `${pubkey.substring(0, 8)}…'s own relays`;
          report(`Checking ${extraRelays.length} ${ownLabel}…`);
          const ownScan = await this.scanRelaysForLiveness(extraRelays, pubkey, limit, {
            pool,
            timeoutMs: 5000,
            aliveDays: ZOMBIE_CHECK_ALIVE_DAYS,
            onRelayProgress: relayProgress(ownLabel),
          }).catch((error) => {
            console.warn(`⚠️ ${ownLabel} activity lookup failed:`, error.message);
            return { events: [], reachable: false, answeredRelays: 0 };
          });
          if (ownScan.events.length > 0) results.push(...ownScan.events);
          if (ownScan.reachable) reachable = true;
        }

        // High-retention relays, only when the verdict could still change:
        // they keep events long after the defaults pruned them, so a
        // years-dead-looking account may have recent activity there.
        const daysNow = newestDays();
        if (daysNow === null || daysNow >= ZOMBIE_CHECK_ALIVE_DAYS) {
          const deepRelays = DEEP_SCAN_RELAYS.filter(
            (url) => !queriedKeys.has(relayKey(url)),
          );
          if (deepRelays.length > 0) {
            recordQueried(deepRelays);
            console.log(`📡 Scanning ${deepRelays.length} high-retention relay(s)...`);
            report(`Checking ${deepRelays.length} high-retention relays…`);
            const deepScan = await this.scanRelaysForLiveness(deepRelays, pubkey, limit, {
              pool,
              timeoutMs: 5000,
              aliveDays: ZOMBIE_CHECK_ALIVE_DAYS,
              onRelayProgress: relayProgress("high-retention relays"),
            }).catch((error) => {
              console.warn("⚠️ High-retention relay lookup failed:", error.message);
              return { events: [], reachable: false, answeredRelays: 0 };
            });
            if (deepScan.events.length > 0) results.push(...deepScan.events);
            if (deepScan.reachable) reachable = true;
          }
        }
      }
    } finally {
      try {
        pool.close(queriedRelays);
      } catch (_) {}
    }

    // Merge all passes, de-duplicated, newest first.
    const byId = new Map();
    for (const event of results) {
      if (!byId.has(event.id)) byId.set(event.id, event);
    }
    const merged = Array.from(byId.values())
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, limit);

    return {
      events: merged,
      relaysQueried: queriedRelays,
      reachable: reachable || merged.length > 0,
    };
  }

  /**
   * Build an explicit relay set for a read query.
   *
   * Called without one, `fetchEvents` lets NDK choose the relays itself: for an
   * authored filter it asks roughly two that its outbox tracker associates with
   * the author, and only blankets the pool while the tracker still knows
   * nothing about them. So the first lookup on a pubkey queries everything and
   * succeeds, and every lookup after it queries a narrow guess that, for an
   * account whose events live elsewhere, returns nothing at all. That surfaces
   * as "No activity found on any relay we checked" for an account that is
   * plainly alive — the false positive this app treats as its worst failure.
   *
   * Liveness queries must therefore name their relays explicitly. Defaults to
   * every relay in the pool, which includes any NDK attached beyond our own.
   */
  relaySetFor(ndk = this.ndk, urls = null) {
    const list = Array.from(
      new Set(urls || Array.from(ndk?.pool?.relays?.keys() || [])),
    ).filter(Boolean);
    // No relays to name: fall back to NDK's own selection rather than
    // handing it an empty set, which would match nothing at all.
    if (list.length === 0) return undefined;
    try {
      return NDKRelaySet.fromRelayUrls(list, ndk);
    } catch (error) {
      console.warn(`⚠️ Could not build relay set: ${error.message}`);
      return undefined;
    }
  }

  /**
   * Remember one of the user's own replaceable events as the local copy.
   *
   * Relays keep serving an older version for a while after a newer one is
   * published, and a read that reaches only those relays returns the older
   * one. For the follow list that is how a clobber comes back: restore an old
   * list, then run a purge whose read happens to land on stale relays, and the
   * purge rebuilds from the clobbered list and publishes it again, dated newer
   * than the restore. The Lazarus spec requires a client to keep its own copy
   * current for exactly this reason. Reads merge this copy in and keep
   * whichever version is newest.
   */
  rememberOwnEvent(event) {
    if (!event || !this.pubkey || event.pubkey !== this.pubkey) return;
    const known = this.ownEvents.get(event.kind);
    // Newer by NIP-01's order: later created_at, then the lowest id.
    if (
      !known ||
      event.created_at > known.created_at ||
      (event.created_at === known.created_at && event.id < known.id)
    ) {
      this.ownEvents.set(event.kind, event);
      if (event.kind === 3) {
        this.lastFollowListEvent = {
          pubkey: event.pubkey,
          id: event.id,
          created_at: event.created_at,
          followCount: this.countValidFollowPubkeys(event),
        };
      }
    }
  }

  /**
   * The newest of `events` and the remembered copy of `kind`, same-second ties
   * going to the lowest id as relays apply them (NIP-01).
   */
  newestWithOwnCopy(kind, events) {
    // Checked here rather than trusted from logout(): an account can change
    // without passing through it, and another account's follow list merged
    // into this one's purge would publish their follows as ours.
    const known = this.ownEvents.get(kind);
    const own = known && known.pubkey === this.pubkey ? known : null;
    return [...(own ? [own] : []), ...Array.from(events || [])].sort(
      (a, b) => b.created_at - a.created_at || (a.id < b.id ? -1 : 1),
    )[0];
  }

  /**
   * Liveness-positive prefilter shared by the hunt and Scout. Fills
   * activityMap with a synthetic single-event entry for every pubkey
   * already proven alive, so callers can skip relay queries for them.
   * Returns the number of users skipped.
   */
  async applyLivenessPrefilter(pubkeys, activityMap) {
    // ---- Prefilter: skip relay queries for provably-alive users ----
    // Two evidence sources, both LIVENESS-POSITIVE ONLY:
    //
    // 1. Cross-scan last-seen cache (localStorage): if this app's own
    //    previous scan recorded activity newer than every configured
    //    zombie threshold, the user cannot be a zombie by the app's own
    //    definition — no queries needed at all.
    // 2. Primal cache bulk lookup: a fresh cached profile event also proves
    //    recent publish activity. Cache silence proves nothing and is
    //    never used as zombie evidence.
    //
    // Skipped users get a synthetic single-event activity entry so every
    // downstream stage (classification, retry ladder, UI) sees them as the
    // active accounts the evidence says they are. Everyone NOT skipped
    // goes through the exact relay pipeline as before — false positives
    // are structurally impossible from this prefilter.
    const lastSeenCache = this.loadLastSeenCache();
    // Thresholds are user-configurable and NIP-78-synced, so read them live
    // at scan time — a hardcoded window would silently miss zombies for any
    // account whose configured shortest threshold is below it (e.g. a
    // 60-day "fresh" setting would want to flag 60–90-day-old accounts the
    // 90-day window skips).
    const { fresh, rotting, ancient } =
      zombieClassificationSettings.getSettings();
    const shortestThresholdDays = Math.min(fresh, rotting, ancient);
    let cacheProvenAlive = 0;
    let primalProvenAlive = 0;

    let primalLastSeen = new Map();
    try {
      const notYetProven = pubkeys.filter((pk) => {
        const seen = lastSeenCache.get(pk) || 0;
        // Conservative: the cache only skips when the recorded activity is
        // newer than the SHORTEST configured threshold. Longer thresholds
        // classify against a wider window and still need the user's real
        // newest event for the "last active" display.
        return (
          seen <
          Math.floor(Date.now() / 1000) - shortestThresholdDays * 86400
        );
      });

      if (notYetProven.length > 0) {
        console.log(
          `⚡ Primal prefilter: ${notYetProven.length} users not already proven alive by scan cache`,
        );
        primalLastSeen = await primalCacheService.getBulkLastSeen(notYetProven);
      }
    } catch (error) {
      console.warn("⚡ Primal prefilter unavailable, full relay scan:", error.message);
    }

    const nowSec = Math.floor(Date.now() / 1000);
    for (const pk of pubkeys) {
      const scanCacheSeen = lastSeenCache.get(pk) || 0;
      const primalSeen = primalLastSeen.get(pk) || 0;
      const provenAliveAt = Math.max(scanCacheSeen, primalSeen);

      if (provenAliveAt > nowSec - shortestThresholdDays * 86400) {
        if (scanCacheSeen >= provenAliveAt) cacheProvenAlive++;
        else primalProvenAlive++;
        activityMap.set(pk, [
          {
            id: `lastseen-cache:${pk}`,
            created_at: provenAliveAt,
            content: "",
            kind: 0, // synthetic liveness marker, not a real event
          },
        ]);
      }
    }
    if (cacheProvenAlive + primalProvenAlive > 0) {
      console.log(
        `⚡ Prefilter: ${cacheProvenAlive} proven alive by scan cache, ${primalProvenAlive} by Primal — skipped relay queries for both`,
      );
    }

    return cacheProvenAlive + primalProvenAlive;
  }

  /**
   * Record fresh liveness for the next scan's prefilter (shared by the hunt
   * and Scout).
   */
  recordLastSeen(pubkeys, activityMap) {
    // Record fresh liveness for the next scan's prefilter. Only real relay
    // evidence updates the cache — synthetic prefilter entries are skipped
    // so a wrong hint can never perpetuate itself. The cache is only ever
    // read to prove users ALIVE, so a stale entry costs relay queries,
    // never accuracy.
    const updatedCache = this.loadLastSeenCache();
    let cacheWrites = 0;
    for (const pk of pubkeys) {
      const events = activityMap.get(pk) || [];
      if (
        events.length > 0 &&
        events[0].id !== `lastseen-cache:${pk}` &&
        typeof events[0].created_at === "number"
      ) {
        const prev = updatedCache.get(pk) || 0;
        if (events[0].created_at > prev) {
          updatedCache.set(pk, events[0].created_at);
          cacheWrites++;
        }
      }
    }
    this.saveLastSeenCache(updatedCache);
    if (cacheWrites > 0) {
      console.log(
        `💾 Last-seen cache: ${cacheWrites} updates for future scans`,
      );
    }
  }

  /**
   * Count relays in the main pool that are currently connected.
   */
  getConnectedRelayCount() {
    try {
      const pool = this.ndk?.pool;
      if (typeof pool?.connectedRelays === "function") {
        return pool.connectedRelays().length;
      }
      const stats = pool?.stats?.();
      if (stats && typeof stats.connected === "number") {
        return stats.connected;
      }
      return Array.from(pool?.relays?.values() || []).filter((relay) =>
        isRelayConnected(relay),
      ).length;
    } catch (_) {
      return 0;
    }
  }

  async getProfilesActivity(pubkeys, limit = 10, progressCallback = null) {
    if (!pubkeys || pubkeys.length === 0) {
      return new Map();
    }

    await this.initialize();

    const activityMap = new Map();
    pubkeys.forEach((pubkey) => {
      activityMap.set(pubkey, []);
    });

    console.log(
      `🔍 Starting balanced activity scan for ${pubkeys.length} profiles...`,
    );

    // Concurrent lanes: instead of one strictly sequential batch loop, run
    // ACTIVITY_LANES lanes at once, each pulling batches from a shared
    // cursor. Same filters, same batch size, same per-batch recheck and
    // delay — identical queries, just overlapped, so per-relay load per
    // lane is unchanged and wall time drops roughly by the lane count.
    // Classification logic is untouched.
    const ACTIVITY_LANES = 5;

    // Smaller batches ensure each user gets relay coverage
    // Larger batches cause prolific posters to crowd out quieter users in results
    const batchSize = 10;
    const totalBatches = Math.ceil(pubkeys.length / batchSize);

    let cursor = 0;
    let completedBatches = 0;

    await this.applyLivenessPrefilter(pubkeys, activityMap);

    const runBatch = async (i, lane) => {
      const batch = pubkeys.slice(i, i + batchSize);
      const batchNum = Math.floor(i / batchSize) + 1;

      try {
        // No `kinds` — any signed event counts as liveness (see LIVENESS_KINDS).
        // Full year lookback to cover the whole zombie threshold range.
        // Higher per-user limit to avoid prolific posters crowding out quiet users.
        // Users already proven alive by the prefilter are excluded — their
        // synthetic entries stay untouched in activityMap.
        const batchNeedingRelay = batch.filter(
          (pk) => !activityMap.get(pk)?.length,
        );
        if (batchNeedingRelay.length === 0) {
          return; // whole batch prefilter-proven; nothing to query
        }
        const filter = {
          authors: batchNeedingRelay,
          limit: 20 * batchNeedingRelay.length, // 20 events per user to ensure coverage
          since: Math.floor(Date.now() / 1000) - 365 * 24 * 60 * 60, // 365 days - matches zombie thresholds
        };

        console.log(
          `📡 Batch ${batchNum}/${totalBatches}: Scanning ${batch.length} users (balanced approach)...`,
        );

        // Balanced timeout approach
        let events = new Set();
        try {
          const timeoutPromise = new Promise(
            (_, reject) =>
              setTimeout(() => reject(new Error("Request timeout")), 15000), // 15 second timeout
          );

          events = await Promise.race([
            this.ndk.fetchEvents(filter, {}, this.relaySetFor()),
            timeoutPromise,
          ]);

          console.log(`✅ Batch ${batchNum}: Found ${events.size} events`);
        } catch (error) {
          console.warn(
            `⚠️ Batch ${batchNum} failed: ${error.message}, continuing...`,
          );
          events = new Set(); // Empty set to continue
        }

        // Process events
        for (const event of events) {
          const pubkey = event.pubkey;
          const currentEvents = activityMap.get(pubkey) || [];
          currentEvents.push({
            id: event.id,
            created_at: event.created_at,
            content: event.content,
            kind: event.kind,
          });

          // Sort by most recent and keep only the limit
          currentEvents.sort((a, b) => b.created_at - a.created_at);
          activityMap.set(pubkey, currentEvents.slice(0, limit));
        }

        // Per-user recheck for users whose batch results are missing or stale.
        // Batch queries can let prolific posters crowd out quieter users'
        // recent activity even when the relay has it. A single-user query has
        // no such crowding and reliably returns each user's most recent events.
        //
        // We recheck:
        //   (a) users with zero events in the batch (would be misclassified ancient)
        //   (b) users whose newest event is older than RECHECK_STALE_THRESHOLD
        //       (might be misclassified as a zombie when they're actually active)
        const RECHECK_STALE_THRESHOLD_DAYS = 60;
        const staleCutoff =
          Math.floor(Date.now() / 1000) - RECHECK_STALE_THRESHOLD_DAYS * 86400;

        const usersToRecheck = batchNeedingRelay.filter((pk) => {
          const events = activityMap.get(pk) || [];
          if (events.length === 0) return true; // (a) no events
          return events[0].created_at < staleCutoff; // (b) newest is stale
        });

        if (usersToRecheck.length > 0) {
          console.log(
            `🔁 Batch ${batchNum}: rechecking ${usersToRecheck.length} user(s) (missing or stale)`,
          );
          const recheckPromises = usersToRecheck.map(async (pk) => {
            try {
              const evts = await this.fetchLivenessEvents(pk, limit);
              if (evts.length > 0) {
                // Only overwrite if the recheck found something newer than what
                // we already had — protects against the recheck returning only
                // older events than the batch already cached.
                const existing = activityMap.get(pk) || [];
                if (
                  existing.length === 0 ||
                  evts[0].created_at > existing[0].created_at
                ) {
                  activityMap.set(pk, evts);
                }
              }
            } catch (_) {}
          });
          await Promise.all(recheckPromises);
        }

        // Report batch completion with progress update
        if (progressCallback) {
          const processed = Math.min(i + batchSize, pubkeys.length);

          const completionData = {
            total: pubkeys.length,
            processed: processed,
            stage: `Completed batch ${batchNum}/${totalBatches} (${events.size} events)`,
            currentNpub: "",
          };
          progressCallback(completionData);
        }
        // Reasonable delay between batches
        if (i + batchSize < pubkeys.length) {
          await new Promise((resolve) => setTimeout(resolve, 300)); // 300ms delay
        }
      } catch (error) {
        console.error(`❌ Batch ${batchNum} failed:`, error);

        // Still report progress even on failure
        if (progressCallback) {
          progressCallback({
            total: pubkeys.length,
            processed: Math.min(i + batchSize, pubkeys.length),
            stage: `Batch ${batchNum} failed, continuing...`,
            currentNpub: "",
          });
        }

        // Continue with next batch
      }
    };

    // Lane worker: pull the next unclaimed batch index until the cursor
    // runs dry. Mutex-free because JS is single-threaded — the cursor
    // read/increment is atomic across await points.
    const laneWorker = async (lane) => {
      while (cursor < pubkeys.length) {
        const i = cursor;
        cursor += batchSize;
        await runBatch(i, lane);
        completedBatches++;
      }
    };

    // Progress reporter: lanes update out of order, so a monotonic
    // processed count keeps the UI from jumping backwards. Reported from
    // one interval ticker rather than per batch.
    const progressTicker = progressCallback
      ? setInterval(() => {
          progressCallback({
            total: pubkeys.length,
            processed: Math.min(completedBatches * batchSize, pubkeys.length),
            stage: `Scanning batch ${completedBatches}/${totalBatches} (${ACTIVITY_LANES} lanes)`,
            currentNpub: "",
          });
        }, 1000)
      : null;

    try {
      await Promise.all(
        Array.from({ length: ACTIVITY_LANES }, (_, lane) => laneWorker(lane)),
      );
    } finally {
      if (progressTicker) clearInterval(progressTicker);
    }

    this.recordLastSeen(pubkeys, activityMap);

    const activeProfiles = Array.from(activityMap.values()).filter(
      (events) => events.length > 0,
    ).length;
    console.log(
      `📊 Balanced activity scan complete. Found activity for ${activeProfiles} out of ${pubkeys.length} profiles.`,
    );

    // Final progress report
    if (progressCallback) {
      const finalData = {
        total: pubkeys.length,
        processed: pubkeys.length,
        stage: "Activity scanning complete",
        currentNpub: "",
      };
      progressCallback(finalData);
    }

    return activityMap;
  }

  /**
   * Aggressive retry method specifically for users showing "Unknown" activity
   * This method tries multiple strategies to find ANY activity
   */
  async aggressiveActivityRetry(pubkeys, progressCallback = null) {
    console.log(
      `🔍 AGGRESSIVE RETRY: Attempting to find activity for ${pubkeys.length} users with unknown activity`,
    );

    await this.initialize();
    const retryResults = new Map();

    // Initialize with empty arrays
    pubkeys.forEach((pubkey) => {
      retryResults.set(pubkey, []);
    });

    // Strategy 1: Single user queries with maximum event limits
    for (let i = 0; i < pubkeys.length; i++) {
      const pubkey = pubkeys[i];
      console.log(
        `🔍 RETRY STRATEGY 1: Individual search for ${pubkey.substring(0, 8)}...`,
      );

      if (progressCallback) {
        progressCallback({
          stage: `Aggressive retry: searching user ${i + 1}/${pubkeys.length}...`,
          currentNpub: pubkey.substring(0, 8) + "...",
          processed: i + 1,
          total: pubkeys.length,
        });
      }

      try {
        // No `kinds`: any signed event proves the key is in use. Only when
        // that comes back empty retry with the explicit kind list, for
        // relays that mishandle kind-less filters.
        const individualFilter = {
          authors: [pubkey],
          limit: 500, // Very high limit for individual search
          // No time limit - search all time
        };

        const search = (filter) =>
          Promise.race([
            this.ndk.fetchEvents(filter, {}, this.relaySetFor()),
            new Promise((_, reject) =>
              setTimeout(
                () => reject(new Error("Individual search timeout")),
                15000,
              ),
            ),
          ]);

        // Ask for every kind and, concurrently, with the kind list, then
        // merge: relays like purplepag.es reject kind-less filters, so
        // older events elsewhere must not hide what only they hold. One
        // query timing out must not discard the other's results.
        const [anyKind, kinded] = await Promise.all([
          search(individualFilter).catch(() => new Set()),
          search({ ...individualFilter, kinds: LIVENESS_KINDS }).catch(
            () => new Set(),
          ),
        ]);
        const byId = new Map();
        for (const e of [...anyKind, ...kinded]) if (!byId.has(e.id)) byId.set(e.id, e);
        const events = new Set(byId.values());

        for (const event of events) {
          const currentEvents = retryResults.get(pubkey) || [];
          currentEvents.push({
            id: event.id,
            created_at: event.created_at,
            content: event.content,
            kind: event.kind,
          });
          retryResults.set(pubkey, currentEvents);
        }

        // If default pool relays still didn't prove liveness, check healthy
        // extra deep-scan relays independently via SimplePool (avoids NDK's
        // early-EOSE cutoff on newly-connecting relays and leaves the pool clean).
        if (
          !provesAlive(retryResults.get(pubkey) || []) &&
          this.ndk?.pool?.relays?.size > 0
        ) {
          const poolKeys = new Set([
            ...this.relays.map(relayKey),
            ...Array.from(this.ndk.pool.relays.keys()).map(relayKey),
          ]);
          const deepRelays = DEEP_SCAN_RELAYS.filter(
            (url) => !poolKeys.has(relayKey(url)),
          );
          if (deepRelays.length > 0) {
            const deepScan = await this.scanRelaysForLiveness(
              deepRelays,
              pubkey,
              10,
              { timeoutMs: 6000 },
            );
            if (deepScan.events.length > 0) {
              const merged = mergeNewest(
                retryResults.get(pubkey) || [],
                deepScan.events.map((e) => ({
                  id: e.id,
                  created_at: e.created_at,
                  content: e.content,
                  kind: e.kind,
                })),
                50,
              );
              retryResults.set(pubkey, merged);
            }
          }
        }

        if ((retryResults.get(pubkey) || []).length > 0) {
          console.log(
            `🎉 RETRY SUCCESS: Found ${retryResults.get(pubkey).length} events for ${pubkey.substring(0, 8)}... using individual search`,
          );
        }
      } catch (error) {
        console.warn(
          `Individual search failed for ${pubkey.substring(0, 8)}...:`,
          error.message,
        );
      }

      // Small delay between individual searches
      await new Promise((resolve) => setTimeout(resolve, 200));
    }

    // Strategy 2: Look for just the most basic activity (kind 1 posts only)
    const stillEmpty = pubkeys.filter(
      (pubkey) => (retryResults.get(pubkey) || []).length === 0,
    );

    if (stillEmpty.length > 0) {
      console.log(
        `🔍 RETRY STRATEGY 2: Basic post search for ${stillEmpty.length} remaining users`,
      );

      const basicBatchSize = 3;
      for (let i = 0; i < stillEmpty.length; i += basicBatchSize) {
        const batch = stillEmpty.slice(i, i + basicBatchSize);

        try {
          const basicFilter = {
            kinds: [1], // Just text notes/posts
            authors: batch,
            limit: 1000, // Very high limit
            // No time limit
          };

          const events = await Promise.race([
            this.ndk.fetchEvents(basicFilter, {}, this.relaySetFor()),
            new Promise((_, reject) =>
              setTimeout(
                () => reject(new Error("Basic search timeout")),
                10000,
              ),
            ),
          ]);

          for (const event of events) {
            const currentEvents = retryResults.get(event.pubkey) || [];
            currentEvents.push({
              id: event.id,
              created_at: event.created_at,
              content: event.content,
              kind: event.kind,
            });
            retryResults.set(event.pubkey, currentEvents);
          }

          if (events.size > 0) {
            console.log(
              `🎉 RETRY SUCCESS: Found ${events.size} basic posts in batch ${Math.floor(i / basicBatchSize) + 1}`,
            );
          }
        } catch (error) {
          console.warn(`Basic search failed for batch:`, error.message);
        }

        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }

    // Sort all results by most recent
    for (const [pubkey, events] of retryResults.entries()) {
      if (events.length > 0) {
        events.sort((a, b) => b.created_at - a.created_at);
        retryResults.set(pubkey, events.slice(0, 10)); // Keep top 10
      }
    }

    const foundActivity = Array.from(retryResults.values()).filter(
      (events) => events.length > 0,
    ).length;
    console.log(
      `🔍 AGGRESSIVE RETRY COMPLETE: Found activity for ${foundActivity}/${pubkeys.length} users`,
    );

    return retryResults;
  }

  async createUnfollowEvent(pubkeysToRemove, options = {}) {
    if (!this.pubkey) {
      throw new Error("Public key not set");
    }

    console.log("Current pubkey:", this.pubkey);
    console.log(
      "Creating unfollow event for",
      pubkeysToRemove.length,
      "pubkeys",
    );

    if (!pubkeysToRemove || pubkeysToRemove.length === 0) {
      throw new Error("No pubkeys to remove");
    }

    // Fetch the complete current contacts event from BOTH default relays and
    // the user's NIP-65 write relays so a stale default relay cannot hand the
    // purge an older list (and ensure userRelayList is loaded for publishing).
    const {
      events: eventArray,
      mostRecentEvent,
      writeRelays,
      writeRelaysAnswered,
    } = await this.fetchCurrentFollowListEvents();

    if (!mostRecentEvent) {
      throw new Error("No follow list events found");
    }

    // Confirm at least one declared NIP-65 write relay answered before signing
    // a new kind:3: otherwise a stale default relay could feed us an older list
    // and republishing would overwrite purges made on other relays/sessions.
    if (
      !options.skipWriteRelayCheck &&
      writeRelays.length > 0 &&
      writeRelaysAnswered === 0
    ) {
      throw new Error(
        "Could not confirm your current follow list on any of your write relays. Refusing to publish kind:3 to avoid overwriting your follows with a stale list. Check your relay connections and try again.",
      );
    }

    console.log(
      `Found ${eventArray.length} follow list events, using most recent from ${new Date(mostRecentEvent.created_at * 1000)}`,
    );

    // Separate user follows ('p' tags) from all other tags (including 't' tags)
    const userFollowTags = mostRecentEvent.tags.filter(
      (tag) => tag[0] === "p" && tag[1],
    );
    const nonUserTags = mostRecentEvent.tags.filter((tag) => tag[0] !== "p");

    console.log(
      `Current tags: ${userFollowTags.length} user follows, ${nonUserTags.length} other tags (topics, relays, etc.)`,
    );
    console.log(
      "Non-user tags:",
      nonUserTags.map((tag) => `${tag[0]}:${tag[1] || ""}`).join(", "),
    );

    // Remove the specified pubkeys from user follow tags only
    const newUserFollowTags = userFollowTags.filter(
      (tag) => !pubkeysToRemove.includes(tag[1]),
    );
    console.log(
      `Filtered user follows: ${userFollowTags.length} -> ${newUserFollowTags.length} (removed ${userFollowTags.length - newUserFollowTags.length})`,
    );

    // Guard against republishing a stale or unexpectedly drifted kind:3.
    if (!options.force) {
      const known =
        this.lastFollowListEvent &&
        this.lastFollowListEvent.pubkey === this.pubkey
          ? this.lastFollowListEvent
          : null;
      const expectedCount =
        typeof options.expectedFollowCount === "number"
          ? options.expectedFollowCount
          : known?.followCount;
      const fetchedValidCount = this.countValidFollowPubkeys(mostRecentEvent);
      const newValidCount = this.countValidFollowPubkeys({
        tags: newUserFollowTags,
      });

      if (known && mostRecentEvent.id !== known.id) {
        if (mostRecentEvent.created_at < known.created_at) {
          throw new Error(
            `Relays returned an older follow list (${fetchedValidCount} follows) than the one you scanned (${known.followCount} follows). Refusing to publish kind:3 to avoid restoring previously unfollowed accounts. Please refresh and try again.`,
          );
        }
      }

      if (
        typeof expectedCount === "number" &&
        expectedCount > 0 &&
        (!known || mostRecentEvent.id !== known.id)
      ) {
        if (newValidCount > expectedCount) {
          throw new Error(
            `Follow list mismatch detected before publishing: relays returned ${fetchedValidCount} follows (expected ~${expectedCount}), so unfollowing would increase your count to ${newValidCount}. Refusing to publish kind:3 — please re-scan or check Recovery first.`,
          );
        }

        const drift = Math.abs(fetchedValidCount - expectedCount);
        if (drift >= 25 || drift / expectedCount >= 0.1) {
          throw new Error(
            `Your live follow list changed significantly since you scanned (${expectedCount} → ${fetchedValidCount} follows). Refusing to publish kind:3 without a fresh scan — please re-scan or check Recovery first.`,
          );
        }
      }
    }

    // Combine the preserved non-user tags with the filtered user follow tags
    const tags = [...nonUserTags, ...newUserFollowTags];

    console.log(
      `Final tag count: ${tags.length} (${newUserFollowTags.length} user follows + ${nonUserTags.length} preserved tags)`,
    );

    // Check if the event would be too large
    if (newUserFollowTags.length > 1000) {
      console.warn(
        "⚠️ Large follow list detected:",
        newUserFollowTags.length,
        "follows",
      );
      console.warn(
        "⚠️ Some Nostr extensions may have trouble with very large follow lists",
      );
      console.warn(
        "⚠️ If signing fails, you may need to unfollow users in smaller batches",
      );
    }

    // Estimate event size with all tags
    const estimatedSize = JSON.stringify({
      kind: 3,
      created_at: Math.floor(Date.now() / 1000),
      tags: tags,
      content: mostRecentEvent.content || "",
    }).length;

    console.log(
      "📏 Estimated event size:",
      Math.round(estimatedSize / 1024),
      "KB",
    );

    if (estimatedSize > 1024 * 1024) {
      // 1MB
      throw new Error(
        `Follow list too large (${Math.round(estimatedSize / 1024)} KB). Please unfollow users in smaller batches.`,
      );
    }

    // Note NIP-46 transport limit — nip46Service.signEvent() handles NIP-07 fallback automatically
    if (this.signingMethod === 'nip46' && estimatedSize > 60000) {
      console.log(
        `[NostrService] Event size (${Math.round(estimatedSize / 1024)} KB) exceeds NIP-46 limit. Will use NIP-07 fallback if available.`,
      );
    }

    console.log("Preserved all non-user tags and filtered user follows only");

    // Create the event with preserved content and all tags. Dated after the
    // version it replaces even when that one is from the future: a clobbering
    // client with a skewed clock would otherwise outrank this edit, and relays
    // would keep serving the clobber as if the purge never happened.
    const event = {
      kind: 3,
      created_at: Math.max(
        Math.floor(Date.now() / 1000),
        mostRecentEvent.created_at + 1,
      ),
      tags: tags,
      content: mostRecentEvent.content || "",
    };

    // Ensure appropriate signing method is ready
    if (!this.isSigningReady()) {
      if (this.signingMethod === "nip07") {
        console.log("🔄 Extension not ready, attempting connection...");
        await this.connectExtension();
      } else if (this.signingMethod === "nip46") {
        throw new Error(
          "NIP-46 bunker not connected. Please connect your bunker first.",
        );
      }
    }

    // Double-check connection is still valid
    if (!this.isSigningReady()) {
      throw new Error(
        `Unable to establish connection with signing method: ${this.signingMethod}`,
      );
    }

    console.log("🔐 Starting signing process...");
    console.log("Event to sign:", {
      kind: event.kind,
      created_at: event.created_at,
      tags: event.tags.length,
      content: event.content.length,
    });

    // Log signing method being used
    console.log("🔌 Using signing method:", this.signingMethod);
    if (
      this.signingMethod === "nip07" &&
      typeof window !== "undefined" &&
      window.nostr
    ) {
      const extensionType = window.nostr.constructor?.name || "unknown";
      console.log("🔌 Extension type:", extensionType);
    }

    // Sign event using appropriate method
    let signedEvent;
    try {
      signedEvent = await this.signEventWithCurrentMethod(event);

      console.log("✅ Event signed successfully:", signedEvent.id);

      // Publish to relays (NIP-65 write relays + default relays)
      const publishResults = await this.publishEventToRelays(signedEvent);

      console.log(
        `✅ Event published to ${publishResults.successful}/${publishResults.total} relays`,
      );

      if (publishResults.successful === 0) {
        throw new Error(
          "Failed to publish to any relays. Please check your internet connection.",
        );
      }

      const normalizedWriteSet = new Set(
        writeRelays.map((u) => this.normalizeRelayUrl(u).toLowerCase()),
      );
      const writeRelaysAccepted = (publishResults.accepted || []).filter((u) =>
        normalizedWriteSet.has(this.normalizeRelayUrl(u).toLowerCase()),
      ).length;
      if (writeRelays.length > 0 && writeRelaysAccepted === 0) {
        console.warn(
          `⚠️ None of your ${writeRelays.length} NIP-65 write relay(s) accepted the kind:3 update (accepted by ${publishResults.successful} other relay(s)). Other clients reading your write relays may still see an older list.`,
        );
      }

      this.rememberOwnEvent(signedEvent);
      // A purge is a cut the user asked for. Recovery would otherwise read it
      // as a clobber and recommend re-following everyone it removed.
      markDeliberateEdit(this.pubkey, signedEvent.id);

      return {
        success: true,
        removedCount: pubkeysToRemove.length,
        newFollowCount: newUserFollowTags.length,
        publishedToRelays: publishResults.successful,
        writeRelaysAccepted,
        writeRelaysTotal: writeRelays.length,
      };
    } catch (signingError) {
      console.error("❌ Signing failed:", signingError);

      // Handle signing errors based on method
      if (this.signingMethod === "nip07") {
        // NIP-07 specific error handling
        if (
          signingError.message &&
          signingError.message.toLowerCase().includes("user rejected")
        ) {
          throw new Error(
            "You rejected the signing request. Please try again and approve the signing prompt to update your follow list.",
          );
        } else if (
          signingError.message &&
          signingError.message.toLowerCase().includes("timeout")
        ) {
          throw new Error(
            "Signing request timed out. Your extension may not be responding. Please check if your extension is unlocked and try again.",
          );
        } else if (
          signingError.message.includes("not authorized") ||
          signingError.message.includes("permission")
        ) {
          throw new Error(
            "Extension permissions not granted. Please check your Nostr extension settings for this site.",
          );
        } else {
          throw new Error(
            `Failed to sign follow list update: ${signingError.message}. Check your Nostr extension is unlocked and permissions are granted.`,
          );
        }
      } else if (this.signingMethod === "nip46") {
        // NIP-46 specific error handling
        if (
          signingError.message &&
          signingError.message.toLowerCase().includes("rejected")
        ) {
          throw new Error(
            "Signing was rejected in your bunker app. Please approve the signing request to update your follow list.",
          );
        } else if (
          signingError.message &&
          signingError.message.toLowerCase().includes("timeout")
        ) {
          throw new Error(
            "Signing request timed out. Please check your bunker app is responding.",
          );
        } else {
          throw new Error(
            `Failed to sign follow list update: ${signingError.message}. Check your bunker connection.`,
          );
        }
      } else {
        throw new Error(
          `Failed to sign follow list update: ${signingError.message}`,
        );
      }
    }
  }

  async publishEventToRelays(signedEvent, relays = null) {
    if (!relays && this.pubkey) {
      await this.ensureUserRelayList();
    }
    const relaysToUse = relays || this.getPublishRelays();

    if (!relaysToUse || relaysToUse.length === 0) {
      console.warn("⚠️ No relays available to publish to");
      return { successful: 0, failed: 0, total: 0, accepted: [], rejected: [] };
    }

    // Publish via SimplePool so we read each relay's OK reply. The previous
    // hand-rolled WebSocket path sent EVENT and reported success on socket-open
    // (and even on socket close) without ever reading the relay's OK response,
    // so rejected/dropped events were silently counted as delivered. SimplePool
    // resolves the per-relay promise only on OK:true and rejects on OK:false,
    // relay error, or auth-required close.
    const PUBLISH_TIMEOUT_MS = 10000;
    const pool = new SimplePool();

    let settled;
    try {
      settled = await Promise.allSettled(
        pool.publish(relaysToUse, signedEvent).map((p) =>
          Promise.race([
            p,
            new Promise((_, reject) =>
              setTimeout(
                () => reject(new Error("publish timeout")),
                PUBLISH_TIMEOUT_MS,
              ),
            ),
          ]),
        ),
      );
    } finally {
      try {
        pool.close(relaysToUse);
      } catch {
        // Best-effort cleanup; SimplePool can throw on already-closed sockets.
      }
    }

    const accepted = [];
    const rejected = [];
    settled.forEach((r, i) => {
      if (r.status === "fulfilled") {
        accepted.push(relaysToUse[i]);
      } else {
        rejected.push({
          relay: relaysToUse[i],
          reason: String(r.reason?.message || r.reason || "unknown"),
        });
      }
    });

    console.log(
      `📡 Publish: accepted by ${accepted.length}/${relaysToUse.length} relay(s)`,
    );
    accepted.forEach((r) => console.log(`  ✓ ${r}`));
    rejected.forEach((r) => console.log(`  ✗ ${r.relay} — ${r.reason}`));

    return {
      successful: accepted.length,
      failed: rejected.length,
      total: relaysToUse.length,
      accepted,
      rejected,
    };
  }

  /**
   * Sign and publish a kind:1 text note (e.g. a shared Zombie Check result)
   * with the user's current signing method and publish relays. Follows the
   * same readiness flow as _publishRelayListUpdate: attempt the extension
   * connection on first use, then fail with a clear message if still unable.
   */
  async publishTextNote(content, tags = []) {
    const event = {
      kind: 1,
      created_at: Math.floor(Date.now() / 1000),
      tags,
      content,
    };

    if (!this.isSigningReady()) {
      if (this.signingMethod === "nip07") {
        await this.connectExtension();
      } else if (this.signingMethod === "nip46") {
        throw new Error(
          "NIP-46 bunker not connected. Please connect your bunker first.",
        );
      } else {
        throw new Error("No signing method available to publish the note.");
      }
    }

    if (!this.isSigningReady()) {
      throw new Error(
        `Unable to establish connection with signing method: ${this.signingMethod}`,
      );
    }

    const signedEvent = await this.signEventWithCurrentMethod(event);
    const publishResults = await this.publishEventToRelays(signedEvent);

    return {
      success: publishResults.successful > 0,
      eventId: signedEvent.id,
      publishedToRelays: publishResults.successful,
      totalRelays: publishResults.total,
    };
  }

  async backupFollowList() {
    if (!this.pubkey) {
      throw new Error("Public key not set");
    }

    const followList = await this.getFollowList();

    // Create a backup object
    const backup = {
      pubkey: this.pubkey,
      npub: this.hexToNpub(this.pubkey),
      timestamp: Date.now(),
      followCount: followList.length,
      follows: followList,
    };

    return backup;
  }

  logout() {
    // Clear common state
    this.pubkey = null;
    this.userProfile = null;
    this.follows.clear();
    this.ownEvents.clear();
    this.userRelayList = null;
    this.userRelayListPubkey = null;
    this.followsRelayLists.clear();
    this.followListConflict = null;
    this.lastFollowListEvent = null;

    // Clear NIP-07 specific state
    this.extensionConnected = false;
    this.extensionAuthorized = false;
    this.connectionPromise = null;

    // Disconnect NIP-46 if connected
    if (this.signingMethod === "nip46") {
      this.nip46Service.disconnect();
    }

    // Clear sessions from localStorage
    localStorage.removeItem("nostr_session");
    localStorage.removeItem("signing_method");

    // Disconnect from relays
    if (this.ndk) {
      this.ndk = null;
    }

    // Reset to default signing method
    this.signingMethod = "nip07";

    console.log("✅ User logged out - all connection state cleared");
  }

  saveSession() {
    if (this.pubkey && this.userProfile) {
      const session = {
        pubkey: this.pubkey,
        userProfile: this.userProfile,
        timestamp: Date.now(),
      };
      localStorage.setItem("nostr_session", JSON.stringify(session));
    }
  }

  async restoreSession() {
    try {
      // Try to restore based on signing method
      if (this.signingMethod === "nip07") {
        return await this.restoreNip07Session();
      } else if (this.signingMethod === "nip46") {
        return await this.restoreNip46Session();
      }
    } catch (error) {
      console.error("Failed to restore session:", error);
    }

    return false;
  }

  async restoreNip07Session() {
    try {
      const sessionData = localStorage.getItem("nostr_session");

      if (sessionData) {
        const session = JSON.parse(sessionData);

        // Check if session is not too old (24 hours)
        const maxAge = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
        if (Date.now() - session.timestamp < maxAge) {
          // Restore session data
          this.pubkey = session.pubkey;
          this.userProfile = session.userProfile;

          // Check if extension is still available and responsive
          if (typeof window.nostr !== "undefined") {
            try {
              // Test if extension is still working (quick check)
              const currentPubkey = await Promise.race([
                window.nostr.getPublicKey(),
                new Promise((_, reject) =>
                  setTimeout(
                    () => reject(new Error("Extension check timeout")),
                    3000,
                  ),
                ),
              ]);

              // Verify it's the same user
              if (currentPubkey === this.pubkey) {
                this.extensionConnected = true;
                this.extensionAuthorized = true;

                // Initialize NDK connection
                await this.initialize();

                // Load user's NIP-65 relay list so purges & reads include their write relays
                await this.ensureUserRelayList();

                console.log("✅ NIP-07 session restored successfully");

                // Trigger relay sync (non-blocking, delayed to allow initialization)
                setTimeout(() => {
                  console.log(
                    "🔄 Triggering automatic relay sync on session restore...",
                  );
                  syncManager
                    .syncAll()
                    .then((result) => {
                      if (result.success) {
                        console.log(
                          `✅ Auto-sync complete: synced ${result.synced.length} services`,
                        );
                      } else {
                        console.warn(
                          "⚠️ Auto-sync failed:",
                          result.error || result.message,
                        );
                      }
                    })
                    .catch((error) => {
                      console.warn("⚠️ Auto-sync error:", error);
                    });
                }, 1000); // Delay 1 second to allow full initialization

                return true;
              } else {
                console.log("⚠️ Different user detected - clearing session");
                localStorage.removeItem("nostr_session");
              }
            } catch (extensionError) {
              console.log("⚠️ Extension not responsive - session invalid");
              localStorage.removeItem("nostr_session");
            }
          } else {
            console.log("⚠️ Extension not available - clearing session");
            localStorage.removeItem("nostr_session");
          }
        } else {
          // Session expired, clear it
          console.log("⚠️ NIP-07 session expired - clearing");
          localStorage.removeItem("nostr_session");
        }
      }
    } catch (error) {
      console.error("Failed to restore NIP-07 session:", error);
      localStorage.removeItem("nostr_session");
    }

    return false;
  }

  async restoreNip46Session() {
    try {
      const restored = await this.nip46Service.restoreConnection();
      if (restored) {
        // Get pubkey from restored connection
        this.pubkey = await this.nip46Service.getPublicKey();

        // Load user profile
        await this.loadUserProfile();

        // Initialize NDK with NIP-46 signer
        await this.initialize();

        // Load user's NIP-65 relay list so purges & reads include their write relays
        await this.ensureUserRelayList();

        console.log("✅ NIP-46 session restored successfully");

        // Trigger relay sync (non-blocking, delayed to allow initialization)
        setTimeout(() => {
          console.log(
            "🔄 Triggering automatic relay sync on NIP-46 session restore...",
          );
          syncManager
            .syncAll()
            .then((result) => {
              if (result.success) {
                console.log(
                  `✅ Auto-sync complete: synced ${result.synced.length} services`,
                );
              } else {
                console.warn(
                  "⚠️ Auto-sync failed:",
                  result.error || result.message,
                );
              }
            })
            .catch((error) => {
              console.warn("⚠️ Auto-sync error:", error);
            });
        }, 1000); // Delay 1 second to allow full initialization

        return true;
      }
    } catch (error) {
      console.error("Failed to restore NIP-46 session:", error);
    }

    return false;
  }

  /**
   * Parse a NIP-65 relay list event into a structured format
   */
  parseRelayList(event) {
    if (!event || event.kind !== 10002) {
      return null;
    }

    const relayList = {
      readRelays: [],
      writeRelays: [],
      bothRelays: [],
      lastUpdated: event.created_at,
    };

    // Parse r tags from the relay list event
    for (const tag of event.tags) {
      if (tag[0] === "r" && tag[1]) {
        const relayUrl = tag[1];
        const permission = tag[2]; // 'read', 'write', or undefined (both)

        if (permission === "read") {
          relayList.readRelays.push(relayUrl);
        } else if (permission === "write") {
          relayList.writeRelays.push(relayUrl);
        } else {
          // No permission specified means both read and write
          relayList.bothRelays.push(relayUrl);
        }
      }
    }

    return relayList;
  }

  normalizeRelayUrl(relayUrl) {
    return relayUrl.trim().replace(/\/$/, "");
  }

  buildRelayListTags(relayList) {
    return [
      ...relayList.bothRelays.map((relay) => ["r", relay]),
      ...relayList.readRelays.map((relay) => ["r", relay, "read"]),
      ...relayList.writeRelays.map((relay) => ["r", relay, "write"]),
    ];
  }

  async addRelayToNip65(relayUrl, { read = true, write = true } = {}) {
    if (!relayUrl) {
      throw new Error("Relay URL is required.");
    }

    const normalizedRelay = this.normalizeRelayUrl(relayUrl);

    try {
      const url = new URL(normalizedRelay);
      if (!["wss:", "ws:"].includes(url.protocol)) {
        throw new Error("Relay URL must start with wss:// or ws://");
      }
    } catch (error) {
      throw new Error("Invalid relay URL.");
    }

    if (!read && !write) {
      throw new Error("Relay must be added as read, write, or both.");
    }

    await this.getPublicKey();

    let relayList = this.userRelayList;
    if (!relayList) {
      relayList = await this.fetchUserRelayList();
    }
    if (!relayList) {
      relayList = {
        readRelays: [],
        writeRelays: [],
        bothRelays: [],
        lastUpdated: 0,
      };
    }

    const normalizeList = (list) =>
      list.map((relay) => this.normalizeRelayUrl(relay));
    const readRelays = new Set(normalizeList(relayList.readRelays));
    const writeRelays = new Set(normalizeList(relayList.writeRelays));
    const bothRelays = new Set(normalizeList(relayList.bothRelays));

    readRelays.delete(normalizedRelay);
    writeRelays.delete(normalizedRelay);
    bothRelays.delete(normalizedRelay);

    if (read && write) {
      bothRelays.add(normalizedRelay);
    } else if (read) {
      readRelays.add(normalizedRelay);
    } else {
      writeRelays.add(normalizedRelay);
    }

    for (const relay of bothRelays) {
      readRelays.delete(relay);
      writeRelays.delete(relay);
    }

    const updatedRelayList = {
      readRelays: Array.from(readRelays),
      writeRelays: Array.from(writeRelays),
      bothRelays: Array.from(bothRelays),
      lastUpdated: Math.floor(Date.now() / 1000),
    };

    return await this._publishRelayListUpdate(updatedRelayList);
  }

  /**
   * Remove a relay entirely from the user's NIP-65 list and republish the
   * kind:10002 event.
   */
  async removeRelayFromNip65(relayUrl) {
    if (!relayUrl) {
      throw new Error("Relay URL is required.");
    }
    const normalizedRelay = this.normalizeRelayUrl(relayUrl);

    await this.getPublicKey();

    let relayList = this.userRelayList;
    if (!relayList) {
      relayList = await this.fetchUserRelayList();
    }
    if (!relayList) {
      throw new Error("No relay list found to remove from.");
    }

    const normalizeList = (list) =>
      list.map((relay) => this.normalizeRelayUrl(relay));
    const readRelays = new Set(normalizeList(relayList.readRelays));
    const writeRelays = new Set(normalizeList(relayList.writeRelays));
    const bothRelays = new Set(normalizeList(relayList.bothRelays));

    // Delete from all three sets (no short-circuit) so a relay that somehow
    // appears in more than one bucket is fully removed.
    const existedRead = readRelays.delete(normalizedRelay);
    const existedWrite = writeRelays.delete(normalizedRelay);
    const existedBoth = bothRelays.delete(normalizedRelay);
    if (!existedRead && !existedWrite && !existedBoth) {
      throw new Error("That relay is not in your relay list.");
    }

    const updatedRelayList = {
      readRelays: Array.from(readRelays),
      writeRelays: Array.from(writeRelays),
      bothRelays: Array.from(bothRelays),
      lastUpdated: Math.floor(Date.now() / 1000),
    };

    return await this._publishRelayListUpdate(updatedRelayList);
  }

  /**
   * Sign and publish a kind:10002 relay list, mapping signer/publish errors to
   * user-friendly messages. Shared by addRelayToNip65 and removeRelayFromNip65.
   */
  async _publishRelayListUpdate(updatedRelayList) {
    const event = {
      kind: 10002,
      created_at: updatedRelayList.lastUpdated,
      tags: this.buildRelayListTags(updatedRelayList),
      content: "",
    };

    if (!this.isSigningReady()) {
      if (this.signingMethod === "nip07") {
        await this.connectExtension();
      } else if (this.signingMethod === "nip46") {
        throw new Error(
          "NIP-46 bunker not connected. Please connect your bunker first.",
        );
      }
    }

    if (!this.isSigningReady()) {
      throw new Error(
        `Unable to establish connection with signing method: ${this.signingMethod}`,
      );
    }

    let signedEvent;
    try {
      signedEvent = await this.signEventWithCurrentMethod(event);

      const publishResults = await this.publishEventToRelays(signedEvent);

      if (publishResults.successful === 0) {
        throw new Error(
          "Failed to publish to any relays. Please check your internet connection.",
        );
      }

      this.userRelayList = updatedRelayList;

      return {
        success: true,
        relayList: updatedRelayList,
        publishedToRelays: publishResults.successful,
      };
    } catch (signingError) {
      if (this.signingMethod === "nip07") {
        if (
          signingError.message &&
          signingError.message.toLowerCase().includes("user rejected")
        ) {
          throw new Error(
            "You rejected the signing request. Please approve it to publish your relay list.",
          );
        } else if (
          signingError.message &&
          signingError.message.toLowerCase().includes("timeout")
        ) {
          throw new Error(
            "Signing request timed out. Please check your extension and try again.",
          );
        } else if (
          signingError.message.includes("not authorized") ||
          signingError.message.includes("permission")
        ) {
          throw new Error(
            "Extension permissions not granted. Please check your Nostr extension settings for this site.",
          );
        }
        throw new Error(
          `Failed to sign relay list update: ${signingError.message}. Check your Nostr extension is unlocked and permissions are granted.`,
        );
      } else if (this.signingMethod === "nip46") {
        if (
          signingError.message &&
          signingError.message.toLowerCase().includes("rejected")
        ) {
          throw new Error(
            "Signing was rejected in your bunker app. Please approve the signing request to publish your relay list.",
          );
        } else if (
          signingError.message &&
          signingError.message.toLowerCase().includes("timeout")
        ) {
          throw new Error(
            "Signing request timed out. Please check your bunker app is responding.",
          );
        }
        throw new Error(
          `Failed to sign relay list update: ${signingError.message}. Check your bunker connection.`,
        );
      }

      throw new Error(
        `Failed to sign relay list update: ${signingError.message}`,
      );
    }
  }

  /**
   * Get effective read relays for a user (bothRelays + readRelays)
   */
  getReadRelays(relayList) {
    if (!relayList) return [];
    return [...relayList.bothRelays, ...relayList.readRelays];
  }

  /**
   * Get effective write relays for a user (bothRelays + writeRelays)
   */
  getWriteRelays(relayList) {
    if (!relayList) return [];
    return [...relayList.bothRelays, ...relayList.writeRelays];
  }

  /**
   * Fetch the relay list for a specific pubkey
   */
  async fetchRelayList(pubkey) {
    if (!this.ndk) {
      await this.initialize();
    }

    try {
      const filter = {
        kinds: [10002],
        authors: [pubkey],
        limit: 1,
      };

      console.log(
        `🔍 Fetching NIP-65 relay list for ${pubkey.substring(0, 8)}...`,
      );

      // Use fetchEvents approach directly (same as follow lists) - faster and more reliable
      try {
        const events = await this.ndk.fetchEvents(
          {
            kinds: [10002],
            authors: [pubkey],
            limit: 1,
          },
          {},
          this.relaySetFor(),
        );

        if (events && events.size > 0) {
          const eventArray = Array.from(events).sort(
            (a, b) => b.created_at - a.created_at,
          );
          const relayList = this.parseRelayList(eventArray[0]);
          console.log(
            `✅ Found relay list for ${pubkey.substring(0, 8)}...:`,
            relayList,
          );
          return relayList;
        } else {
          console.log(
            `❌ No relay list found for ${pubkey.substring(0, 8)}...`,
          );
        }
      } catch (fastError) {
        console.warn(
          "⚠️ fetchEvents method failed, falling back to subscription:",
          fastError,
        );
      }

      // Fallback to subscription method only if fetchEvents fails
      const connectedRelays = Array.from(
        this.ndk?.pool?.relays?.values() || [],
      ).filter((r) => isRelayConnected(r));

      console.log("🔧 NDK state for fallback:", {
        exists: !!this.ndk,
        signingMethod: this.signingMethod,
        relaysCount: this.ndk?.pool?.relays?.size || 0,
        connectedRelays: connectedRelays.length,
        relayUrls: connectedRelays.map((r) => r.url),
      });

      // If no relays are connected yet, wait briefly for connections to establish
      if (connectedRelays.length === 0) {
        console.log("⏳ No relays connected yet, waiting for connections...");

        // Wait up to 3 seconds for at least one relay to connect (fallback only)
        let attempts = 0;
        const maxAttempts = 6; // 6 x 500ms = 3 seconds max

        while (attempts < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          attempts++;

          const nowConnectedRelays = Array.from(
            this.ndk?.pool?.relays?.values() || [],
          ).filter((r) => isRelayConnected(r));

          if (nowConnectedRelays.length > 0) {
            console.log(
              `✅ Connected to ${nowConnectedRelays.length} relays after ${attempts * 500}ms`,
            );
            console.log(
              `📡 Connected relay URLs:`,
              nowConnectedRelays.map((r) => r.url),
            );
            break;
          }

          if (attempts % 6 === 0) {
            // Log every 3 seconds
            console.log(
              `⏳ Still waiting for relay connections... (${attempts * 500}ms)`,
            );
            // Log relay statuses to debug connection issues
            const allRelays = Array.from(
              this.ndk?.pool?.relays?.values() || [],
            );
            const relayStatuses = allRelays.map((r) => ({
              url: r.url,
              status: r.connectivity.status,
              statusText:
                r.connectivity.status === 0
                  ? "connecting"
                  : isRelayConnected(r)
                    ? "connected"
                    : "disconnected",
            }));
            console.log(`🔍 Current relay statuses:`, relayStatuses);

            // Log individual relay status for clarity
            relayStatuses.forEach((relay) => {
              console.log(
                `  📡 ${relay.url}: ${relay.statusText} (${relay.status})`,
              );
            });
          }
        }

        const finalConnectedRelays = Array.from(
          this.ndk?.pool?.relays?.values() || [],
        ).filter((r) => isRelayConnected(r));

        if (finalConnectedRelays.length === 0) {
          console.warn(
            "⚠️ No relays connected after 3 second fallback timeout",
          );
          return null; // Return null since primary method already tried fetchEvents
        }
      }

      const events = [];
      const subscription = this.ndk.subscribe(filter);

      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          subscription.stop();
          console.log(
            `⏰ Relay list fetch timeout for ${pubkey.substring(0, 8)}...`,
          );
          resolve(null); // Return null on timeout rather than rejecting
        }, 5000);

        subscription.on("event", (event) => {
          events.push(event);
        });

        subscription.on("eose", () => {
          clearTimeout(timeout);
          subscription.stop();

          if (events.length > 0) {
            // Get the most recent relay list event
            events.sort((a, b) => b.created_at - a.created_at);
            const relayList = this.parseRelayList(events[0]);
            console.log(
              `✅ Found relay list for ${pubkey.substring(0, 8)}...:`,
              relayList,
            );
            resolve(relayList);
          } else {
            console.log(
              `❌ No relay list found for ${pubkey.substring(0, 8)}...`,
            );
            resolve(null);
          }
        });

        subscription.on("error", (error) => {
          clearTimeout(timeout);
          subscription.stop();
          console.error(
            `❌ Error fetching relay list for ${pubkey.substring(0, 8)}...:`,
            error,
          );
          resolve(null); // Return null on error rather than rejecting
        });
      });
    } catch (error) {
      console.error(
        `❌ Failed to fetch relay list for ${pubkey.substring(0, 8)}...:`,
        error,
      );
      return null;
    }
  }

  /**
   * Fetch and cache the logged-in user's relay list
   */
  async fetchUserRelayList() {
    console.log("📋 fetchUserRelayList called with:", {
      hasPubkey: !!this.pubkey,
      signingMethod: this.signingMethod,
      pubkeyPreview: this.pubkey?.substring(0, 8) + "...",
    });

    if (!this.pubkey) {
      console.warn("❌ Cannot fetch user relay list - no pubkey available");
      return null;
    }

    const targetPubkey = this.pubkey;
    const relayList = await this.fetchRelayList(targetPubkey);
    if (this.pubkey === targetPubkey) {
      this.userRelayList = relayList;
      this.userRelayListPubkey = targetPubkey;
    }
    console.log("📋 fetchUserRelayList result:", !!relayList);
    return relayList;
  }

  /**
   * Fetch relay lists for multiple pubkeys (follows)
   */
  async fetchFollowsRelayLists(pubkeys, progressCallback = null) {
    if (!Array.isArray(pubkeys) || pubkeys.length === 0) {
      return new Map();
    }

    console.log(`🔍 Fetching relay lists for ${pubkeys.length} follows...`);

    const relayLists = new Map();

    // BULK FIRST: one authors:[...] filter per 400-pubkey chunk returns the
    // same kind-10002 events a per-user REQ would, in a handful of round
    // trips instead of one per user. Identical events, identical parse —
    // only the request shape changes. Users missing from the bulk result
    // (relay gaps, chunk stragglers) fall back to the per-user path below,
    // so coverage matches the old behavior exactly.
    const BULK_CHUNK = 400;
    const bulkMissing = [];

    for (let i = 0; i < pubkeys.length; i += BULK_CHUNK) {
      const chunk = pubkeys.slice(i, i + BULK_CHUNK);
      const chunkNum = Math.floor(i / BULK_CHUNK) + 1;

      if (progressCallback) {
        progressCallback({
          stage: `Fetching relay lists (bulk ${chunkNum})...`,
          processed: i,
          total: pubkeys.length,
        });
      }

      try {
        const events = await Promise.race([
          this.ndk.fetchEvents(
            { kinds: [10002], authors: chunk, limit: chunk.length },
            {},
            this.relaySetFor(),
          ),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Bulk relay-list timeout")), 15000),
          ),
        ]);

        let bulkFound = 0;
        for (const event of events) {
          // Keep each author's newest event only — same rule the per-user
          // path applies.
          const existing = relayLists.get(event.pubkey);
          if (existing && existing.createdAt >= event.created_at) continue;
          const relayList = this.parseRelayList(event);
          if (relayList) {
            relayList.createdAt = event.created_at;
            relayLists.set(event.pubkey, relayList);
            this.followsRelayLists.set(event.pubkey, relayList); // Cache it
            bulkFound++;
          }
        }
        console.log(
          `📦 Bulk relay-list chunk ${chunkNum}: ${bulkFound}/${chunk.length} users`,
        );
      } catch (error) {
        console.warn(
          `⚠️ Bulk relay-list chunk ${chunkNum} failed: ${error.message}, falling back per-user`,
        );
      }

      for (const pk of chunk) {
        if (!relayLists.has(pk)) bulkMissing.push(pk);
      }
    }

    // PER-USER FALLBACK for everyone the bulk pass missed — the original
    // batches-of-20 path, unchanged. Normally a short list.
    const batchSize = 20; // Process in batches to avoid overwhelming relays

    for (let i = 0; i < bulkMissing.length; i += batchSize) {
      const batch = bulkMissing.slice(i, i + batchSize);

      if (progressCallback) {
        progressCallback({
          stage: `Fetching relay lists (${bulkMissing.length} need retry)...`,
          processed: i,
          total: bulkMissing.length,
        });
      }

      const batchPromises = batch.map(async (pubkey) => {
        const relayList = await this.fetchRelayList(pubkey);
        if (relayList) {
          relayLists.set(pubkey, relayList);
          this.followsRelayLists.set(pubkey, relayList); // Cache it
        }
        return { pubkey, relayList };
      });

      await Promise.all(batchPromises);

      // Small delay between batches to be nice to relays
      if (i + batchSize < bulkMissing.length) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    if (progressCallback) {
      progressCallback({
        stage: "Relay lists fetched",
        processed: pubkeys.length,
        total: pubkeys.length,
      });
    }

    console.log(
      `✅ Fetched relay lists for ${relayLists.size} out of ${pubkeys.length} follows`,
    );
    return relayLists;
  }

  /**
   * Enhanced activity scanning using per-user relay preferences
   * This method queries each user's preferred write relays for more accurate results
   */
  async getProfilesActivityOptimized(
    pubkeys,
    limit = 10,
    progressCallback = null,
  ) {
    if (!pubkeys || pubkeys.length === 0) {
      return new Map();
    }

    await this.initialize();

    const activityMap = new Map();

    // Initialize all pubkeys with empty arrays
    pubkeys.forEach((pubkey) => {
      activityMap.set(pubkey, []);
    });

    console.log(
      "🚀 Using optimized activity scanning with per-user relay preferences",
    );

    // Process users individually or in small relay-specific batches
    let processed = 0;
    for (const pubkey of pubkeys) {
      if (progressCallback) {
        progressCallback({
          stage: `Scanning activity... (${processed}/${pubkeys.length})`,
          processed: processed,
          total: pubkeys.length,
        });
      }

      const relaysToScan = this.getActivityScanRelays(pubkey);

      try {
        const events = await this.fetchUserActivity(
          pubkey,
          relaysToScan,
          limit,
        );
        if (events.length > 0) {
          activityMap.set(pubkey, events);
          console.log(
            `📊 Found ${events.length} events for ${pubkey.substring(0, 8)}... using ${relaysToScan.length} relays`,
          );
        }
      } catch (error) {
        console.warn(
          `⚠️ Failed to fetch activity for ${pubkey.substring(0, 8)}...:`,
          error.message,
        );
      }

      processed++;

      // Small delay to be nice to relays
      if (processed % 20 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    if (progressCallback) {
      progressCallback({
        stage: "Activity scanning complete",
        processed: pubkeys.length,
        total: pubkeys.length,
      });
    }

    const foundActivity = Array.from(activityMap.values()).filter(
      (events) => events.length > 0,
    ).length;
    console.log(
      `✅ Optimized activity scan complete: found activity for ${foundActivity}/${pubkeys.length} users`,
    );

    return activityMap;
  }

  /**
   * Smart relay-aware retry for users with no detected activity
   * This targets only users who have specific relay preferences to prevent false positives
   */
  async smartRelayRetry(pubkeys, progressCallback = null) {
    if (!pubkeys || pubkeys.length === 0) {
      return new Map();
    }

    console.log(
      `🎯 Starting smart relay retry for ${pubkeys.length} users with cached relay preferences`,
    );

    const retryResults = new Map();

    // Initialize all pubkeys with empty arrays
    pubkeys.forEach((pubkey) => {
      retryResults.set(pubkey, []);
    });

    // Group users by their specific relay preferences (only those who have relay lists)
    const usersWithRelayLists = pubkeys.filter((pubkey) =>
      this.followsRelayLists.has(pubkey),
    );
    const usersWithoutRelayLists = pubkeys.filter(
      (pubkey) => !this.followsRelayLists.has(pubkey),
    );

    console.log(
      `📊 Smart retry: ${usersWithRelayLists.length} users have relay lists, ${usersWithoutRelayLists.length} don't`,
    );

    if (usersWithRelayLists.length > 0) {
      // Process users with relay lists in small batches
      const batchSize = 10;
      let processed = 0;

      for (let i = 0; i < usersWithRelayLists.length; i += batchSize) {
        const batch = usersWithRelayLists.slice(i, i + batchSize);

        if (progressCallback) {
          progressCallback({
            stage: `Smart retry: ${processed}/${usersWithRelayLists.length} users with relay preferences...`,
            processed: processed,
            total: usersWithRelayLists.length,
          });
        }

        // Process batch in parallel — each user queries their own relays
        await Promise.all(
          batch.map(async (pubkey) => {
            const relayList = this.followsRelayLists.get(pubkey);
            const writeRelays = this.getWriteRelays(relayList);
            const targetRelays =
              writeRelays.length > 0
                ? writeRelays
                : this.getReadRelays(relayList);

            if (targetRelays.length > 0) {
              try {
                const events = await this.fetchUserActivitySingle(
                  pubkey,
                  targetRelays,
                  5,
                );
                if (events.length > 0) {
                  retryResults.set(pubkey, events);
                  console.log(
                    `🎯 SMART SUCCESS: ${pubkey.substring(0, 8)}... found on their ${targetRelays.length} preferred relays`,
                  );
                }
              } catch (error) {
                console.warn(
                  `⚠️ Smart retry failed for ${pubkey.substring(0, 8)}...:`,
                  error.message,
                );
              }
            }
          }),
        );

        processed += batch.length;

        // Small delay between batches to avoid overwhelming relays
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }

    const recoveredCount = Array.from(retryResults.values()).filter(
      (events) => events.length > 0,
    ).length;
    console.log(
      `✅ Smart relay retry complete: recovered ${recoveredCount}/${usersWithRelayLists.length} users with relay preferences`,
    );

    return retryResults;
  }

  /**
   * Fetch activity for a single user from their preferred relays (optimized for retry)
   */
  // Close every non-default relay socket in the shared pool, regardless of
  // any in-flight lookups, and reset the activity refcounts. This is the
  // hard guarantee behind scan teardown: whether a scan completes, fails,
  // or is stopped mid-flight, the only sockets it may leave behind are the
  // app's own default relays. In-flight subscriptions on swept relays wind
  // down via their own timeouts/errors, and their later cleanup calls
  // no-op safely against the cleared refcounts.
  closeNonPermanentRelays() {
    if (!this.ndk) return;
    const permanent = new Set(this.relays.map(relayKey));
    for (const [url, relay] of this.ndk.pool.relays) {
      if (permanent.has(relayKey(url))) continue;
      try {
        relay.disconnect();
      } catch (_) {}
      this.ndk.pool.relays.delete(url);
    }
    activityRelayUses.clear();
  }

  // Pool keys may be normalized differently from the URLs we pass in —
  // find the relay for a lowercase url without depending on exact casing.
  findPoolRelay(lowercaseUrl) {
    const target = relayKey(lowercaseUrl);
    for (const [url, relay] of this.ndk.pool.relays) {
      if (relayKey(url) === target) return relay;
    }
    return null;
  }

  async fetchUserActivitySingle(pubkey, relays, limit = 5) {
    try {
      // Use the main NDK instance with per-user relay URLs
      //
      // Per-user relays: NDK adds them to the shared pool permanently, and
      // a scout that checks dozens of users leaks dozens of sockets —
      // starving this tab and other clients in this browser (other tabs'
      // apps, the signer extension) of connections to the same relays.
      //
      // These lookups run CONCURRENTLY (smart relay retry fans out in
      // parallel), so cleanup is reference-counted per relay: the socket is
      // disconnected only when the last concurrent user of it finishes.
      // A mid-flight disconnect here is what once made every write relay
      // time out during a restore. The app's own default relays are
      // permanent and never touched.
      const permanent = new Set(this.relays.map(relayKey));
      const tracked = [
        ...new Set((relays || []).map(relayKey).filter(Boolean)),
      ].filter((key) => !permanent.has(key));

      for (const key of tracked) {
        activityRelayUses.set(key, (activityRelayUses.get(key) || 0) + 1);
      }

      const releaseTrackedRelays = () => {
        for (const key of tracked) {
          const uses = (activityRelayUses.get(key) || 0) - 1;
          if (uses > 0) {
            activityRelayUses.set(key, uses);
            continue;
          }
          activityRelayUses.delete(key);
          const relay = this.findPoolRelay(key);
          try {
            relay?.disconnect();
          } catch (_) {}
          if (relay) this.ndk.pool.relays.delete(relay.url);
        }
      };

      const subOpts = { closeOnEose: true };
      if (relays && relays.length > 0) {
        subOpts.relayUrls = relays;
      }

      const runOnce = (filter) =>
        new Promise((resolve) => {
          const events = [];
          const subscription = this.ndk.subscribe(filter, subOpts);
          const finish = () => {
            clearTimeout(timeout);
            try {
              subscription.stop();
            } catch (_) {}
            events.sort((a, b) => b.created_at - a.created_at);
            resolve(events.slice(0, limit));
          };
          const timeout = setTimeout(finish, 10000); // 10 second timeout
          subscription.on("event", (event) => {
            events.push(event);
          });
          subscription.on("eose", finish);
          subscription.on("error", finish);
        });

      try {
        // Any signed event proves the key is in use, so ask for every kind
        // — and, concurrently, with the explicit kind list, then merge. Some
        // relays (purplepag.es is one of ours) reject kind-less filters
        // outright, so evidence held only there is invisible to the first
        // query, and older events elsewhere would otherwise hide it. Running
        // both at once costs no extra latency over running one.
        const base = { authors: [pubkey], limit };
        const [anyKind, kinded] = await Promise.all([
          runOnce(base),
          runOnce({ ...base, kinds: LIVENESS_KINDS }),
        ]);
        return mergeNewest(anyKind, kinded, limit);
      } finally {
        releaseTrackedRelays();
      }
    } catch (error) {
      console.warn(
        `Single user fetch failed for ${pubkey.substring(0, 8)}...:`,
        error,
      );
      return [];
    }
  }

  /**
   * Fetch activity for a single user from their preferred relays
   */
  async fetchUserActivity(pubkey, relays, limit = 10) {
    const filter = {
      kinds: LIVENESS_KINDS,
      authors: [pubkey],
      limit: limit * 2, // Get a few extra to account for filtering
    };

    const events = [];

    // Try to use NDK with specific relays
    try {
      // Create temporary NDK instance with specific relays for this user
      const specificNdk = new NDK({
        explicitRelayUrls: relays,
      });

      await specificNdk.connect();

      // NDKPool has no close() in 2.x — pool.close() is a no-op, so the
      // sockets must be disconnected explicitly or they stay open (and
      // keep reconnecting) for the life of the tab.
      const closeSpecificNdk = () => {
        for (const relay of specificNdk.pool.relays.values()) {
          try {
            relay.disconnect();
          } catch (_) {}
        }
        specificNdk.pool.relays.clear();
      };

      const subscription = specificNdk.subscribe(filter);

      return new Promise((resolve) => {
        const timeout = setTimeout(() => {
          subscription.stop();
          closeSpecificNdk();
          resolve(events);
        }, 8000); // 8 second timeout per user

        subscription.on("event", (event) => {
          events.push(event);
        });

        subscription.on("eose", () => {
          clearTimeout(timeout);
          subscription.stop();
          closeSpecificNdk();

          // Sort by creation time and limit results
          events.sort((a, b) => b.created_at - a.created_at);
          resolve(events.slice(0, limit));
        });

        subscription.on("error", (error) => {
          clearTimeout(timeout);
          subscription.stop();
          closeSpecificNdk();
          console.warn(
            `Error in user-specific relay scan for ${pubkey.substring(0, 8)}...:`,
            error,
          );
          resolve(events);
        });
      });
    } catch (error) {
      console.warn(
        `Failed to create specific relay connection for ${pubkey.substring(0, 8)}...:`,
        error,
      );
      return [];
    }
  }

  /**
   * Get the best relays to scan for a user's activity
   * Returns write relays (where they publish) + read relays (comprehensive coverage) + fallback to default relays
   * Enhanced to reduce false positives through better outbox/inbox relay coverage
   */
  getActivityScanRelays(pubkey) {
    const relayList = this.followsRelayLists.get(pubkey);
    if (relayList) {
      const writeRelays = this.getWriteRelays(relayList);
      const readRelays = this.getReadRelays(relayList);

      // Combine write and read relays for comprehensive coverage
      const combinedRelays = [...new Set([...writeRelays, ...readRelays])];

      if (combinedRelays.length > 0) {
        console.log(
          `📡 Using ${writeRelays.length} write + ${readRelays.length} read relays (${combinedRelays.length} unique) for ${pubkey.substring(0, 8)}...`,
        );
        return combinedRelays;
      }
    }

    // Fallback to default relays if no specific relay list found
    return this.relays;
  }

  /**
   * Enhanced activity scanning with parallel relay queries to reduce false positives
   * Queries both user-specific relays and default relays simultaneously for comprehensive coverage
   */
  async getEnhancedUserActivity(pubkeys, progressCallback = null) {
    console.log(
      `🔍 ENHANCED SCAN: Starting comprehensive activity scan for ${pubkeys.length} users`,
    );

    await this.initialize();
    const results = new Map();

    // Initialize results map
    pubkeys.forEach((pubkey) => {
      results.set(pubkey, []);
    });

    const batchSize = 8; // Smaller batches for parallel processing
    const totalBatches = Math.ceil(pubkeys.length / batchSize);

    for (let i = 0; i < pubkeys.length; i += batchSize) {
      const batch = pubkeys.slice(i, i + batchSize);
      const batchNumber = Math.floor(i / batchSize) + 1;

      console.log(
        `🔍 Processing enhanced batch ${batchNumber}/${totalBatches} (${batch.length} users)`,
      );

      if (progressCallback) {
        progressCallback({
          stage: `Enhanced scanning batch ${batchNumber}/${totalBatches}...`,
          processed: i,
          total: pubkeys.length,
        });
      }

      // Create parallel queries for each user in the batch
      const batchPromises = batch.map((pubkey) =>
        this.queryUserActivityParallel(pubkey),
      );

      try {
        const batchResults = await Promise.allSettled(batchPromises);

        // Process results
        batchResults.forEach((result, index) => {
          const pubkey = batch[index];
          if (result.status === "fulfilled" && result.value) {
            results.set(pubkey, result.value);
            if (result.value.length > 0) {
              console.log(
                `✅ Enhanced scan found ${result.value.length} events for ${pubkey.substring(0, 8)}...`,
              );
            }
          } else {
            console.warn(
              `⚠️ Enhanced scan failed for ${pubkey.substring(0, 8)}...`,
            );
          }
        });
      } catch (error) {
        console.error(`Batch ${batchNumber} failed:`, error);
      }

      // Small delay between batches to prevent overwhelming relays
      await new Promise((resolve) => setTimeout(resolve, 150));
    }

    return results;
  }

  /**
   * Query user activity from both user-specific and default relays in parallel
   * This reduces false positives by ensuring comprehensive relay coverage
   */
  async queryUserActivityParallel(pubkey) {
    const userSpecificRelays = this.getActivityScanRelays(pubkey);
    const defaultRelays = this.relays;

    // Determine if user has specific relays different from defaults
    const hasUserSpecificRelays = userSpecificRelays.some(
      (relay) => !defaultRelays.includes(relay),
    );

    const filter = {
      kinds: LIVENESS_KINDS,
      authors: [pubkey],
      limit: 100,
    };

    const queries = [];

    // Query 1: User-specific relays (if different from defaults)
    if (hasUserSpecificRelays) {
      // Outbox model off: these relays were chosen deliberately, and leaving
      // it on lets NDK re-target the query away from them.
      const userRelayNDK = new (await import("@nostr-dev-kit/ndk")).default({
        explicitRelayUrls: userSpecificRelays,
        enableOutboxModel: false,
      });

      queries.push(
        Promise.race([
          userRelayNDK
            .connect()
            .then(() =>
              userRelayNDK.fetchEvents(
                filter,
                {},
                this.relaySetFor(userRelayNDK, userSpecificRelays),
              ),
            ),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("User relay timeout")), 8000),
          ),
        ]).catch((error) => {
          console.warn(
            `User-specific relay query failed for ${pubkey.substring(0, 8)}...:`,
            error.message,
          );
          return new Set(); // Return empty set on failure
        }),
      );
    }

    // Query 2: Default relays (always query for comprehensive coverage)
    queries.push(
      Promise.race([
        this.ndk.fetchEvents(filter, {}, this.relaySetFor()),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Default relay timeout")), 8000),
        ),
      ]).catch((error) => {
        console.warn(
          `Default relay query failed for ${pubkey.substring(0, 8)}...:`,
          error.message,
        );
        return new Set(); // Return empty set on failure
      }),
    );

    try {
      // Execute both queries in parallel
      const queryResults = await Promise.all(queries);

      // Combine results from all queries, removing duplicates by event ID
      const allEvents = new Map();

      queryResults.forEach((eventSet) => {
        if (eventSet && eventSet.size > 0) {
          for (const event of eventSet) {
            if (!allEvents.has(event.id)) {
              allEvents.set(event.id, {
                id: event.id,
                created_at: event.created_at,
                content: event.content,
                kind: event.kind,
              });
            }
          }
        }
      });

      const combinedEvents = Array.from(allEvents.values());

      if (combinedEvents.length > 0) {
        console.log(
          `🎯 Parallel query success: Found ${combinedEvents.length} unique events for ${pubkey.substring(0, 8)}... from ${queries.length} relay sets`,
        );
      }

      return combinedEvents;
    } catch (error) {
      console.error(
        `Parallel query failed for ${pubkey.substring(0, 8)}...:`,
        error,
      );
      return [];
    }
  }

  /**
   * Get the best relays to publish to for the logged-in user
   * Returns user's write relays + fallback to default relays
   */
  getPublishRelays() {
    const normalize = (url) => {
      if (!url || typeof url !== "string") return null;
      const trimmed = url.trim();
      if (!/^wss?:\/\//i.test(trimmed)) return null;
      return trimmed.replace(/\/+$/, "").toLowerCase();
    };

    const dedupe = (urls) => {
      const seen = new Set();
      const out = [];
      for (const u of urls) {
        const clean = normalize(u);
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          out.push(clean);
        }
      }
      return out;
    };

    // Publish to the user's declared write relays PLUS the app's reliable
    // defaults (deduped). Publishing to write-relays-only left poorly-connected
    // profiles — whose write relays may be flaky or auth-gated — with a note
    // that landed nowhere widely readable. Unioning the defaults gives every
    // event a reliable home while still honoring the user's outbox.
    const writeRelays =
      this.userRelayList &&
      (!this.userRelayListPubkey || this.userRelayListPubkey === this.pubkey)
        ? this.getWriteRelays(this.userRelayList)
        : [];
    const combined = dedupe([...writeRelays, ...this.relays]);

    console.log(
      `📡 Publishing to ${combined.length} relay(s): ${writeRelays.length} user write + ${this.relays.length} default (deduped)`,
    );
    return combined;
  }
}

// Create singleton instance
const nostrService = new NostrService();
export default nostrService;

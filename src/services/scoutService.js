/**
 * Scout Service - Analyze zombie follows for any Nostr user without signing in
 * This is a read-only service that doesn't require authentication
 */
import NDK, { NDKEvent, NDKRelaySet, NDKUser } from "@nostr-dev-kit/ndk";
import { SimplePool } from "nostr-tools";
import immunityService from "./immunityService.js";
import nostrService from "./nostrService.js";
import zombieService from "./zombieService.js";
import { unresolvedUsers, mergeIfNewer } from "./activityEvidence.js";

class ScoutService {
  constructor() {
    this.ndk = null;
    this.cancelled = false;
    // Expanded relay list for better follow list coverage. current.fyi,
    // mutinywallet, offchain.pub and mostr.pub all failed hard in the
    // relay-health sweep (ECONNREFUSED / ENOTFOUND / 301) — dead.
    this.defaultRelays = [
      "wss://relay.primal.net",
      "wss://purplepag.es",
      "wss://relay.snort.social",
      "wss://relay.ditto.pub",
      "wss://relay.nostr.net",
      "wss://soloco.nl",
    ];
  }

  async initialize(force = false) {
    if (!this.ndk || force) {
      console.log("🔍 Initializing Scout Service...");

      // Clean up existing connections if they exist
      if (this.ndk) {
        try {
          for (const relay of this.ndk.pool.relays.values()) {
            if (relay.connectivity.status === 1) {
              relay.disconnect();
            }
          }
          this.ndk.pool.relays.clear();
        } catch (error) {
          console.warn("⚠️ Error cleaning up existing NDK:", error);
        }
      }

      this.ndk = new NDK({
        explicitRelayUrls: this.defaultRelays,
      });

      try {
        // Add timeout for connection
        await Promise.race([
          this.ndk.connect(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Connection timeout")), 10000),
          ),
        ]);
        console.log(
          "✅ Scout Service connected to",
          this.defaultRelays.length,
          "default relays",
        );
      } catch (error) {
        console.warn("⚠️ Some relays failed to connect:", error);
        // Continue anyway - NDK will work with whatever relays did connect
      }
    }
  }

  async scoutUser(targetPubkey, progressCallback = null) {
    try {
      // Reset cancellation flag and force fresh start
      this.cancelled = false;
      console.log(
        "🔍 Starting scout user for pubkey:",
        targetPubkey.substring(0, 8),
      );
      console.log("🔄 Target pubkey FULL:", targetPubkey);

      // Force fresh initialization to prevent caching issues
      await this.initialize(true);

      if (progressCallback) {
        progressCallback({
          stage: "Fetching user relay list...",
          processed: 0,
          total: 1,
        });
      }

      // Get user's announced relays (NIP-65)
      console.log(
        "📡 Fetching user relays for:",
        targetPubkey.substring(0, 8),
        "...",
      );
      const userRelays = await this.fetchUserRelays(targetPubkey);
      console.log(
        "📡 Found",
        userRelays.length,
        "relays for user:",
        userRelays.slice(0, 3),
      );

      if (progressCallback) {
        progressCallback({
          stage: "Fetching follow list...",
          processed: 0,
          total: 1,
        });
      }

      // Get the user's follow list using their preferred relays for better coverage
      console.log(
        "👥 Fetching follow list for user:",
        targetPubkey.substring(0, 8),
      );
      const followList = await this.fetchFollowList(targetPubkey, userRelays);
      console.log(
        "👥 *** CRITICAL *** Found",
        followList.length,
        "follows for user:",
        targetPubkey.substring(0, 8),
      );

      if (!followList || followList.length === 0) {
        return {
          success: false,
          message: "No follows found or private profile",
        };
      }

      if (progressCallback) {
        progressCallback({
          stage: "Analyzing follows for zombie activity...",
          processed: 0,
          total: followList.length,
        });
      }

      // Analyze follows for zombie activity using authentic method
      const analysisResults = await this.analyzeFollows(
        followList,
        progressCallback,
      );

      // Calculate zombie score and breakdown - authentic format
      const totalFollows = followList.length;
      const totalZombies =
        analysisResults.burned.length +
        analysisResults.fresh.length +
        analysisResults.rotting.length +
        analysisResults.ancient.length;
      const zombieScore =
        totalFollows > 0 ? Math.round((totalZombies / totalFollows) * 100) : 0;

      // Format breakdown to match expected structure
      const breakdown = {
        burned: analysisResults.burned.length,
        fresh: analysisResults.fresh.length,
        rotting: analysisResults.rotting.length,
        ancient: analysisResults.ancient.length,
      };

      console.log(
        `🎯 Scout Results: ${totalFollows} follows, ${totalZombies} zombies (${zombieScore}% zombie score)`,
      );
      console.log(
        `📊 Breakdown: ${analysisResults.active.length} active, ${breakdown.fresh} fresh, ${breakdown.rotting} rotting, ${breakdown.ancient} ancient, ${breakdown.burned} burned`,
      );

      return {
        success: true,
        totalFollows,
        totalZombies,
        zombieScore,
        breakdown,
        analysisResults,
      };
    } catch (error) {
      console.error("❌ Scout analysis failed:", error);
      return {
        success: false,
        message: error.message,
      };
    }
  }

  scoutRelaySet(urls = null) {
    const list = Array.from(
      new Set(urls || Array.from(this.ndk?.pool?.relays?.keys() || [])),
    ).filter(Boolean);
    if (list.length === 0) return undefined;
    try {
      return NDKRelaySet.fromRelayUrls(list, this.ndk);
    } catch (error) {
      console.warn(`⚠️ Could not build scout relay set: ${error.message}`);
      return undefined;
    }
  }

  async fetchUserRelays(pubkey) {
    try {
      console.log(`🔍 Fetching relay list for ${pubkey.substring(0, 8)}...`);

      // Fetch NIP-65 relay list events (kind: 10002) across all scout relays
      const relaySet = this.scoutRelaySet();
      const filter = {
        kinds: [10002],
        authors: [pubkey],
        limit: 1,
      };
      const relayListEvents = relaySet
        ? await this.ndk.fetchEvents(filter, {}, relaySet)
        : await this.ndk.fetchEvents(filter);

      const userRelays = [];

      if (relayListEvents.size > 0) {
        const latestEvent = Array.from(relayListEvents).sort(
          (a, b) => (b.created_at || 0) - (a.created_at || 0),
        )[0];

        // Parse relay tags
        for (const tag of latestEvent.tags) {
          if (tag[0] === "r" && tag[1]) {
            userRelays.push(tag[1]);
          }
        }

        console.log(`✅ Found ${userRelays.length} user relays`);
      } else {
        console.log("⚠️ No relay list found, using default relays");
      }

      // Always include some default relays for better coverage
      return [...new Set([...userRelays, ...this.defaultRelays])];
    } catch (error) {
      console.warn("⚠️ Failed to fetch user relays, using defaults:", error);
      return this.defaultRelays;
    }
  }

  async fetchFollowList(pubkey, relays = null) {
    const HEX_RE = /^[0-9a-f]{64}$/;
    const PER_RELAY_TIMEOUT_MS = 7000;

    try {
      console.log(`🔍 Fetching follow list for ${pubkey.substring(0, 8)}...`);

      if (this.cancelled) {
        console.log("🛑 Follow list fetch cancelled");
        return [];
      }

      // Combine user relays (already merged with defaults by fetchUserRelays)
      // with a small set of reliable archival relays for extra coverage.
      const archivalRelays = [
        "wss://relay.nostr.net",
        "wss://relay.noswhere.com",
        "wss://atlas.nostr.land",
      ];

      const baseRelays = relays && relays.length > 0 ? relays : this.defaultRelays;
      const queryRelays = [...new Set([...baseRelays, ...archivalRelays])];

      console.log(`📡 Querying ${queryRelays.length} relays in parallel...`);

      // SimplePool queries each relay independently, so a slow or large event
      // on one relay doesn't block results from faster relays. This avoids the
      // NDK EOSE race condition that dropped large follow lists (~1,000+ follows).
      const pool = new SimplePool();
      const eventsById = new Map();

      try {
        await Promise.all(
          queryRelays.map(async (relay) => {
            if (this.cancelled) return;
            try {
              const events = await Promise.race([
                pool.querySync([relay], {
                  kinds: [3],
                  authors: [pubkey],
                  limit: 5,
                }),
                new Promise((_, reject) =>
                  setTimeout(
                    () => reject(new Error(`Timeout: ${relay}`)),
                    PER_RELAY_TIMEOUT_MS,
                  ),
                ),
              ]);
              for (const event of events) {
                if (!eventsById.has(event.id)) {
                  eventsById.set(event.id, event);
                }
              }
            } catch (err) {
              console.warn(`⚠️ ${relay}: ${err.message}`);
            }
          }),
        );
      } finally {
        try {
          pool.close(queryRelays);
        } catch {
          // best-effort cleanup
        }
      }

      if (this.cancelled) return [];

      if (eventsById.size === 0) {
        console.log("❌ No follow list found on any relay");
        return [];
      }

      // Use the most recent kind:3 event. Only count valid hex pubkeys so a
      // malformed historical version doesn't appear larger than the real one.
      const mostRecent = Array.from(eventsById.values()).sort(
        (a, b) => b.created_at - a.created_at,
      )[0];

      console.log(
        `📡 Using follow list from ${new Date(mostRecent.created_at * 1000).toISOString()} (${eventsById.size} version(s) found)`,
      );

      const follows = mostRecent.tags
        .filter((tag) => tag[0] === "p" && HEX_RE.test(tag[1]))
        .map((tag) => tag[1]);

      console.log(`✅ Found ${follows.length} follows`);
      return follows;
    } catch (error) {
      console.error("❌ Failed to fetch follow list:", error);
      return [];
    }
  }

  async fetchUserProfiles(pubkeys) {
    try {
      console.log(`👤 Fetching profiles for ${pubkeys.length} users...`);

      // Fetch kind 0 (user profile) events with timeout
      const profileEvents = await Promise.race([
        this.ndk.fetchEvents({
          kinds: [0],
          authors: pubkeys,
          limit: pubkeys.length,
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Profile fetch timeout")), 10000),
        ),
      ]);

      const profiles = new Map();

      for (const event of profileEvents) {
        try {
          const profile = JSON.parse(event.content);
          profiles.set(event.pubkey, {
            name: profile.name || profile.display_name || null,
            display_name: profile.display_name || profile.name || null,
            about: profile.about || null,
            picture: profile.picture || null,
          });
        } catch (error) {
          // Skip invalid profile JSON
          profiles.set(event.pubkey, {
            name: null,
            display_name: null,
            about: null,
            picture: null,
          });
        }
      }

      console.log(`✅ Found ${profiles.size} profiles`);
      return profiles;
    } catch (error) {
      console.warn("⚠️ Failed to fetch user profiles:", error);
      return new Map();
    }
  }

  async analyzeFollows(followList, progressCallback = null) {
    console.log(
      `🔍 Starting authentic activity scan for ${followList.length} profiles using authenticated mode logic...`,
    );

    // Check for cancellation
    if (this.cancelled) {
      console.log("🛑 Scout scan cancelled");
      return { active: [], fresh: [], rotting: [], ancient: [], burned: [] };
    }

    // Step 1: Use the ENHANCED authenticated mode scanning with all retry logic
    console.log(
      "🚀 Using enhanced scanning with SMART RETRY + AGGRESSIVE FALLBACK",
    );

    // 1a. Standard activity scanning using scout's cancellation-aware method
    const activityMap = await this.getProfilesActivityScout(
      followList,
      10,
      progressCallback,
    );

    // Check for cancellation before proceeding
    if (this.cancelled) {
      console.log("🛑 Scout scan cancelled during activity analysis");
      return { active: [], fresh: [], rotting: [], ancient: [], burned: [] };
    }

    // 1b. SMART RETRY: Use relay-aware targeting for everyone Pass 1 did not
    // PROVE alive (0 events OR only stale events >= 120d old), so active users
    // with a stale event on default relays still get checked on their NIP-65
    // write relays and deep fallback relays.
    const usersWithNoActivity = unresolvedUsers(followList, activityMap);

    if (usersWithNoActivity.length > 0) {
      console.log(
        `🎯 SMART RETRY: ${usersWithNoActivity.length} users need relay-aware verification to prevent false positives`,
      );

      if (progressCallback) {
        progressCallback({
          stage: `High-accuracy verification for ${usersWithNoActivity.length} users...`,
          processed: followList.length - usersWithNoActivity.length,
          total: followList.length,
        });
      }

      // Scout never loaded NIP-65 relay lists, so smartRelayRetry had no
      // per-user relays to target and fell straight through to the
      // aggressive fallback. One bulk fetch (only for the users still
      // unresolved) gives it real targets.
      await nostrService.initialize();
      await nostrService.fetchFollowsRelayLists(usersWithNoActivity);

      if (this.cancelled) {
        console.log("🛑 Scout scan cancelled before relay retry");
        return { active: [], fresh: [], rotting: [], ancient: [], burned: [] };
      }

      const retryResults = await nostrService.smartRelayRetry(
        usersWithNoActivity,
        progressCallback,
      );

      // Merge retry results back into main activity data without replacing newer evidence
      let recoveredUsers = 0;
      for (const [pubkey, events] of retryResults.entries()) {
        if (mergeIfNewer(activityMap, pubkey, events)) {
          console.log(
            `✅ RELAY RETRY SUCCESS: Found ${events.length} events for ${pubkey.substring(0, 8)}... using their preferred relays`,
          );
          recoveredUsers++;
        }
      }

      console.log(
        `🎉 SMART RETRY COMPLETE: Recovered ${recoveredUsers}/${usersWithNoActivity.length} users from false positive classification`,
      );

      // 1c. Fall back to aggressive retry for everyone smart retry did not
      // PROVE alive (nothing found, or only stale events) — see
      // activityEvidence.js.
      const stillNoActivity = unresolvedUsers(usersWithNoActivity, activityMap);

      if (stillNoActivity.length > 0) {
        console.log(
          `🔍 FALLBACK RETRY: ${stillNoActivity.length} users without relay lists need aggressive retry`,
        );

        const aggressiveResults = await nostrService.aggressiveActivityRetry(
          stillNoActivity,
          progressCallback,
        );

        let fallbackRecovered = 0;
        for (const [pubkey, events] of aggressiveResults.entries()) {
          if (mergeIfNewer(activityMap, pubkey, events)) fallbackRecovered++;
        }

        console.log(
          `🔥 FALLBACK COMPLETE: Recovered ${fallbackRecovered}/${stillNoActivity.length} additional users`,
        );
      }
    }

    // Step 2: Use the ACTUAL authenticated mode's zombie classification method
    console.log("🔍 Using authentic zombieService.classifyZombies method");

    if (progressCallback) {
      progressCallback({
        stage: "Analyzing user activity and deleted accounts...",
        processed: followList.length,
        total: followList.length,
      });
    }

    // Use null callback to prevent conflicting progress reports from zombieService
    const rawZombieResults = zombieService.classifyZombies(
      activityMap,
      null,
      null,
    );

    // Step 2.5: Use the ACTUAL authenticated mode's immunity filtering
    console.log(
      "🔍 Using authentic immunityService.filterImmuneZombies method",
    );
    await immunityService.init();
    const zombieResults = immunityService.filterImmuneZombies(rawZombieResults);
    const rawCount =
      rawZombieResults.fresh.length +
      rawZombieResults.rotting.length +
      rawZombieResults.ancient.length;
    const filteredCount =
      zombieResults.fresh.length +
      zombieResults.rotting.length +
      zombieResults.ancient.length;
    console.log(
      `🛡️ Authentic immunity filtering: ${rawCount} raw zombies → ${filteredCount} after filtering`,
    );

    // Step 3: Fetch profiles for display samples
    await this.addProfileSamples(zombieResults);

    return zombieResults;
  }

  // Scout Mode's own activity scanning to prevent background retries
  async getProfilesActivityScout(pubkeys, limit = 10, progressCallback = null) {
    if (!pubkeys || pubkeys.length === 0) {
      return new Map();
    }

    await this.initialize();

    const activityMap = new Map();
    pubkeys.forEach((pubkey) => {
      activityMap.set(pubkey, []);
    });

    console.log(
      `🔍 Starting enhanced activity scan for ${pubkeys.length} profiles...`,
    );

    // PASS 0: liveness-positive prefilter (shared with the hunt). Users the
    // last-seen cache or Primal already prove alive get a synthetic entry and
    // skip relay queries entirely. Silence from either source proves nothing,
    // so everyone else goes through the normal relay pass below.
    await nostrService.applyLivenessPrefilter(pubkeys, activityMap);

    // PASS 1: Standard scanning with default relays, over concurrent lanes.
    // Same filter, batch size and timeout as before — the batches are just
    // overlapped. Scout talks to only a few public relays, so it uses fewer
    // lanes than the hunt to stay clear of per-connection rate limits.
    const SCOUT_LANES = 3;
    const batchSize = 25;
    const totalBatches = Math.ceil(pubkeys.length / batchSize);
    let cursor = 0;
    let completedBatches = 0;

    const runBatch = async (i) => {
      const batchNum = Math.floor(i / batchSize) + 1;
      // Prefilter-proven users keep their synthetic entry and are not queried
      const batch = pubkeys
        .slice(i, i + batchSize)
        .filter((pk) => !activityMap.get(pk)?.length);
      if (batch.length === 0) return;

      try {
        const filter = {
          // No `kinds`: any signed event proves the key is in use (bio or
          // list edits, articles, reactions...) — same rule as the hunt.
          authors: batch,
          limit: Math.max(limit, 20) * batch.length,
          since: Math.floor(Date.now() / 1000) - 120 * 24 * 60 * 60, // 120 days
        };

        const relaySet = this.scoutRelaySet();
        const events = await Promise.race([
          relaySet
            ? this.ndk.fetchEvents(filter, {}, relaySet)
            : this.ndk.fetchEvents(filter),
          new Promise((_, reject) =>
            setTimeout(
              () => reject(new Error("Activity fetch timeout")),
              15000,
            ),
          ),
        ]);

        // Process events and group by author
        for (const event of events) {
          if (activityMap.has(event.author.pubkey)) {
            const existingEvents = activityMap.get(event.author.pubkey);

            if (existingEvents.length < limit) {
              const isDuplicate = existingEvents.some((e) => e.id === event.id);
              if (!isDuplicate) {
                existingEvents.push({
                  id: event.id,
                  kind: event.kind,
                  created_at: event.created_at,
                  pubkey: event.author.pubkey,
                });

                existingEvents.sort((a, b) => b.created_at - a.created_at);

                if (existingEvents.length > limit) {
                  activityMap.set(
                    event.author.pubkey,
                    existingEvents.slice(0, limit),
                  );
                }
              }
            }
          }
        }
      } catch (error) {
        console.warn(`⚠️ Error in batch ${batchNum}:`, error.message);
      }
    };

    // Lane worker: claim the next unprocessed batch until none remain. The
    // cursor read/increment is atomic across awaits (single-threaded JS).
    const laneWorker = async () => {
      while (cursor < pubkeys.length) {
        if (this.cancelled) {
          console.log("🛑 Scout scan cancelled during batch processing");
          return;
        }
        const i = cursor;
        cursor += batchSize;
        await runBatch(i);
        completedBatches++;
        if (progressCallback) {
          progressCallback({
            stage: `Scanning batch ${completedBatches}/${totalBatches}...`,
            processed: Math.min(completedBatches * batchSize, pubkeys.length),
            total: pubkeys.length,
          });
        }
      }
    };

    await Promise.all(Array.from({ length: SCOUT_LANES }, laneWorker));

    // Remember real relay evidence for future scans (hunt and scout share
    // the cache). Skipped when cancelled: the map is incomplete, and the
    // cache only ever holds positive evidence anyway.
    if (!this.cancelled) nostrService.recordLastSeen(pubkeys, activityMap);

    console.log(
      `✅ Scout Mode activity scan complete. Found activity for ${Array.from(activityMap.values()).filter((events) => events.length > 0).length}/${pubkeys.length} users`,
    );
    return activityMap;
  }

  // Simplified smart relay retry focusing on reliable relays only
  async smartRelayRetry(pubkeys, limit = 10, progressCallback = null) {
    const retryMap = new Map();

    // Only use well-known, reliable relays for retry to avoid connection failures
    const reliableRelays = [
      "wss://relay.primal.net",
      "wss://relay.ditto.pub",
      "wss://relay.nostr.net",
      "wss://soloco.nl",
    ];

    console.log(
      `🔄 Simplified retry: Using ${reliableRelays.length} reliable relays for ${pubkeys.length} users`,
    );

    // Initialize results
    for (const pubkey of pubkeys) {
      retryMap.set(pubkey, []);
    }

    let retryNdk = null;

    try {
      // Create single NDK instance with reliable relays
      retryNdk = new NDK({
        explicitRelayUrls: reliableRelays,
      });

      // Connect with timeout
      await Promise.race([
        retryNdk.connect(),
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("Reliable relay connection timeout")),
            8000,
          ),
        ),
      ]);

      console.log(`✅ Connected to reliable relays for retry`);

      // Process users in small batches
      const batchSize = 10; // Larger batches since we're using reliable relays
      for (let i = 0; i < pubkeys.length; i += batchSize) {
        const userBatch = pubkeys.slice(i, i + batchSize);

        if (progressCallback) {
          progressCallback({
            stage: `Reliable retry batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(pubkeys.length / batchSize)}`,
            processed: Math.min(i + userBatch.length, pubkeys.length),
            total: pubkeys.length,
          });
        }

        try {
          const filter = {
            authors: userBatch,
            limit: limit * userBatch.length,
            since: Math.floor(Date.now() / 1000) - 120 * 24 * 60 * 60,
          };

          const events = await Promise.race([
            retryNdk.fetchEvents(filter),
            new Promise((_, reject) =>
              setTimeout(
                () => reject(new Error("Reliable relay query timeout")),
                10000,
              ),
            ),
          ]);

          // Process events for each user
          for (const event of events) {
            const pubkey = event.author.pubkey;
            if (retryMap.has(pubkey)) {
              const existingEvents = retryMap.get(pubkey);
              if (existingEvents.length < limit) {
                const isDuplicate = existingEvents.some(
                  (e) => e.id === event.id,
                );
                if (!isDuplicate) {
                  existingEvents.push({
                    id: event.id,
                    kind: event.kind,
                    created_at: event.created_at,
                    pubkey: event.author.pubkey,
                  });
                  existingEvents.sort((a, b) => b.created_at - a.created_at);
                  retryMap.set(pubkey, existingEvents.slice(0, limit));
                }
              }
            }
          }
        } catch (error) {
          console.warn(
            `⚠️ Reliable retry batch ${Math.floor(i / batchSize) + 1} failed: ${error.message}`,
          );
        }

        // Small delay between batches
        if (i + batchSize < pubkeys.length) {
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
    } catch (error) {
      console.warn(
        `⚠️ Reliable relay retry completely failed: ${error.message}`,
      );
    } finally {
      // Close the sockets this retry opened — a leaked NDK pool keeps
      // reconnecting for the life of the tab.
      try {
        for (const relay of retryNdk?.pool?.relays?.values() || []) {
          relay.disconnect();
        }
        retryNdk?.pool?.relays?.clear();
      } catch (_) {}
    }

    // Count successful recoveries
    const recoveredCount = Array.from(retryMap.values()).filter(
      (events) => events.length > 0,
    ).length;
    console.log(
      `✅ Reliable retry recovered ${recoveredCount}/${pubkeys.length} users using stable relays`,
    );

    return retryMap;
  }

  // EXACT copy of authenticated mode's zombie classification
  classifyZombiesAuthentic(activityData, progressCallback = null) {
    const now = Date.now() / 1000; // Current time in seconds
    const zombies = {
      burned: [], // Deleted accounts - highest priority for purging
      fresh: [],
      rotting: [],
      ancient: [],
      active: [],
    };

    // Use same thresholds as authenticated mode
    const conservativeActiveThreshold = 120; // 4 months - ULTRA CONSERVATIVE
    const freshThreshold = 180; // 6 months
    const rottingThreshold = 365; // 1 year

    console.log(
      `🔍 Classifying zombies using authenticated thresholds: active=${conservativeActiveThreshold}d, fresh=${freshThreshold}d, rotting=${rottingThreshold}d`,
    );

    let processedCount = 0;
    const totalUsers = activityData.size;

    for (const [pubkey, events] of activityData.entries()) {
      processedCount++;

      // Check for no activity first
      if (events.length === 0) {
        console.log(
          `💀 User ${pubkey.substring(0, 8)}... is ANCIENT zombie: no activity found`,
        );
        zombies.ancient.push({
          pubkey,
          lastActivity: null,
          daysSinceActivity: null,
        });
        continue;
      }

      // Get the most recent activity
      const latestEvent = events[0];
      const daysSinceLastActivity =
        (now - latestEvent.created_at) / (24 * 60 * 60);

      const zombieInfo = {
        pubkey,
        lastActivity: latestEvent.created_at,
        daysSinceActivity: daysSinceLastActivity,
      };

      // ULTRA CONSERVATIVE - same as authenticated mode
      if (daysSinceLastActivity < conservativeActiveThreshold) {
        console.log(
          `✅ User ${pubkey.substring(0, 8)}... is ACTIVE: last activity ${daysSinceLastActivity.toFixed(1)} days ago (< ${conservativeActiveThreshold} days)`,
        );
        zombies.active.push(zombieInfo);
      } else if (daysSinceLastActivity >= rottingThreshold) {
        console.log(
          `💀 User ${pubkey.substring(0, 8)}... is ANCIENT zombie: ${daysSinceLastActivity.toFixed(1)} days since activity`,
        );
        zombies.ancient.push(zombieInfo);
      } else if (daysSinceLastActivity >= freshThreshold) {
        console.log(
          `🧟‍♂️ User ${pubkey.substring(0, 8)}... is ROTTING zombie: ${daysSinceLastActivity.toFixed(1)} days since activity`,
        );
        zombies.rotting.push(zombieInfo);
      } else {
        console.log(
          `🧟‍♀️ User ${pubkey.substring(0, 8)}... is FRESH zombie: ${daysSinceLastActivity.toFixed(1)} days since activity`,
        );
        zombies.fresh.push(zombieInfo);
      }

      // Report progress occasionally
      if (
        progressCallback &&
        (processedCount % 10 === 0 || processedCount === totalUsers)
      ) {
        const currentZombieCount =
          zombies.burned.length +
          zombies.fresh.length +
          zombies.rotting.length +
          zombies.ancient.length;
        progressCallback({
          stage: "Classifying zombie activity...",
          processed: processedCount,
          total: totalUsers,
          zombiesFound: currentZombieCount,
        });
      }
    }

    const totalZombies =
      zombies.burned.length +
      zombies.fresh.length +
      zombies.rotting.length +
      zombies.ancient.length;
    console.log(
      `✅ Classification complete: ${zombies.active.length} active, ${totalZombies} zombies (${zombies.fresh.length} fresh, ${zombies.rotting.length} rotting, ${zombies.ancient.length} ancient, ${zombies.burned.length} burned)`,
    );

    return zombies;
  }

  async addProfileSamples(zombieResults) {
    // Fetch profiles for samples from each category for display
    const sampleSize = 15;
    const sampleUsers = [
      ...zombieResults.active.slice(0, sampleSize),
      ...zombieResults.fresh.slice(0, sampleSize),
      ...zombieResults.rotting.slice(0, sampleSize),
      ...zombieResults.ancient.slice(0, sampleSize),
      ...zombieResults.burned.slice(0, sampleSize),
    ];

    if (sampleUsers.length > 0) {
      const samplePubkeys = sampleUsers.map((user) => user.pubkey);
      const profiles = await this.fetchUserProfiles(samplePubkeys);

      // Add profile information to each category
      for (const category of Object.keys(zombieResults)) {
        for (const user of zombieResults[category]) {
          const profile = profiles.get(user.pubkey);
          if (profile) {
            user.name = profile.name;
            user.display_name = profile.display_name;
            user.about = profile.about;
            user.picture = profile.picture;
          }
        }
      }
    }
  }

  // Keep old method for fallback but it's no longer used
  async analyzeBatch(pubkeys) {
    try {
      // Use the SAME comprehensive event search as authenticated mode
      const oneYearAgo = Math.floor(Date.now() / 1000) - 365 * 24 * 60 * 60;

      console.log(
        `🔍 Analyzing batch of ${pubkeys.length} users with comprehensive event search...`,
      );

      // Fetch ALL activity types that authenticated mode searches for
      const recentEvents = await this.ndk.fetchEvents({
        kinds: [
          0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 40, 41, 42, 43, 44, 1063,
          1311, 1984, 1985, 9734, 9735, 10000, 10001, 10002, 30000, 30001,
          30008, 30009, 30017, 30018, 30023, 30024, 31890, 31922, 31923, 31924,
          31925, 31989, 31990, 34550,
        ],
        authors: pubkeys,
        since: oneYearAgo, // Look back full year like authenticated mode
        limit: pubkeys.length * 20, // More events per user
      });

      // Deletion events are already included in the comprehensive search above (kind 5)
      const deletionEvents = Array.from(recentEvents).filter(
        (event) => event.kind === 5,
      );

      // Analyze activity for each user
      const results = {
        active: [],
        fresh: [],
        rotting: [],
        ancient: [],
        burned: [],
      };

      const userActivity = new Map();
      const deletedUsers = new Set();

      // Process deletion events
      for (const event of deletionEvents) {
        deletedUsers.add(event.pubkey);
      }

      // Process all activity (not just "recent" - we're looking at full year)
      console.log(
        `📊 Processing ${recentEvents.size} events across all kinds...`,
      );

      for (const event of recentEvents) {
        // Skip deletion events for activity tracking (but count them separately)
        if (event.kind === 5) continue;

        const existing = userActivity.get(event.pubkey);
        if (!existing || event.created_at > existing) {
          userActivity.set(event.pubkey, event.created_at);
        }
      }

      console.log(
        `👤 Found activity for ${userActivity.size} out of ${pubkeys.length} users`,
      );

      const now = Math.floor(Date.now() / 1000);

      // Use the same conservative thresholds as authenticated mode
      const conservativeActiveThreshold = 120; // 4 months - ULTRA CONSERVATIVE like main app
      const freshThreshold = 180; // 6 months
      const rottingThreshold = 365; // 1 year

      console.log(
        `🔍 Scout Mode using conservative thresholds: active=${conservativeActiveThreshold}d, fresh=${freshThreshold}d, rotting=${rottingThreshold}d`,
      );

      // Categorize each user using same logic as authenticated mode
      for (const pubkey of pubkeys) {
        const lastActivity = userActivity.get(pubkey);
        const userInfo = {
          pubkey,
          lastActivity: lastActivity || null,
          daysSinceActivity: lastActivity
            ? (now - lastActivity) / (24 * 60 * 60)
            : null,
        };

        // Check if account is deleted first (highest priority)
        if (deletedUsers.has(pubkey)) {
          console.log(
            `🔥 User ${pubkey.substring(0, 8)}... is BURNED zombie: account marked as deleted`,
          );
          results.burned.push(userInfo);
        } else if (!lastActivity) {
          // No activity found in last 90 days, consider ancient
          console.log(
            `💀 User ${pubkey.substring(0, 8)}... is ANCIENT zombie: no activity found`,
          );
          results.ancient.push(userInfo);
        } else {
          const daysSinceActivity = (now - lastActivity) / (24 * 60 * 60);

          // ULTRA CONSERVATIVE - same as authenticated mode
          if (daysSinceActivity < conservativeActiveThreshold) {
            console.log(
              `✅ User ${pubkey.substring(0, 8)}... is ACTIVE: last activity ${daysSinceActivity.toFixed(1)} days ago (< ${conservativeActiveThreshold} days)`,
            );
            results.active.push(userInfo);
          } else if (daysSinceActivity >= rottingThreshold) {
            console.log(
              `💀 User ${pubkey.substring(0, 8)}... is ANCIENT zombie: ${daysSinceActivity.toFixed(1)} days since activity`,
            );
            results.ancient.push(userInfo);
          } else if (daysSinceActivity >= freshThreshold) {
            console.log(
              `🧟‍♂️ User ${pubkey.substring(0, 8)}... is ROTTING zombie: ${daysSinceActivity.toFixed(1)} days since activity`,
            );
            results.rotting.push(userInfo);
          } else {
            console.log(
              `🧟‍♀️ User ${pubkey.substring(0, 8)}... is FRESH zombie: ${daysSinceActivity.toFixed(1)} days since activity`,
            );
            results.fresh.push(userInfo);
          }
        }
      }

      return results;
    } catch (error) {
      console.error("❌ Batch analysis failed:", error);
      // Return all users as unknown/ancient on error
      return {
        active: [],
        fresh: [],
        rotting: [],
        ancient: pubkeys.map((pubkey) => ({ pubkey })),
        burned: [],
      };
    }
  }

  categorizeZombies(analysisResults) {
    return {
      burned: analysisResults.burned.length,
      fresh: analysisResults.fresh.length,
      rotting: analysisResults.rotting.length,
      ancient: analysisResults.ancient.length,
    };
  }

  cancelScan() {
    this.cancelled = true;
    console.log("🛑 Scout scan cancellation requested");
  }

  async forceShutdown() {
    // Set cancellation flag and keep it set
    this.cancelled = true;

    // Aggressively close all WebSocket connections
    if (this.ndk) {
      try {
        console.log("🛑 Force closing all relay connections...");
        for (const relay of this.ndk.pool.relays.values()) {
          try {
            if (relay.connectivity.status === 1) {
              relay.disconnect();
            }
            // Also try to close the WebSocket directly if accessible
            if (relay.ws && relay.ws.readyState === WebSocket.OPEN) {
              relay.ws.close();
            }
          } catch (relayError) {
            console.warn("⚠️ Error closing individual relay:", relayError);
          }
        }
        this.ndk.pool.relays.clear();
      } catch (error) {
        console.warn("⚠️ Error during force shutdown:", error);
      }
      this.ndk = null;
    }

    console.log("🛑 Scout Service force shutdown complete");
  }

  async reset() {
    this.cancelled = false;

    // Properly close all WebSocket connections
    if (this.ndk) {
      try {
        for (const relay of this.ndk.pool.relays.values()) {
          if (relay.connectivity.status === 1) {
            relay.disconnect();
          }
        }
        this.ndk.pool.relays.clear();
      } catch (error) {
        console.warn("⚠️ Error closing connections:", error);
      }
      this.ndk = null;
    }

    console.log("🔄 Scout Service reset complete");
  }

  async fetchUserProfile(pubkey) {
    try {
      await this.initialize();

      console.log(
        "👤 Fetching user profile for:",
        pubkey.substring(0, 8),
        "...",
      );

      // Fetch kind 0 (profile) events
      const profileEvents = await Promise.race([
        this.ndk.fetchEvents({
          kinds: [0],
          authors: [pubkey],
          limit: 1,
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Profile fetch timeout")), 10000),
        ),
      ]);

      if (profileEvents && profileEvents.size > 0) {
        const profileEvent = Array.from(profileEvents)[0];
        try {
          const profileData = JSON.parse(profileEvent.content);
          console.log(
            "✅ Found profile for:",
            profileData.name || profileData.display_name || "unnamed user",
          );
          return {
            name: profileData.name,
            display_name: profileData.display_name,
            picture: profileData.picture,
            about: profileData.about,
          };
        } catch (parseError) {
          console.warn("⚠️ Failed to parse profile content:", parseError);
        }
      } else {
        console.log("📭 No profile found for user:", pubkey.substring(0, 8));
      }

      return null;
    } catch (error) {
      console.warn("⚠️ Error fetching user profile:", error);
      return null;
    }
  }

  disconnect() {
    this.cancelled = true;
    if (this.ndk) {
      // NDK relays keep reconnecting for the life of the tab if we only
      // drop the reference — every socket must be closed explicitly, or
      // other clients in this browser (other tabs' apps, the signer
      // extension) can be starved of connections to the same relays.
      try {
        for (const relay of this.ndk.pool.relays.values()) {
          relay.disconnect();
        }
        this.ndk.pool.relays.clear();
      } catch (error) {
        console.warn("⚠️ Scout teardown failed:", error);
      }
      this.ndk = null;
      console.log("🔍 Scout Service disconnected");
    }
  }
}

// Export singleton instance
const scoutService = new ScoutService();
export default scoutService;

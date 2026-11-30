import zombieClassificationSettings from "./settings/zombieClassificationSettings.js";

// Shared rules for the retry/fallback stage of a scan (hunt and scout).
//
// A user's declared relays can hold only stale events while they actually
// post elsewhere, so "found some events" is not enough to stop looking.
// Only evidence newer than the shortest zombie threshold proves a user is
// alive; everyone else keeps getting searched, and a later result may only
// replace an earlier one if it shows activity that is at least as recent.

export function newestAt(events) {
  return (events || []).reduce((max, e) => Math.max(max, e.created_at || 0), 0);
}

// Users whose newest known event is not recent enough to prove liveness
// (nothing found, or only stale events found).
export function unresolvedUsers(pubkeys, activityMap) {
  const { fresh, rotting, ancient } = zombieClassificationSettings.getSettings();
  const aliveCutoff =
    Math.floor(Date.now() / 1000) - Math.min(fresh, rotting, ancient) * 86400;
  return pubkeys.filter(
    (pubkey) => newestAt(activityMap.get(pubkey)) <= aliveCutoff,
  );
}

// Store `events` for `pubkey` only if they are non-empty and not staler than
// what is already recorded. Returns true when the map was updated.
export function mergeIfNewer(activityMap, pubkey, events) {
  if (!events || events.length === 0) return false;
  if (newestAt(events) < newestAt(activityMap.get(pubkey))) return false;
  activityMap.set(pubkey, events);
  return true;
}

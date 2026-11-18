// Slack users: name and avatar, and direct messages

// The report needs every member's name and refreshes with each late standup, so names/avatars are cached for 10 minutes.
// One cache per client (WeakMap), so each test's fake client starts empty.
const caches = new WeakMap();
const TTL_MS = 10 * 60_000;

/** { name, avatarUrl, isAdmin } (needs the users:read scope) */
export async function getProfile(client, userId) {
  if (!caches.has(client)) caches.set(client, new Map());
  const cache = caches.get(client);
  const hit = cache.get(userId);
  if (hit && hit.expires > Date.now()) return hit.profile;

  let profile;
  try {
    const { user } = await client.users.info({ user: userId });
    profile = {
      name: user.profile?.display_name || user.real_name || user.name,
      avatarUrl: user.profile?.image_72,
      isAdmin: Boolean(user.is_admin || user.is_owner), // workspace admin or owner
    };
  } catch {
    // A deactivated or deleted account: carry on with the ID instead of crashing the whole report
    profile = { name: userId, avatarUrl: undefined, isAdmin: false };
  }
  cache.set(userId, { profile, expires: Date.now() + TTL_MS });
  return profile;
}

/** Map: userId → { name, avatarUrl } for several users at once */
export async function getProfiles(client, userIds) {
  const unique = [...new Set(userIds)];
  const profiles = await Promise.all(unique.map((id) => getProfile(client, id)));
  return new Map(unique.map((id, i) => [id, profiles[i]]));
}

/** A direct message from the bot (shows in OurPulse's Messages tab) */
export const notifyUser = (client, userId, text) => client.chat.postMessage({ channel: userId, text });

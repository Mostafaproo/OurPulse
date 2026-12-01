// Profiles are cached for 10 minutes: the report needs everyone's name, and it's rebuilt on every late standup.
// One cache per client, so each test's fake client starts empty
const caches = new WeakMap();
const TTL_MS = 10 * 60_000;

// { name, avatarUrl, isAdmin }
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
      isAdmin: Boolean(user.is_admin || user.is_owner),
    };
  } catch {
    // A deleted or deactivated user: show the ID instead of breaking the report
    profile = { name: userId, avatarUrl: undefined, isAdmin: false };
  }
  cache.set(userId, { profile, expires: Date.now() + TTL_MS });
  return profile;
}

// Map of userId → profile
export async function getProfiles(client, userIds) {
  const unique = [...new Set(userIds)];
  const profiles = await Promise.all(unique.map((id) => getProfile(client, id)));
  return new Map(unique.map((id, i) => [id, profiles[i]]));
}

export const notifyUser = (client, userId, text) => client.chat.postMessage({ channel: userId, text });

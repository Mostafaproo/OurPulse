// المستخدمين في Slack: الاسم والصورة، والرسايل الخاصة

// الملخص محتاج أسماء التيم كله، وبيتحدث مع كل طابور متأخر.
// فبنحفظ الاسم والصورة 10 دقايق بدل ما نسأل Slack كل مرة.
// WeakMap بالـ client: كل client ليه cache لوحده (والاختبارات كل واحد بـ client مزيف جديد)
const caches = new WeakMap();
const TTL_MS = 10 * 60_000;

/** { name, avatarUrl, isAdmin } (محتاج scope users:read) */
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
      isAdmin: Boolean(user.is_admin || user.is_owner), // أدمن أو owner في الـ workspace
    };
  } catch {
    // حساب اتقفل أو اتمسح: نكمّل بالـ ID بدل ما الملخص كله يقع
    profile = { name: userId, avatarUrl: undefined, isAdmin: false };
  }
  cache.set(userId, { profile, expires: Date.now() + TTL_MS });
  return profile;
}

/** Map: userId ← { name, avatarUrl } لكذا مستخدم مع بعض */
export async function getProfiles(client, userIds) {
  const unique = [...new Set(userIds)];
  const profiles = await Promise.all(unique.map((id) => getProfile(client, id)));
  return new Map(unique.map((id, i) => [id, profiles[i]]));
}

/** رسالة خاصة من البوت (بتظهر في تاب Messages بتاع OurPulse) */
export const notifyUser = (client, userId, text) => client.chat.postMessage({ channel: userId, text });

// زي auth.middleware.js في Sara7a: بيتحط قبل الـ controller في الـ route،
// ولو المستخدم مش أدمن، الطلب بيقف هنا ومبيوصلش للـ controller:
//
//   router.command("link", adminOnly, linkTeamChannel);

export const adminOnly = async ({ command, client, respond }, next) => {
  // محتاج scope users:read
  const { user } = await client.users.info({ user: command.user_id });
  if (!user.is_admin && !user.is_owner) {
    return respond("This command is for workspace admins only 🔒");
  }
  await next();
};

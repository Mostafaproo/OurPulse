// زي auth.middleware.js في Sara7a: بيتحط قبل الـ controller في الـ route،
// ولو المستخدم مش مسموحله، الطلب بيقف هنا ومبيوصلش للـ controller:
//
//   router.command("remind", teamManagerOnly, remindNow);   ← /ourpulse remind frontend
//
// أدمن الـ workspace يقدر على أي تيم، والـ lead على تيمه بس (الخطوة 5)
import { findTeamByKey } from "../Modules/Teams/team.service.js";
import { canManageTeam } from "../Utils/permissions.js";
import { escapeMrkdwn } from "../Utils/slackText.js";

export const teamManagerOnly = async ({ command, args, client, respond }, next) => {
  const team = args[0] ? await findTeamByKey(args[0]) : null;

  // مفيش تيم في الأمر (أو الاسم غلط)؟ الـ controller هو اللي بيرد بالاختيارات، ومفيش حاجة بتتعدل
  if (!team) return next();

  if (await canManageTeam(client, command.user_id, team)) return next();
  return respond(`🔒 Only workspace admins and *${escapeMrkdwn(team.name)}* team leads can do this`);
};

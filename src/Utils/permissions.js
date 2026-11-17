// مين يقدر يعدّل إيه (الخطوة 5):
// - أدمن الـ workspace (أو الـ owner): أي تيم، ويعمل تيمات جديدة ويمسحها، ويختار الـ leads
// - lead التيم: تيمه بس (الإعدادات والأسئلة والأعضاء، و link و remind و report)
import { getProfile } from "./slackUsers.js";

/** أدمن أو owner في الـ workspace؟ (من cache الأسماء: 10 دقايق) */
export async function isWorkspaceAdmin(client, userId) {
  return (await getProfile(client, userId)).isAdmin;
}

/** lead في التيم ده؟ (team.leads ممكن تبقى مش موجودة في تيم قديم: ?? []) */
export const isTeamLead = (team, userId) => (team.leads ?? []).includes(userId);

/** يقدر يعدّل التيم ده؟ الـ lead الأول (من غير ما نسأل Slack)، وبعدين الأدمن */
export async function canManageTeam(client, userId, team) {
  if (isTeamLead(team, userId)) return true;
  return isWorkspaceAdmin(client, userId);
}

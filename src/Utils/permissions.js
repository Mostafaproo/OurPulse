// Who can edit what (step 5): workspace admins/owners → any team, plus creating/deleting teams and picking leads;
// a team lead → their own team only (settings, questions, members, link, remind, report).
import { getProfile } from "./slackUsers.js";

/** Workspace admin or owner? (from the names cache: 10 minutes) */
export async function isWorkspaceAdmin(client, userId) {
  return (await getProfile(client, userId)).isAdmin;
}

/** A lead of this team? (team.leads may be missing on an old team: ?? []) */
export const isTeamLead = (team, userId) => (team.leads ?? []).includes(userId);

/** Can they edit this team? Check lead first (no need to ask Slack), then admin */
export async function canManageTeam(client, userId, team) {
  if (isTeamLead(team, userId)) return true;
  return isWorkspaceAdmin(client, userId);
}

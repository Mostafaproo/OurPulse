// Who can edit what (step 5):
// - a workspace admin (or owner): any team; can also create and delete teams, and pick the leads
// - a team lead: their own team only (settings, questions, members, and link, remind and report)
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

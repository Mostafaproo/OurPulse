// Workspace admins manage every team. A lead manages their own team only
import { getProfile } from "./slackUsers.js";

export async function isWorkspaceAdmin(client, userId) {
  return (await getProfile(client, userId)).isAdmin;
}

export const isTeamLead = (team, userId) => (team.leads ?? []).includes(userId);

// Lead first: it doesn't need a call to Slack
export async function canManageTeam(client, userId, team) {
  return isTeamLead(team, userId) || isWorkspaceAdmin(client, userId);
}

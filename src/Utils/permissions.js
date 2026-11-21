// Who can edit what (step 5): workspace admins/owners → any team, plus creating/deleting teams and picking leads;
// a team lead → their own team only. Who can see what (step 6): a team's members and leads see its history; admins see all
import { getProfile } from "./slackUsers.js";

/** Workspace admin or owner? (from the names cache: 10 minutes) */
export async function isWorkspaceAdmin(client, userId) {
  return (await getProfile(client, userId)).isAdmin;
}

/** A lead of this team? (team.leads may be missing on an old team: ?? []) */
export const isTeamLead = (team, userId) => (team.leads ?? []).includes(userId);

/** In this team, as a member or a lead */
export const isInTeam = (team, userId) => team.members.includes(userId) || isTeamLead(team, userId);

/** Can they edit this team? Check lead first (no need to ask Slack), then admin */
export async function canManageTeam(client, userId, team) {
  if (isTeamLead(team, userId)) return true;
  return isWorkspaceAdmin(client, userId);
}

/** Can they see this team's history and blockers? Its members and leads, and admins */
export async function canViewTeam(client, userId, team) {
  if (isInTeam(team, userId)) return true;
  return isWorkspaceAdmin(client, userId);
}

/** The teams they can see: all of them for an admin, otherwise the ones they're in */
export async function viewableTeams(client, userId, teams) {
  if (await isWorkspaceAdmin(client, userId)) return teams;
  return teams.filter((team) => isInTeam(team, userId));
}

import { findTeamByKey } from "../Modules/Teams/team.service.js";
import { canManageTeam } from "../Utils/permissions.js";
import { escapeMrkdwn } from "../Utils/slackText.js";

// Before link, remind and report: only workspace admins and the team's leads get through
export const teamManagerOnly = async ({ command, args, client, respond }, next) => {
  const team = args[0] ? await findTeamByKey(args[0]) : null;
  if (!team) return next(); // no team named: the controller replies with the choices

  if (await canManageTeam(client, command.user_id, team)) return next();
  return respond(`🔒 Only workspace admins and *${escapeMrkdwn(team.name)}* team leads can do this`);
};

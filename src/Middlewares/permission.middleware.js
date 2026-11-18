// Like auth.middleware.js in Sara7a: runs before the controller (router.command("remind", teamManagerOnly, remindNow))
// and stops the request unless the user is a workspace admin or this team's lead (step 5).
import { findTeamByKey } from "../Modules/Teams/team.service.js";
import { canManageTeam } from "../Utils/permissions.js";
import { escapeMrkdwn } from "../Utils/slackText.js";

export const teamManagerOnly = async ({ command, args, client, respond }, next) => {
  const team = args[0] ? await findTeamByKey(args[0]) : null;

  // No team in the command (or a wrong name)? The controller replies with the choices, and nothing is changed
  if (!team) return next();

  if (await canManageTeam(client, command.user_id, team)) return next();
  return respond(`🔒 Only workspace admins and *${escapeMrkdwn(team.name)}* team leads can do this`);
};

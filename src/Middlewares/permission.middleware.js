// Like auth.middleware.js in Sara7a: it goes before the controller in the route,
// and if the user isn't allowed, the request stops here and never reaches the controller:
//
//   router.command("remind", teamManagerOnly, remindNow);   ← /ourpulse remind frontend
//
// A workspace admin can manage any team, and a lead only their own team (step 5)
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

// /ourpulse help and /ourpulse whoami
import { cmd } from "../../Utils/slackText.js";

const HELP_TEXT = [
  "*OurPulse commands:*",
  `• ${cmd("/ourpulse")}: write today's standup (or edit it)`,
  `• ${cmd("/ourpulse join")}: join another team`,
  `• ${cmd("/ourpulse teams")}: teams, reminder and report times, members and leads`,
  `• ${cmd("/ourpulse history [team]")}: past standups, by person and dates`,
  `• ${cmd("/ourpulse blockers [team]")}: blockers that are still open`,
  "• *🏖️ Off today:* a button in the reminder and on the Home tab (no reminders today, and the report says you're off)",
  `• ${cmd("/ourpulse settings")}: open the Home tab, where you manage teams`,
  `• ${cmd("/ourpulse whoami")}: your details as the bot sees them`,
  `• ${cmd("/ourpulse help")}: this message`,
  "",
  "*Workspace admins and team leads:*",
  `• ${cmd("/ourpulse link <team>")}: link this channel to a team (e.g. ${cmd("/ourpulse link backend")})`,
  `• ${cmd("/ourpulse remind <team>")}: remind everyone in the team who hasn't written yet, now`,
  `• ${cmd("/ourpulse report <team>")}: post today's report now (or refresh it)`,
  `• ${cmd("/ourpulse weekly <team>")}: post the weekly summary now (or refresh it)`,
  "• Team settings, questions and members: the *Home* tab of the OurPulse app",
].join("\n");

export const showHelp = async ({ respond }) => {
  await respond(HELP_TEXT);
};

export const showWhoAmI = async ({ command, client, respond }) => {
  const { user } = await client.users.info({ user: command.user_id });
  await respond([
    `*Name:* ${user.real_name}`,
    `*ID:* \`${user.id}\``,
    `*Timezone:* ${user.tz} (${user.tz_label})`,
    `*Workspace admin:* ${user.is_admin ? "Yes" : "No"}`,
  ].join("\n"));
};

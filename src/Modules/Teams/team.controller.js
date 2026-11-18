// /ourpulse teams and /ourpulse link <team>
import { listTeams, findTeamByKey, linkChannel } from "./team.service.js";
import { scheduleOf, describeSchedule } from "../Reminders/reminder.schedule.js";
import { reportOf, describeReport } from "../Reports/report.schedule.js";
import { cmd, escapeMrkdwn, slackErrorCode } from "../../Utils/slackText.js";

const NO_TEAMS = `No teams yet 🤷 An admin needs to run ${cmd("npm run seed")} first`;

/** /ourpulse teams: all teams, with each one's channel, schedule and members */
export const showTeams = async ({ respond }) => {
  const teams = await listTeams();
  if (teams.length === 0) return respond(NO_TEAMS);

  const lines = teams.map((team) => {
    const channel = team.channelId ? `<#${team.channelId}>` : "_no channel linked_";
    const schedule = `⏰ ${describeSchedule(scheduleOf(team))}`;
    const report = `📋 ${describeReport(reportOf(team))}`;
    const members = team.members.length > 0
      ? team.members.map((id) => `<@${id}>`).join(" ")
      : "_no members yet_";
    const leads = (team.leads ?? []).length > 0 ? `\n👑 Leads: ${team.leads.map((id) => `<@${id}>`).join(" ")}` : "";
    return `*${escapeMrkdwn(team.name)}* (${cmd(team.key)}) · ${channel}\n${schedule}\n${report}\n${members}${leads}`;
  });
  await respond(lines.join("\n\n"));
};

/**
 * /ourpulse link <team>: links the channel the command was typed in to a team.
 * For admins and the team's lead: teamManagerOnly runs before it in team.route.js
 */
export const linkTeamChannel = async ({ command, args, client, respond }) => {
  const team = args[0] ? await findTeamByKey(args[0]) : null;
  if (!team) {
    const teams = await listTeams();
    if (teams.length === 0) return respond(NO_TEAMS);
    const options = teams.map((t) => `• ${cmd(`/ourpulse link ${t.key}`)}`).join("\n");
    return respond(`Add the team name after the command:\n${options}`);
  }

  const problem = await announceChannel(client, command.channel_id, team.name);
  if (problem) {
    return respond(
      `I can't post here (${problem}).\n• If this is a channel: add the bot first with ${cmd("/invite @OurPulse")} and try again\n• If this is a direct message: run the command inside a channel`,
    );
  }
  await linkChannel(team._id, command.channel_id);
};

/**
 * Posts in the channel that it now belongs to the team. This is also a **test** that the bot can write there:
 * if it isn't a member, we find out now (before saving), not tomorrow morning.
 * Returns null if all is well, or the error code (not_in_channel or channel_not_found).
 * Used by /ourpulse link, the settings form, and the new team form (step 5)
 */
export async function announceChannel(client, channelId, teamName) {
  try {
    await client.chat.postMessage({
      channel: channelId,
      text: `✅ This channel is now the standup channel for the *${escapeMrkdwn(teamName)}* team.\nAnyone in the team can type ${cmd("/ourpulse")} to write their standup.`,
    });
    return null;
  } catch (err) {
    const code = slackErrorCode(err);
    // channel_not_found also comes back if the channel is private and the bot isn't in it (it can't see it at all)
    if (code === "not_in_channel" || code === "channel_not_found") return code;
    throw err;
  }
}

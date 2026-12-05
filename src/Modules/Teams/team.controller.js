import { listTeams, findTeamByKey, linkChannel } from "./team.service.js";
import { scheduleOf, describeSchedule } from "../Reminders/reminder.schedule.js";
import { reportOf, describeReport } from "../Reports/report.schedule.js";
import { cmd, escapeMrkdwn, slackErrorCode } from "../../Utils/slackText.js";

export const NO_TEAMS = "No teams yet 🤷 A workspace admin can add one with *➕ New team* on the OurPulse *Home* tab";

const mentions = (userIds) => userIds.map((id) => `<@${id}>`).join(" ");

export const showTeams = async ({ respond }) => {
  const teams = await listTeams();
  if (teams.length === 0) return respond(NO_TEAMS);

  const lines = teams.map((team) => {
    const channel = team.channelId ? `<#${team.channelId}>` : "_no channel linked_";
    const members = team.members.length > 0 ? mentions(team.members) : "_no members yet_";
    const leads = team.leads?.length > 0 ? `\n👑 Leads: ${mentions(team.leads)}` : "";
    return [
      `*${escapeMrkdwn(team.name)}* (${cmd(team.key)}) · ${channel}`,
      `⏰ ${describeSchedule(scheduleOf(team))}`,
      `📋 ${describeReport(reportOf(team))}`,
      `${members}${leads}`,
    ].join("\n");
  });
  await respond(lines.join("\n\n"));
};

// link, remind and report need a team name. Without a valid one, reply with the choices and return null
export async function teamFromArgs({ args, respond }, subcommand) {
  const team = args[0] ? await findTeamByKey(args[0]) : null;
  if (team) return team;

  const teams = await listTeams();
  const choices = teams.map((t) => `• ${cmd(`/ourpulse ${subcommand} ${t.key}`)}`).join("\n");
  await respond(teams.length > 0 ? `Add the team name after the command:\n${choices}` : NO_TEAMS);
  return null;
}

// /ourpulse link <team>: the channel the command was typed in becomes the team's channel
export const linkTeamChannel = async ({ command, args, client, respond }) => {
  const team = await teamFromArgs({ args, respond }, "link");
  if (!team) return;

  const problem = await announceChannel(client, command.channel_id, team.name);
  if (problem) {
    return respond(
      `I can't post here (${problem}).\n• If this is a channel: add the bot first with ${cmd("/invite @OurPulse")} and try again\n• If this is a direct message: run the command inside a channel`,
    );
  }
  await linkChannel(team._id, command.channel_id);
};

// Posting the announcement also proves the bot can write there, before we save anything.
// Returns null if it worked, or the Slack error code
export async function announceChannel(client, channelId, teamName) {
  try {
    await client.chat.postMessage({
      channel: channelId,
      text: `✅ This channel is now the standup channel for the *${escapeMrkdwn(teamName)}* team.\nAnyone in the team can type ${cmd("/ourpulse")} to write their standup.`,
    });
    return null;
  } catch (err) {
    const code = slackErrorCode(err);
    // A private channel the bot isn't in also gives channel_not_found
    if (code === "not_in_channel" || code === "channel_not_found") return code;
    throw err;
  }
}

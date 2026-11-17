// /ourpulse teams و /ourpulse link <team>
import { listTeams, findTeamByKey, linkChannel } from "./team.service.js";
import { scheduleOf, describeSchedule } from "../Reminders/reminder.schedule.js";
import { reportOf, describeReport } from "../Reports/report.schedule.js";
import { cmd, escapeMrkdwn, slackErrorCode } from "../../Utils/slackText.js";

const NO_TEAMS = `No teams yet 🤷 An admin needs to run ${cmd("npm run seed")} first`;

/** /ourpulse teams: كل التيمات، والـ channel بتاعة كل واحد، ومواعيده، وأعضاءه */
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
    return `*${escapeMrkdwn(team.name)}* (${cmd(team.key)}) · ${channel}\n${schedule}\n${report}\n${members}`;
  });
  await respond(lines.join("\n\n"));
};

/**
 * /ourpulse link <team>: يربط الـ channel اللي الأمر اتكتب فيها بتيم.
 * للأدمن بس: adminOnly قبله في team.route.js
 */
export const linkTeamChannel = async ({ command, args, client, respond }) => {
  const team = args[0] ? await findTeamByKey(args[0]) : null;
  if (!team) {
    const teams = await listTeams();
    if (teams.length === 0) return respond(NO_TEAMS);
    const options = teams.map((t) => `• ${cmd(`/ourpulse link ${t.key}`)}`).join("\n");
    return respond(`Add the team name after the command:\n${options}`);
  }

  // نجرّب نكتب في الـ channel الأول: لو البوت مش فيها نعرف دلوقتي، مش بكرة الصبح
  try {
    await client.chat.postMessage({
      channel: command.channel_id,
      text: `✅ This channel is now the standup channel for the *${escapeMrkdwn(team.name)}* team.\nAnyone in the team can type ${cmd("/ourpulse")} to write their standup.`,
    });
  } catch (err) {
    const code = slackErrorCode(err);
    if (code === "not_in_channel" || code === "channel_not_found") {
      // channel_not_found بتيجي كمان لو الـ channel private والبوت مش فيها (مش شايفها أصلاً)
      return respond(
        `I can't post here (${code}).\n• If this is a channel: add the bot first with ${cmd("/invite @OurPulse")} and try again\n• If this is a direct message: run the command inside a channel`,
      );
    }
    throw err;
  }

  await linkChannel(team._id, command.channel_id);
};

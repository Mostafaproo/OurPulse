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
    const leads = (team.leads ?? []).length > 0 ? `\n👑 Leads: ${team.leads.map((id) => `<@${id}>`).join(" ")}` : "";
    return `*${escapeMrkdwn(team.name)}* (${cmd(team.key)}) · ${channel}\n${schedule}\n${report}\n${members}${leads}`;
  });
  await respond(lines.join("\n\n"));
};

/**
 * /ourpulse link <team>: يربط الـ channel اللي الأمر اتكتب فيها بتيم.
 * للأدمن والـ lead بتاع التيم: teamManagerOnly قبله في team.route.js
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
 * بيكتب في الـ channel إنها بقت بتاعة التيم. ده كمان **اختبار** إن البوت يقدر يكتب فيها:
 * لو مش عضو فيها نعرف دلوقتي (قبل ما نحفظ)، مش بكرة الصبح.
 * بيرجّع null لو تمام، أو كود المشكلة (not_in_channel أو channel_not_found).
 * بيستخدمه /ourpulse link، وفورم الإعدادات، وفورم التيم الجديد (الخطوة 5)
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
    // channel_not_found بتيجي كمان لو الـ channel private والبوت مش فيها (مش شايفها أصلاً)
    if (code === "not_in_channel" || code === "channel_not_found") return code;
    throw err;
  }
}

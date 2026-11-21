// The weekly summary (step 6): posted by the scheduler on the team's day, or now with /ourpulse weekly <team>
import { listTeams, findTeamByKey } from "../Teams/team.service.js";
import { teamWeek } from "../Stats/stats.service.js";
import { claimWeekly, findWeekly, markWeeklyPosted, markWeeklyFailed } from "./weekly.service.js";
import { buildWeeklyReport } from "./weekly.views.js";
import { weeklyState, isPastReportTime } from "./weekly.schedule.js";
import { getProfiles } from "../../Utils/slackUsers.js";
import { dayIn } from "../../Utils/day.js";
import { cmd, escapeMrkdwn, slackErrorCode } from "../../Utils/slackText.js";

/** Every minute (Utils/scheduler.js): is a weekly summary due? Returns how many were posted */
export const runWeeklyTick = async ({ client, logger, now = new Date() }) => {
  let posted = 0;
  for (const team of await listTeams()) {
    const state = weeklyState(team, now);
    if (!state.due || !team.channelId || team.members.length === 0) continue;

    const record = await claimWeekly({ team, week: state.day });
    if (!record) continue; // already posted (or attempted) this week

    if (await postWeekly({ client, logger, team, week: state.day, record, now })) posted++;
  }
  return posted;
};

/** The numbers and the names. Today counts as a missed day only after the daily report time */
async function buildWeeklyFor({ client, team, week, now }) {
  const summary = await teamWeek(team, week, { countToday: isPastReportTime(team, now) });
  const profiles = await getProfiles(client, [...team.members, ...summary.open.map((b) => b.userId)]);
  return buildWeeklyReport({ team, summary, profiles });
}

async function postWeekly({ client, logger, team, week, record, now = new Date() }) {
  try {
    const message = await buildWeeklyFor({ client, team, week, now });
    const posted = await client.chat.postMessage({ channel: team.channelId, ...message });
    await markWeeklyPosted(record._id, { message: { channel: posted.channel, ts: posted.ts }, now });
    logger.info(`Posted weekly summary for ${team.key} (${week})`);
    return true;
  } catch (err) {
    // Failed: record why and don't retry every minute. A lead can retry with /ourpulse weekly
    const reason = slackErrorCode(err) ?? err.message;
    await markWeeklyFailed(record._id, reason);
    logger.warn(`Could not post weekly summary for ${team.key} (${week}): ${reason}`);
    return false;
  }
}

/** /ourpulse weekly <team>: posts the last 7 days now, or refreshes today's (teamManagerOnly runs first) */
export const weeklyNow = async ({ args, client, respond, logger }) => {
  const team = args[0] ? await findTeamByKey(args[0]) : null;
  if (!team) {
    const teams = await listTeams();
    if (teams.length === 0) return respond(`No teams yet 🤷 Run ${cmd("npm run seed")}`);
    return respond(`Add the team name after the command:\n${teams.map((t) => `• ${cmd(`/ourpulse weekly ${t.key}`)}`).join("\n")}`);
  }
  if (!team.channelId) {
    return respond(`The *${escapeMrkdwn(team.name)}* team isn't linked to a channel yet. Type ${cmd(`/ourpulse link ${team.key}`)} in the channel first`);
  }

  const now = new Date();
  const week = dayIn(team.timezone, now);
  const existing = await findWeekly(team, week);
  if (existing?.status === "posted") {
    const message = await buildWeeklyFor({ client, team, week, now });
    await client.chat.update({ channel: existing.message.channel, ts: existing.message.ts, ...message });
    return respond(`🔄 Today's weekly summary was refreshed in <#${team.channelId}>`);
  }

  const record = existing ?? (await claimWeekly({ team, week }));
  if (!record) return respond("The scheduler is posting the summary right now, check the channel in a moment");
  if (await postWeekly({ client, logger, team, week, record, now })) {
    return respond(`📊 The weekly summary was posted in <#${team.channelId}>`);
  }
  const failed = await findWeekly(team, week);
  return respond(`I couldn't post the summary (${failed?.error}). If the bot isn't in the channel: ${cmd("/invite @OurPulse")} and try again`);
};

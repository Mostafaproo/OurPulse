import { listTeams } from "../Teams/team.service.js";
import { teamFromArgs } from "../Teams/team.controller.js";
import { standupsOfDay, setStandupMessage } from "../Standup/standup.service.js";
import { buildStandupMessage } from "../Standup/standup.views.js";
import { claimReport, findReport, markReportPosted, markReportFailed } from "./report.service.js";
import { buildReport } from "./report.views.js";
import { reportOf, reportState } from "./report.schedule.js";
import { getProfile, getProfiles, notifyUser } from "../../Utils/slackUsers.js";
import { dayIn } from "../../Utils/day.js";
import { cmd, escapeMrkdwn, slackErrorCode } from "../../Utils/slackText.js";

// Slack errors that mean the bot can't write in the channel
const CHANNEL_ERRORS = ["not_in_channel", "channel_not_found", "is_archived"];

// --- Posting one standup ---

// async mode: post it now. summary mode: wait for the report, or if the report is already out,
// add it to the thread and update the card. Returns { note, confirm } while it waits
export const publishStandup = async ({ client, team, standup }) => {
  if (!team.channelId) {
    await notifyUser(
      client,
      standup.userId,
      `✅ Your standup was saved, but the *${escapeMrkdwn(team.name)}* team isn't linked to a channel yet, so nobody will see it.\nAn admin needs to type ${cmd(`/ourpulse link ${team.key}`)} in the team's channel.`,
    );
    return {};
  }

  const settings = reportOf(team);
  const report = await findReport(team, standup.day);
  const reportPosted = report?.status === "posted";

  try {
    if (settings.mode === "async") {
      await upsertStandupMessage({ client, team, standup });
    } else if (!reportPosted) {
      return {
        note: `It will be posted with the ${settings.time} report.`,
        confirm: `✅ Your *${escapeMrkdwn(team.name)}* standup was saved. It will be posted in <#${team.channelId}> with the ${settings.time} report.`,
      };
    } else if (report.details === "thread") {
      await upsertStandupMessage({ client, team, standup, threadTs: report.message.ts });
    }

    if (reportPosted) await refreshReport({ client, team, report });
  } catch (err) {
    const code = slackErrorCode(err);
    if (!CHANNEL_ERRORS.includes(code)) throw err;
    await notifyUser(
      client,
      standup.userId,
      `✅ Your standup was saved, but I couldn't post it in <#${team.channelId}> (${code}).\nSomeone needs to type ${cmd("/invite @OurPulse")} in the channel, then type ${cmd("/ourpulse")} and send it again.`,
    );
  }
  return {};
};

// Posts the standup the first time (as a thread reply if threadTs is given), then updates that same message
async function upsertStandupMessage({ client, team, standup, threadTs }) {
  const author = await getProfile(client, standup.userId);
  const message = buildStandupMessage({ team, standup, author, edited: Boolean(standup.message) });

  const old = standup.message;
  if (old && old.channel === team.channelId) {
    try {
      await client.chat.update({ channel: old.channel, ts: old.ts, ...message });
      return;
    } catch (err) {
      if (slackErrorCode(err) !== "message_not_found") throw err; // someone deleted it: post a new one
    }
  }

  const posted = await client.chat.postMessage({
    channel: team.channelId,
    ...(threadTs && { thread_ts: threadTs }),
    ...message,
  });
  await setStandupMessage(standup._id, { channel: posted.channel, ts: posted.ts });
}

// --- The daily report ---

// Runs every minute: posts the reports that are due. Returns how many were posted
export const runReportTick = async ({ client, logger, now = new Date() }) => {
  let posted = 0;
  for (const team of await listTeams()) {
    const state = reportState(team, now);
    if (!state.due || !team.channelId || team.members.length === 0) continue;

    const report = await claimReport({ team, day: state.day });
    if (!report) continue; // already posted (or tried) today

    if (await postReport({ client, logger, team, day: state.day, report, now })) posted++;
  }
  return posted;
};

// Posts the card, then (thread style) each standup as a reply. Returns true if the card went out
async function postReport({ client, logger, team, day, report, now = new Date() }) {
  const settings = reportOf(team);
  const details = settings.mode === "async" ? "none" : settings.style;
  const standups = await standupsOfDay(team, day);

  let posted;
  try {
    const message = await buildReportFor({ client, team, day, standups, details });
    posted = await client.chat.postMessage({ channel: team.channelId, ...message });
    await markReportPosted(report._id, { message: { channel: posted.channel, ts: posted.ts }, details, now });
  } catch (err) {
    // Not retried every minute. /ourpulse report can retry it
    const reason = slackErrorCode(err) ?? err.message;
    await markReportFailed(report._id, reason);
    logger.warn(`Could not post report for ${team.key} (${day}): ${reason}`);
    return false;
  }

  if (details === "thread") {
    for (const standup of standups) {
      try {
        await upsertStandupMessage({ client, team, standup, threadTs: posted.ts });
      } catch (err) {
        logger.warn(`Could not post standup of ${standup.userId} in the thread: ${slackErrorCode(err) ?? err.message}`);
      }
    }
  }

  logger.info(`Posted report for ${team.key} (${day}, ${details})`);
  return true;
}

async function buildReportFor({ client, team, day, standups, details }) {
  const profiles = await getProfiles(client, [...team.members, ...standups.map((s) => s.userId)]);
  return buildReport({ team, day, standups, profiles, details });
}

async function refreshReport({ client, team, report }) {
  const standups = await standupsOfDay(team, report.day);
  const message = await buildReportFor({ client, team, day: report.day, standups, details: report.details });
  await client.chat.update({ channel: report.message.channel, ts: report.message.ts, ...message });
}

// /ourpulse report <team>: posts today's report now, or refreshes it
export const reportNow = async ({ args, client, respond, logger }) => {
  const team = await teamFromArgs({ args, respond }, "report");
  if (!team) return;
  if (!team.channelId) {
    return respond(`The *${escapeMrkdwn(team.name)}* team isn't linked to a channel yet. Type ${cmd(`/ourpulse link ${team.key}`)} in the channel first`);
  }

  const day = dayIn(team.timezone);
  const existing = await findReport(team, day);
  if (existing?.status === "posted") {
    await refreshReport({ client, team, report: existing });
    return respond(`🔄 Today's report was refreshed in <#${team.channelId}>`);
  }

  // Not posted yet, or it failed earlier
  const report = existing ?? (await claimReport({ team, day }));
  if (!report) return respond("The scheduler is posting the report right now, check the channel in a moment");

  if (await postReport({ client, logger, team, day, report })) {
    return respond(`📋 The report was posted in <#${team.channelId}>`);
  }
  const failed = await findReport(team, day);
  return respond(`I couldn't post the report (${failed?.error}). If the bot isn't in the channel: ${cmd("/invite @OurPulse")} and try again`);
};

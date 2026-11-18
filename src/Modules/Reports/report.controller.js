// Everything posted in the team channel: the standup itself, the daily report, and /ourpulse report
import { listTeams, findTeamByKey } from "../Teams/team.service.js";
import { standupsOfDay, setStandupMessage } from "../Standup/standup.service.js";
import { buildStandupMessage } from "../Standup/standup.views.js";
import { claimReport, findReport, markReportPosted, markReportFailed } from "./report.service.js";
import { buildReport } from "./report.views.js";
import { reportOf, reportState } from "./report.schedule.js";
import { getProfile, getProfiles, notifyUser } from "../../Utils/slackUsers.js";
import { dayIn } from "../../Utils/day.js";
import { cmd, escapeMrkdwn, slackErrorCode } from "../../Utils/slackText.js";

// errors that mean "we can't write in this channel" (not a bug in the code)
const CHANNEL_ERRORS = ["not_in_channel", "channel_not_found", "is_archived"];

// ---------------------------------------------------------------------------
// 1) After someone writes (or edits) their standup (standup.controller.js)
// ---------------------------------------------------------------------------

/**
 * Posts the standup based on the team's mode:
 * - async: its own message in the channel as soon as it's done (like step 2)
 * - summary, report not posted yet: nothing. The standup goes out with the report
 * - summary, report already posted (written late): a reply in the thread, or the report is updated
 * And once the report is out, its numbers (X of Y posted) are updated in both cases.
 *
 * Returns { note, confirm } if the standup is waiting for the report, so we can tell the person when it will be posted
 */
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

/**
 * One person's standup message: postMessage the first time (a reply in the thread if threadTs is set),
 * then an update of the same message (using the ts saved on the standup)
 */
async function upsertStandupMessage({ client, team, standup, threadTs }) {
  const author = await getProfile(client, standup.userId);
  const message = buildStandupMessage({ team, standup, author, edited: Boolean(standup.message) });

  const old = standup.message;
  if (old && old.channel === team.channelId) {
    try {
      await client.chat.update({ channel: old.channel, ts: old.ts, ...message });
      return;
    } catch (err) {
      // If someone deleted the old message from the channel, send a new one
      if (slackErrorCode(err) !== "message_not_found") throw err;
    }
  }

  const posted = await client.chat.postMessage({
    channel: team.channelId,
    ...(threadTs && { thread_ts: threadTs }), // thread_ts = this message is a reply to that message
    ...message,
  });
  await setStandupMessage(standup._id, { channel: posted.channel, ts: posted.ts });
}

// ---------------------------------------------------------------------------
// 2) The report
// ---------------------------------------------------------------------------

/** Every minute (Utils/scheduler.js): is a report due? Returns how many reports were posted */
export const runReportTick = async ({ client, logger, now = new Date() }) => {
  let posted = 0;
  for (const team of await listTeams()) {
    const state = reportState(team, now);
    if (!state.due || !team.channelId || team.members.length === 0) continue;

    const report = await claimReport({ team, day: state.day });
    if (!report) continue; // already posted (or attempted) today

    if (await postReport({ client, logger, team, day: state.day, report, now })) posted++;
  }
  return posted;
};

/** Posts the report message, then the standups as thread replies (for the thread style). Returns true if posted */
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
    // Failed: record the reason and don't retry every minute. An admin can retry with /ourpulse report
    const reason = slackErrorCode(err) ?? err.message;
    await markReportFailed(report._id, reason);
    logger.warn(`Could not post report for ${team.key} (${day}): ${reason}`);
    return false;
  }

  // The report is out. If one reply fails, the rest carry on (and the report itself won't be posted again)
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

/** Fetches the names and avatars of the whole team and the writers, and builds the report message */
async function buildReportFor({ client, team, day, standups, details }) {
  const profiles = await getProfiles(client, [...team.members, ...standups.map((s) => s.userId)]);
  return buildReport({ team, day, standups, profiles, details });
}

/** Updates the report message (someone wrote or edited late, or an admin asked) */
async function refreshReport({ client, team, report }) {
  const standups = await standupsOfDay(team, report.day);
  const message = await buildReportFor({ client, team, day: report.day, standups, details: report.details });
  await client.chat.update({ channel: report.message.channel, ts: report.message.ts, ...message });
}

// ---------------------------------------------------------------------------
// 3) /ourpulse report <team>: posts today's report now, or updates it (teamManagerOnly runs before it in report.route.js)
// ---------------------------------------------------------------------------

export const reportNow = async ({ args, client, respond, logger }) => {
  const team = args[0] ? await findTeamByKey(args[0]) : null;
  if (!team) {
    const teams = await listTeams();
    if (teams.length === 0) return respond(`No teams yet 🤷 Run ${cmd("npm run seed")}`);
    const options = teams.map((t) => `• ${cmd(`/ourpulse report ${t.key}`)}`).join("\n");
    return respond(`Add the team name after the command:\n${options}`);
  }
  if (!team.channelId) {
    return respond(`The *${escapeMrkdwn(team.name)}* team isn't linked to a channel yet. Type ${cmd(`/ourpulse link ${team.key}`)} in the channel first`);
  }

  const day = dayIn(team.timezone);
  const existing = await findReport(team, day);
  if (existing?.status === "posted") {
    await refreshReport({ client, team, report: existing });
    return respond(`🔄 Today's report was refreshed in <#${team.channelId}>`);
  }

  // No report yet, or it failed earlier: post it now
  const report = existing ?? (await claimReport({ team, day }));
  if (!report) return respond("The scheduler is posting the report right now, check the channel in a moment");

  if (await postReport({ client, logger, team, day, report })) {
    return respond(`📋 The report was posted in <#${team.channelId}>`);
  }
  const failed = await findReport(team, day);
  return respond(`I couldn't post the report (${failed?.error}). If the bot isn't in the channel: ${cmd("/invite @OurPulse")} and try again`);
};

// كل اللي بيتنشر في channel التيم: الطابور نفسه، والملخص اليومي، و /ourpulse report
import { listTeams, findTeamByKey } from "../Teams/team.service.js";
import { standupsOfDay, setStandupMessage } from "../Standup/standup.service.js";
import { buildStandupMessage } from "../Standup/standup.views.js";
import { claimReport, findReport, markReportPosted, markReportFailed } from "./report.service.js";
import { buildReport } from "./report.views.js";
import { reportOf, reportState } from "./report.schedule.js";
import { getProfile, getProfiles, notifyUser } from "../../Utils/slackUsers.js";
import { dayIn } from "../../Utils/day.js";
import { cmd, escapeMrkdwn, slackErrorCode } from "../../Utils/slackText.js";

// errors معناها "مش هنقدر نكتب في الـ channel دي" (مش bug في الكود)
const CHANNEL_ERRORS = ["not_in_channel", "channel_not_found", "is_archived"];

// ---------------------------------------------------------------------------
// 1) بعد ما حد كتب (أو عدّل) الطابور (standup.controller.js)
// ---------------------------------------------------------------------------

/**
 * ينشر الطابور حسب طريقة التيم:
 * - async: رسالة لوحده في الـ channel أول ما يخلص (زي الخطوة 2)
 * - summary والملخص لسه منزلش: ولا حاجة. الطابور هيطلع مع الملخص
 * - summary والملخص نزل خلاص (كتب متأخر): رد في الـ thread، أو الملخص يتحدّث
 * ولو الملخص نزل، الأرقام اللي فيه (كتب X من Y) بتتحدّث في الحالتين.
 *
 * بيرجّع { note, confirm } لو الطابور مستني الملخص، عشان نقول للشخص هيتنشر إمتى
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
 * رسالة الطابور بتاعة شخص واحد: أول مرة postMessage (ولو threadTs موجود تبقى رد في الـ thread)،
 * وبعد كده update لنفس الرسالة (بالـ ts المحفوظ في الطابور)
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
      // لو حد مسح الرسالة القديمة من الـ channel، نبعت واحدة جديدة
      if (slackErrorCode(err) !== "message_not_found") throw err;
    }
  }

  const posted = await client.chat.postMessage({
    channel: team.channelId,
    ...(threadTs && { thread_ts: threadTs }), // thread_ts = الرسالة دي رد على الرسالة دي
    ...message,
  });
  await setStandupMessage(standup._id, { channel: posted.channel, ts: posted.ts });
}

// ---------------------------------------------------------------------------
// 2) الملخص
// ---------------------------------------------------------------------------

/** كل دقيقة (Utils/scheduler.js): الملخص جه ميعاده؟ بيرجّع عدد الملخصات اللي اتنشرت */
export const runReportTick = async ({ client, logger, now = new Date() }) => {
  let posted = 0;
  for (const team of await listTeams()) {
    const state = reportState(team, now);
    if (!state.due || !team.channelId || team.members.length === 0) continue;

    const report = await claimReport({ team, day: state.day });
    if (!report) continue; // اتنشر (أو اتحاول ينشر) النهارده قبل كده

    if (await postReport({ client, logger, team, day: state.day, report, now })) posted++;
  }
  return posted;
};

/** ينشر رسالة الملخص، وبعدين الطوابير ردود في الـ thread (لو الشكل thread). بيرجّع true لو اتنشر */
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
    // فشل: نسجّل السبب ومنحاولش كل دقيقة. الأدمن يقدر يعيد بـ /ourpulse report
    const reason = slackErrorCode(err) ?? err.message;
    await markReportFailed(report._id, reason);
    logger.warn(`Could not post report for ${team.key} (${day}): ${reason}`);
    return false;
  }

  // الملخص نزل خلاص. لو رد واحد فشل، الباقي يكمّل (والملخص نفسه مش هيتعاد)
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

/** يجيب أسماء وصور التيم كله واللي كتبوا، ويبني رسالة الملخص */
async function buildReportFor({ client, team, day, standups, details }) {
  const profiles = await getProfiles(client, [...team.members, ...standups.map((s) => s.userId)]);
  return buildReport({ team, day, standups, profiles, details });
}

/** يحدّث رسالة الملخص (حد كتب أو عدّل متأخر، أو الأدمن طلب) */
async function refreshReport({ client, team, report }) {
  const standups = await standupsOfDay(team, report.day);
  const message = await buildReportFor({ client, team, day: report.day, standups, details: report.details });
  await client.chat.update({ channel: report.message.channel, ts: report.message.ts, ...message });
}

// ---------------------------------------------------------------------------
// 3) /ourpulse report <team>: ينشر ملخص النهارده دلوقتي، أو يحدّثه (teamManagerOnly قبله في report.route.js)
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

  // مفيش ملخص، أو فشل قبل كده: ننشره دلوقتي
  const report = existing ?? (await claimReport({ team, day }));
  if (!report) return respond("The scheduler is posting the report right now, check the channel in a moment");

  if (await postReport({ client, logger, team, day, report })) {
    return respond(`📋 The report was posted in <#${team.channelId}>`);
  }
  const failed = await findReport(team, day);
  return respond(`I couldn't post the report (${failed?.error}). If the bot isn't in the channel: ${cmd("/invite @OurPulse")} and try again`);
};

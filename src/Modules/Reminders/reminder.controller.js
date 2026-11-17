// التذكير من أوله لآخره: مين محتاج تذكير، والبعت، والزرار، و /ourpulse remind، وقفل التذكير بعد ما يكتب
import { listTeams, findTeamById, findTeamByKey } from "../Teams/team.service.js";
import { usersWhoWrote, findTodayStandup } from "../Standup/standup.service.js";
import { buildStandupModal } from "../Standup/standup.views.js";
import {
  claimReminder,
  markReminderSent,
  markReminderFailed,
  markReminderAnswered,
  remindersByUser,
  openRemindersOf,
} from "./reminder.service.js";
import { buildReminderMessage, buildReminderAnsweredMessage } from "./reminder.views.js";
import { scheduleState, nextReminderKind } from "./reminder.schedule.js";
import { dayIn } from "../../Utils/day.js";
import { cmd, escapeMrkdwn, slackErrorCode } from "../../Utils/slackText.js";

// ---------------------------------------------------------------------------
// 1) كل دقيقة (Utils/scheduler.js): مين محتاج تذكير دلوقتي؟
// ---------------------------------------------------------------------------

/** بيرجّع عدد التذكيرات اللي اتبعتت (مفيد في الاختبارات والـ logs) */
export const runReminderTick = async ({ client, logger, now = new Date() }) => {
  const teams = await listTeams();
  let sentCount = 0;

  for (const team of teams) {
    const state = scheduleState(team, now);
    // أسرع خروج: مش يوم شغل، أو بره فترة التذكير (قبل 10:00 أو بعد 13:00)، أو مفيش أعضاء
    if (!state.active || team.members.length === 0) continue;

    const [wrote, sent] = await Promise.all([usersWhoWrote(team, state.day), remindersByUser(team, state.day)]);
    const alreadyWrote = new Set(wrote);

    for (const userId of team.members) {
      if (alreadyWrote.has(userId)) continue; // كتب خلاص: مفيش تذكير

      const times = sent.get(userId) ?? {};
      const kind = nextReminderKind({
        state,
        firstSentAt: times.first ?? times.manual, // تذكير الأدمن بيتحسب كأنه الأول
        followUpSentAt: times.followUp,
        now,
      });
      if (kind && (await sendReminder({ client, logger, team, userId, day: state.day, kind, now }))) {
        sentCount++;
      }
    }
  }
  return sentCount;
};

/** يبعت تذكير واحد. بيرجّع true لو اتبعت فعلاً */
export const sendReminder = async ({ client, logger, team, userId, day, kind, sentBy = null, now = new Date() }) => {
  // 1) نحجز الأول. لو اتحجز قبل كده (tick تاني، أو restart، أو نسخة تانية من البوت) نقف
  const reminder = await claimReminder({ team, userId, day, kind, sentBy, now });
  if (!reminder) return false;

  // 2) نبعت
  try {
    const posted = await client.chat.postMessage({ channel: userId, ...buildReminderMessage({ team, day, kind }) });
    await markReminderSent(reminder._id, { channel: posted.channel, ts: posted.ts });
    logger.info(`Sent ${kind} reminder to ${userId} (${team.key}, ${day})`);
    return true;
  } catch (err) {
    // 3) فشل: نسجّل السبب ومنحاولش تاني. أحسن من إننا نحاول كل دقيقة طول اليوم
    const reason = slackErrorCode(err) ?? err.message;
    await markReminderFailed(reminder._id, reason);
    logger.warn(`Could not send ${kind} reminder to ${userId} (${team.key}): ${reason}`);
    return false;
  }
};

// ---------------------------------------------------------------------------
// 2) /ourpulse remind <team>: الأدمن أو الـ lead يفكّر التيم دلوقتي (teamManagerOnly قبله في reminder.route.js)
// ---------------------------------------------------------------------------

export const remindNow = async ({ command, args, client, respond, logger }) => {
  const team = args[0] ? await findTeamByKey(args[0]) : null;
  if (!team) {
    const teams = await listTeams();
    if (teams.length === 0) return respond(`No teams yet 🤷 Run ${cmd("npm run seed")}`);
    const options = teams.map((t) => `• ${cmd(`/ourpulse remind ${t.key}`)}`).join("\n");
    return respond(`Add the team name after the command:\n${options}`);
  }

  const name = escapeMrkdwn(team.name);
  if (team.members.length === 0) return respond(`The *${name}* team has no members yet`);

  const day = dayIn(team.timezone);
  const wrote = new Set(await usersWhoWrote(team, day));
  const missing = team.members.filter((userId) => !wrote.has(userId));
  if (missing.length === 0) return respond(`Everyone on the *${name}* team has posted today 👏`);

  const reminded = [];
  const skipped = [];
  for (const userId of missing) {
    const sent = await sendReminder({ client, logger, team, userId, day, kind: "manual", sentBy: command.user_id });
    (sent ? reminded : skipped).push(`<@${userId}>`);
  }

  const lines = [];
  if (reminded.length > 0) lines.push(`🔔 Reminded: ${reminded.join(" ")}`);
  if (skipped.length > 0) {
    lines.push(`⏭️ Not sent to: ${skipped.join(" ")}\n_(already reminded manually today, or sending failed)_`);
  }
  await respond(lines.join("\n"));
};

// ---------------------------------------------------------------------------
// 3) الزرار "✍️ اكتب الطابور"
// ---------------------------------------------------------------------------

/** داس الزرار: نفتح فورم الطابور على طول (نفس الفورم بتاع /ourpulse) */
export const onOpenStandupClick = async ({ ack, body, action, client, respond }) => {
  await ack();

  const team = await findTeamById(action.value);
  if (!team) {
    return respond({ text: "This team no longer exists 🤷", replace_original: false });
  }
  const existing = await findTodayStandup(team, body.user.id);
  // الضغطة على زرار بتدّي trigger_id، زي الأمر بالظبط (وصالح 3 ثواني برضه)
  await client.views.open({ trigger_id: body.trigger_id, view: buildStandupModal(team, existing) });
};

// ---------------------------------------------------------------------------
// 4) بعد ما كتب الطابور (standup.controller.js): نشيل الزرار من رسايل التذكير
// ---------------------------------------------------------------------------

/** بيرجّع عدد رسايل التذكير اللي اتحولت لـ ✅ */
export const closeReminders = async ({ client, logger, team, userId, day, note }) => {
  const reminders = await openRemindersOf(team, userId, day);
  let closed = 0;
  for (const reminder of reminders) {
    try {
      await client.chat.update({
        channel: reminder.message.channel,
        ts: reminder.message.ts,
        ...buildReminderAnsweredMessage({ team, day, note }),
      });
      await markReminderAnswered(reminder._id);
      closed++;
    } catch (err) {
      logger.warn(`Could not close reminder ${reminder._id}: ${slackErrorCode(err) ?? err.message}`);
    }
  }
  return closed;
};

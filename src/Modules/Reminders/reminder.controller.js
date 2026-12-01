import { listTeams, findTeamById } from "../Teams/team.service.js";
import { teamFromArgs } from "../Teams/team.controller.js";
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
import { escapeMrkdwn, slackErrorCode } from "../../Utils/slackText.js";

// Runs every minute: reminds whoever needs it now. Returns how many were sent
export const runReminderTick = async ({ client, logger, now = new Date() }) => {
  let sentCount = 0;

  for (const team of await listTeams()) {
    const state = scheduleState(team, now);
    if (!state.active || team.members.length === 0) continue;

    const [wrote, sent] = await Promise.all([usersWhoWrote(team, state.day), remindersByUser(team, state.day)]);
    const alreadyWrote = new Set(wrote);

    for (const userId of team.members) {
      if (alreadyWrote.has(userId)) continue;

      const times = sent.get(userId) ?? {};
      const kind = nextReminderKind({
        state,
        firstSentAt: times.first ?? times.manual, // a manual reminder counts as the first one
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

// Claim first, then send: if the claim fails, someone else already sent it. Returns true if sent
export const sendReminder = async ({ client, logger, team, userId, day, kind, sentBy = null, now = new Date() }) => {
  const reminder = await claimReminder({ team, userId, day, kind, sentBy, now });
  if (!reminder) return false;

  try {
    const posted = await client.chat.postMessage({ channel: userId, ...buildReminderMessage({ team, day, kind }) });
    await markReminderSent(reminder._id, { channel: posted.channel, ts: posted.ts });
    logger.info(`Sent ${kind} reminder to ${userId} (${team.key}, ${day})`);
    return true;
  } catch (err) {
    // Saved as failed and not retried, instead of failing again every minute
    const reason = slackErrorCode(err) ?? err.message;
    await markReminderFailed(reminder._id, reason);
    logger.warn(`Could not send ${kind} reminder to ${userId} (${team.key}): ${reason}`);
    return false;
  }
};

// /ourpulse remind <team>: reminds everyone who hasn't written yet, right now
export const remindNow = async ({ command, args, client, respond, logger }) => {
  const team = await teamFromArgs({ args, respond }, "remind");
  if (!team) return;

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

// The "✍️ Write standup" button, in the reminder and on the Home tab
export const onOpenStandupClick = async ({ ack, body, action, client, respond }) => {
  await ack();

  const team = await findTeamById(action.value);
  if (!team) {
    return respond({ text: "This team no longer exists 🤷", replace_original: false });
  }
  const existing = await findTodayStandup(team, body.user.id);
  await client.views.open({ trigger_id: body.trigger_id, view: buildStandupModal(team, existing) });
};

// After they write: their reminder messages lose the button and show ✅. Returns how many were closed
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

// Reminders end to end: who needs a reminder, sending it, the button, /ourpulse remind, and closing the reminder after they write
import { listTeams, findTeamById, findTeamByKey } from "../Teams/team.service.js";
import { usersWhoWrote, findTodayStandup } from "../Standup/standup.service.js";
import { buildStandupModal } from "../Standup/standup.views.js";
import {
  claimReminder,
  markReminderSent,
  markReminderFailed,
  markReminderAnswered,
  markReminderOff,
  remindersByUser,
  openRemindersOf,
} from "./reminder.service.js";
import { buildReminderMessage, buildReminderAnsweredMessage, buildReminderOffMessage } from "./reminder.views.js";
import { offUsersOn } from "../TimeOff/timeoff.service.js";
import { scheduleState, nextReminderKind } from "./reminder.schedule.js";
import { dayIn } from "../../Utils/day.js";
import { cmd, escapeMrkdwn, slackErrorCode } from "../../Utils/slackText.js";

// --- 1) Every minute (Utils/scheduler.js): who needs a reminder now? ---

/** Returns how many reminders were sent (useful in tests and logs) */
export const runReminderTick = async ({ client, logger, now = new Date() }) => {
  const teams = await listTeams();
  let sentCount = 0;

  for (const team of teams) {
    const state = scheduleState(team, now);
    // Quickest exit: not a workday, outside the reminder window (before 10:00 or after 13:00), or no members
    if (!state.active || team.members.length === 0) continue;

    const [wrote, sent, off] = await Promise.all([
      usersWhoWrote(team, state.day),
      remindersByUser(team, state.day),
      offUsersOn(team.members, state.day),
    ]);
    const alreadyWrote = new Set(wrote);

    for (const userId of team.members) {
      if (alreadyWrote.has(userId) || off.has(userId)) continue; // already wrote it, or off today: no reminder

      const times = sent.get(userId) ?? {};
      const kind = nextReminderKind({
        state,
        firstSentAt: times.first ?? times.manual, // an admin's reminder counts as the first one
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

/** Sends one reminder. Returns true if it was actually sent */
export const sendReminder = async ({ client, logger, team, userId, day, kind, sentBy = null, now = new Date() }) => {
  // 1) Claim it first. If it was already claimed (another tick, a restart, or another copy of the bot), stop
  const reminder = await claimReminder({ team, userId, day, kind, sentBy, now });
  if (!reminder) return false;

  // 2) Send
  try {
    const posted = await client.chat.postMessage({ channel: userId, ...buildReminderMessage({ team, day, kind }) });
    await markReminderSent(reminder._id, { channel: posted.channel, ts: posted.ts });
    logger.info(`Sent ${kind} reminder to ${userId} (${team.key}, ${day})`);
    return true;
  } catch (err) {
    // 3) Failed: record the reason and don't retry. Better than trying every minute all day
    const reason = slackErrorCode(err) ?? err.message;
    await markReminderFailed(reminder._id, reason);
    logger.warn(`Could not send ${kind} reminder to ${userId} (${team.key}): ${reason}`);
    return false;
  }
};

// --- 2) /ourpulse remind <team>: an admin or the lead reminds the team now (teamManagerOnly runs first) ---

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
  const [wroteList, off] = await Promise.all([usersWhoWrote(team, day), offUsersOn(team.members, day)]);
  const wrote = new Set(wroteList);
  const notWritten = team.members.filter((userId) => !wrote.has(userId));
  const missing = notWritten.filter((userId) => !off.has(userId));
  const offLine = off.size > 0 ? `\n🏖️ Off today: ${[...off].map((id) => `<@${id}>`).join(" ")}` : "";
  if (missing.length === 0) return respond(`Everyone on the *${name}* team has posted today 👏${offLine}`);

  const reminded = [];
  const skipped = [];
  for (const userId of missing) {
    const sent = await sendReminder({ client, logger, team, userId, day, kind: "manual", sentBy: command.user_id });
    (sent ? reminded : skipped).push(`<@${userId}>`);
  }

  const lines = [];
  if (reminded.length > 0) lines.push(`🔔 Reminded: ${reminded.join(" ")}`);
  if (offLine) lines.push(offLine.trim());
  if (skipped.length > 0) {
    lines.push(`⏭️ Not sent to: ${skipped.join(" ")}\n_(already reminded manually today, or sending failed)_`);
  }
  await respond(lines.join("\n"));
};

// --- 3) The "✍️ Write standup" button ---

/** The button was clicked: open the standup form right away (the same form as /ourpulse) */
export const onOpenStandupClick = async ({ ack, body, action, client, respond }) => {
  await ack();

  const team = await findTeamById(action.value);
  if (!team) {
    return respond({ text: "This team no longer exists 🤷", replace_original: false });
  }
  const existing = await findTodayStandup(team, body.user.id);
  // A button click gives a trigger_id, just like a command (also valid for 3 seconds)
  await client.views.open({ trigger_id: body.trigger_id, view: buildStandupModal(team, existing) });
};

// --- 4) After they write the standup (standup.controller.js): remove the button from the reminder messages ---

/** Returns how many reminder messages were closed: ✅ after writing, or 🏖️ when off (step 6) */
export const closeReminders = async ({ client, logger, team, userId, day, note, off = false }) => {
  const reminders = await openRemindersOf(team, userId, day);
  const message = off ? buildReminderOffMessage({ day }) : buildReminderAnsweredMessage({ team, day, note });
  let closed = 0;
  for (const reminder of reminders) {
    try {
      await client.chat.update({ channel: reminder.message.channel, ts: reminder.message.ts, ...message });
      await (off ? markReminderOff(reminder._id) : markReminderAnswered(reminder._id));
      closed++;
    } catch (err) {
      logger.warn(`Could not close reminder ${reminder._id}: ${slackErrorCode(err) ?? err.message}`);
    }
  }
  return closed;
};

// Schedule math: plain functions (no database, no Slack), so they're easy to test at any time we pick
import { DEFAULT_SCHEDULE } from "../../config/defaults.js";
import { dayIn, localTime, WEEKDAY_NAMES } from "../../Utils/day.js";

// If the bot was down at reminder time: send it late, but only up to two hours. After that it's pointless
export const MAX_LATE_MINUTES = 120;

/** The team's schedule. An old team without a schedule → the default (schema-on-read, lesson 25) */
export function scheduleOf(team) {
  return { ...DEFAULT_SCHEDULE, ...(team.schedule ?? {}) };
}

/** "10:30" → 630 (minutes since midnight) */
export function toMinutes(hhmm) {
  const [hours, minutes] = hhmm.split(":").map(Number);
  return hours * 60 + minutes;
}

/**
 * Where is the team in its schedule right now?
 * - day: "today" in the team's timezone
 * - workday: is today a workday with reminders on?
 * - sinceStart: minutes since the first reminder time (negative = not yet)
 * - active: are we inside the window when any reminder can be sent? (from the set time to the latest possible second reminder)
 */
export function scheduleState(team, now = new Date()) {
  const schedule = scheduleOf(team);
  const { weekday, minutes } = localTime(team.timezone, now);
  const workday = schedule.enabled && schedule.days.includes(weekday);
  const sinceStart = minutes - toMinutes(schedule.time);
  // The last minute anything can be sent: 10:00 + 60 + 120 = 13:00. After that there's no need to ask the database
  const windowEnd = schedule.followUpAfterMinutes + MAX_LATE_MINUTES;
  return {
    day: dayIn(team.timezone, now),
    schedule,
    workday,
    sinceStart,
    active: workday && sinceStart >= 0 && sinceStart < windowEnd,
  };
}

/**
 * Which reminder should this person get now? "first", "followUp" or null.
 * firstSentAt and followUpSentAt = when each was sent to them today (or undefined)
 */
export function nextReminderKind({ state, firstSentAt, followUpSentAt, now = new Date() }) {
  const { workday, sinceStart, schedule } = state;
  if (!workday || sinceStart < 0) return null;

  // 1) First reminder: from the set time, up to two hours after it
  if (!firstSentAt) {
    return sinceStart < MAX_LATE_MINUTES ? "first" : null;
  }

  // 2) Second reminder: followUpAfterMinutes after the **actual** first reminder
  //    (not after the set time: if the first one was late because of a restart, the second won't follow right behind it)
  const wait = schedule.followUpAfterMinutes;
  if (wait > 0 && !followUpSentAt) {
    const waitedEnough = now - firstSentAt >= wait * 60_000;
    const stillUseful = sinceStart < wait + MAX_LATE_MINUTES;
    if (waitedEnough && stillUseful) return "followUp";
  }

  return null;
}

/** "Sunday to Thursday at 10:00 · follow-up after 60 min" */
export function describeSchedule(schedule) {
  if (!schedule.enabled || schedule.days.length === 0) return "Reminders off";

  const days = [...schedule.days].sort((a, b) => a - b);
  const consecutive = days.every((day, i) => i === 0 || day === days[i - 1] + 1);
  let daysText;
  if (days.length === 7) daysText = "Every day";
  else if (consecutive && days.length >= 3) daysText = `${WEEKDAY_NAMES[days[0]]} to ${WEEKDAY_NAMES[days.at(-1)]}`;
  else daysText = days.map((day) => WEEKDAY_NAMES[day]).join(", ");

  const followUp = schedule.followUpAfterMinutes > 0 ? ` · follow-up after ${schedule.followUpAfterMinutes} min` : "";
  return `${daysText} at ${schedule.time}${followUp}`;
}

// Plain functions with no database or Slack, so tests can try any time
import { DEFAULT_SCHEDULE } from "../../config/defaults.js";
import { dayIn, localTime, WEEKDAY_NAMES } from "../../Utils/day.js";

// If the bot was down at reminder time, it still sends up to 2 hours late. Later than that is pointless
export const MAX_LATE_MINUTES = 120;

export function scheduleOf(team) {
  return { ...DEFAULT_SCHEDULE, ...(team.schedule ?? {}) };
}

// "10:30" → 630
export function toMinutes(hhmm) {
  const [hours, minutes] = hhmm.split(":").map(Number);
  return hours * 60 + minutes;
}

// sinceStart = minutes since the first reminder time (negative = not yet).
// active = a reminder can still go out now (10:00 + 60 + 120 → until 13:00)
export function scheduleState(team, now = new Date()) {
  const schedule = scheduleOf(team);
  const { weekday, minutes } = localTime(team.timezone, now);
  const workday = schedule.enabled && schedule.days.includes(weekday);
  const sinceStart = minutes - toMinutes(schedule.time);
  const windowEnd = schedule.followUpAfterMinutes + MAX_LATE_MINUTES;
  return {
    day: dayIn(team.timezone, now),
    schedule,
    workday,
    sinceStart,
    active: workday && sinceStart >= 0 && sinceStart < windowEnd,
  };
}

// "first", "followUp" or null
export function nextReminderKind({ state, firstSentAt, followUpSentAt, now = new Date() }) {
  const { workday, sinceStart, schedule } = state;
  if (!workday || sinceStart < 0) return null;

  if (!firstSentAt) return sinceStart < MAX_LATE_MINUTES ? "first" : null;

  // Counted from when the first one was actually sent, so a late first isn't followed right away
  const wait = schedule.followUpAfterMinutes;
  if (wait > 0 && !followUpSentAt) {
    const waitedEnough = now - firstSentAt >= wait * 60_000;
    const stillUseful = sinceStart < wait + MAX_LATE_MINUTES;
    if (waitedEnough && stillUseful) return "followUp";
  }

  return null;
}

// "Sunday to Thursday at 10:00 · follow-up after 60 min"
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

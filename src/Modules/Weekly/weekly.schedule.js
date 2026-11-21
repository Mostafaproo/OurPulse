// Weekly summary timing (step 6): plain functions (no database, no Slack), like report.schedule.js
import { DEFAULT_WEEKLY } from "../../config/defaults.js";
import { dayIn, localTime, WEEKDAY_NAMES } from "../../Utils/day.js";
import { toMinutes, MAX_LATE_MINUTES } from "../Reminders/reminder.schedule.js";
import { reportOf } from "../Reports/report.schedule.js";

/** The team's weekly settings. An old team without them → the default (schema-on-read) */
export function weeklyOf(team) {
  return { ...DEFAULT_WEEKLY, ...(team.weekly ?? {}) };
}

/** Is the summary due? Its day, from its time, up to two hours late (if the bot was down), like the daily report */
export function weeklyState(team, now = new Date()) {
  const weekly = weeklyOf(team);
  const { weekday, minutes } = localTime(team.timezone, now);
  const since = minutes - toMinutes(weekly.time);
  return {
    day: dayIn(team.timezone, now),
    weekly,
    due: weekly.enabled && weekday === weekly.day && since >= 0 && since < MAX_LATE_MINUTES,
  };
}

/** Is today's daily report time over? Then a missing standup today counts as missed in the summary */
export function isPastReportTime(team, now = new Date()) {
  return localTime(team.timezone, now).minutes >= toMinutes(reportOf(team).time);
}

/** "Weekly summary on Thursday at 15:00" */
export function describeWeekly(weekly) {
  return weekly.enabled ? `Weekly summary on ${WEEKDAY_NAMES[weekly.day]} at ${weekly.time}` : "Weekly summary off";
}

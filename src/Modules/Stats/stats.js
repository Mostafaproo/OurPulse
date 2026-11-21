// Streaks and "how many did they write": plain functions (no database, no Slack), so any day can be tested
import { addDays, weekdayOf } from "../../Utils/day.js";

/** The workdays from `from` to `to` (both included), oldest first. workdays = the team's schedule.days (0 = Sunday) */
export function workdaysBetween(from, to, workdays) {
  const days = [];
  // "YYYY-MM-DD" strings sort like dates, so <= works on them
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (workdays.includes(weekdayOf(day))) days.push(day);
  }
  return days;
}

/** Workdays in a row with a standup, going back from today. Today counts once it's written (the day isn't over yet),
 * and a day off is skipped: it doesn't add to the streak, and it doesn't break it. wrote and off are Sets of days */
export function streakOf({ today, workdays, wrote, off, maxDays = 120 }) {
  let streak = 0;
  for (let i = 0; i < maxDays; i++) {
    const day = addDays(today, -i);
    if (!workdays.includes(weekdayOf(day))) continue;
    if (wrote.has(day)) streak++;
    else if (off.has(day) || day === today) continue;
    else break;
  }
  return streak;
}

/** Out of `days`, how many they wrote → { wrote, expected, off }. A day off isn't expected. Today is expected only with
 * countToday (the weekly summary, posted late in the day); otherwise only once they've written it */
export function participation({ days, wrote, off, today, countToday = false }) {
  let wroteCount = 0;
  let expected = 0;
  let offCount = 0;
  for (const day of days) {
    if (wrote.has(day)) {
      wroteCount++;
      expected++;
    } else if (off.has(day)) {
      offCount++;
    } else if (day !== today || countToday) {
      expected++;
    }
  }
  return { wrote: wroteCount, expected, off: offCount };
}

/** A whole percent, or null when nothing was expected (0 of 0 isn't 0%) */
export const percent = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : null);

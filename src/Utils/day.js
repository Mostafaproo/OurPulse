// "Today" and the time in the team's timezone, not the server's and not UTC

/** The day in a timezone, as "2026-11-16" (en-CA formats it year-month-day) */
export function dayIn(timeZone, date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** "Monday, November 16" from "2026-11-16" */
export function dayLabel(day) {
  // Noon UTC: this way the date can never slip to the day before or after
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00Z`));
}

/** "2026-11-16" + 3 → "2026-11-19" (negative goes back). Day math on the text, at noon UTC, so no timezone can shift it */
export function addDays(day, count) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** The weekday of "2026-11-16" (0 = Sunday, like Date.getDay()) */
export const weekdayOf = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();

/** "Nov 16" from "2026-11-16" (short, for lists and ranges) */
export function shortDayLabel(day) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
}

const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Full day names. Same order as Date.getDay(): 0 = Sunday */
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Weekday (0 = Sunday) and minutes since midnight in a timezone, e.g. Monday 10:30 in Cairo → { weekday: 1, minutes: 630 } */
export function localTime(timeZone, date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23", // midnight = "00" (without it you may get "24")
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return {
    weekday: WEEKDAYS_EN.indexOf(parts.weekday),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** Is this a real timezone name? ("Africa/Cairo" yes, "Cairo" no) */
export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

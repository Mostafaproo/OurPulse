import { DEFAULT_REPORT } from "../../config/defaults.js";
import { dayIn, localTime } from "../../Utils/day.js";
import { scheduleOf, toMinutes, MAX_LATE_MINUTES } from "../Reminders/reminder.schedule.js";

export function reportOf(team) {
  return { ...DEFAULT_REPORT, ...(team.report ?? {}) };
}

// Due on a workday from the report time, up to 2 hours late (like reminders)
export function reportState(team, now = new Date()) {
  const report = reportOf(team);
  const { weekday, minutes } = localTime(team.timezone, now);
  const sinceReport = minutes - toMinutes(report.time);
  const workday = scheduleOf(team).days.includes(weekday);
  return {
    day: dayIn(team.timezone, now),
    report,
    due: report.enabled && workday && sinceReport >= 0 && sinceReport < MAX_LATE_MINUTES,
  };
}

const STYLE_LABELS = {
  thread: "standups in a thread",
  byPerson: "grouped by person",
  byQuestion: "grouped by question",
};

// "Report at 12:00 · standups in a thread"
export function describeReport(report) {
  if (!report.enabled) return "Report off";
  if (report.mode === "async") return `Each standup posted right away · report at ${report.time}`;
  return `Report at ${report.time} · ${STYLE_LABELS[report.style]}`;
}

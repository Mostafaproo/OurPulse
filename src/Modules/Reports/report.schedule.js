// مواعيد الملخص: functions عادية (من غير database ولا Slack)، فسهل نختبرها بأي وقت نختاره
import { DEFAULT_REPORT } from "../../config/defaults.js";
import { dayIn, localTime } from "../../Utils/day.js";
import { scheduleOf, toMinutes, MAX_LATE_MINUTES } from "../Reminders/reminder.schedule.js";

/** إعدادات الملخص بتاعة التيم. تيم قديم ملوش report ← الافتراضي (schema-on-read) */
export function reportOf(team) {
  return { ...DEFAULT_REPORT, ...(team.report ?? {}) };
}

/**
 * الملخص المفروض يتنشر دلوقتي؟
 * يوم شغل (نفس أيام التذكير)، والساعة عدّت ميعاد الملخص بأقل من ساعتين
 * (لو البوت كان واقف وقت الملخص، ينشره أول ما يرجع، زي التذكير بالظبط)
 */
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

/** "Report at 12:00 · standups in a thread" */
export function describeReport(report) {
  if (!report.enabled) return "Report off";
  if (report.mode === "async") return `Each standup posted right away · report at ${report.time}`;
  return `Report at ${report.time} · ${STYLE_LABELS[report.style]}`;
}

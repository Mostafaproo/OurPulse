// حسابات المواعيد: functions عادية (من غير database ولا Slack)، فسهل نختبرها بأي وقت نختاره
import { DEFAULT_SCHEDULE } from "../../config/defaults.js";
import { dayIn, localTime, WEEKDAY_NAMES } from "../../Utils/day.js";

// لو البوت كان واقف وقت التذكير: يبعته متأخر لحد ساعتين بس. بعد كده ملوش لازمة
export const MAX_LATE_MINUTES = 120;

/** مواعيد التيم. تيم قديم ملوش schedule ← الافتراضي (schema-on-read، الدرس 25) */
export function scheduleOf(team) {
  return { ...DEFAULT_SCHEDULE, ...(team.schedule ?? {}) };
}

/** "10:30" ← 630 (دقيقة من نص الليل) */
export function toMinutes(hhmm) {
  const [hours, minutes] = hhmm.split(":").map(Number);
  return hours * 60 + minutes;
}

/**
 * التيم فين دلوقتي من مواعيده؟
 * - day: "النهارده" بتوقيت التيم
 * - workday: النهارده يوم شغل والتذكير شغال؟
 * - sinceStart: عدّى كام دقيقة على ميعاد التذكير الأول (بالسالب = لسه مجاش)
 * - active: إحنا جوه الفترة اللي ممكن يتبعت فيها أي تذكير؟ (من الميعاد لحد آخر تذكير تاني ممكن)
 */
export function scheduleState(team, now = new Date()) {
  const schedule = scheduleOf(team);
  const { weekday, minutes } = localTime(team.timezone, now);
  const workday = schedule.enabled && schedule.days.includes(weekday);
  const sinceStart = minutes - toMinutes(schedule.time);
  // آخر دقيقة ممكن يتبعت فيها حاجة: 10:00 + 60 + 120 = 13:00. بعدها مفيش لازمة نسأل الـ database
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
 * أنهي تذكير المفروض يروح للشخص ده دلوقتي؟ "first" أو "followUp" أو null.
 * firstSentAt و followUpSentAt = إمتى اتبعتوله النهارده (أو undefined)
 */
export function nextReminderKind({ state, firstSentAt, followUpSentAt, now = new Date() }) {
  const { workday, sinceStart, schedule } = state;
  if (!workday || sinceStart < 0) return null;

  // 1) التذكير الأول: من الميعاد، ولحد ساعتين بعده
  if (!firstSentAt) {
    return sinceStart < MAX_LATE_MINUTES ? "first" : null;
  }

  // 2) التذكير التاني: بعد followUpAfterMinutes من التذكير الأول **الفعلي**
  //    (مش من الميعاد: لو الأول اتأخر بسبب restart، التاني ميجيش وراه على طول)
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

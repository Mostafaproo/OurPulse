// "النهارده" والساعة بتوقيت التيم، مش بتوقيت السيرفر ولا UTC

/**
 * اليوم بتوقيت timezone معين، بالشكل "2026-11-16".
 * en-CA بيطلّع التاريخ بالترتيب ده بالظبط (سنة-شهر-يوم)
 */
export function dayIn(timeZone, date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** "Monday, November 16" من "2026-11-16" */
export function dayLabel(day) {
  // الساعة 12 الضهر UTC: كده التاريخ مستحيل يتزحلق ليوم قبله أو بعده
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00Z`));
}

const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** أسماء الأيام كاملة. الترتيب زي Date.getDay(): 0 = الأحد */
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * اليوم من الأسبوع (0 = الأحد) والدقايق من نص الليل، بتوقيت timezone معين.
 * مثلاً الاثنين 10:30 في القاهرة ← { weekday: 1, minutes: 630 }
 */
export function localTime(timeZone, date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23", // نص الليل = "00" (من غيره ممكن يطلع "24")
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return {
    weekday: WEEKDAYS_EN.indexOf(parts.weekday),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** هل الاسم ده timezone حقيقي؟ ("Africa/Cairo" أيوه، "Cairo" لأ) */
export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

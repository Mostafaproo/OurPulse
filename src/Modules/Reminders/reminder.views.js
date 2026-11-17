// شكل رسايل التذكير الخاصة (Block Kit)
import { plain, mrkdwn, escapeMrkdwn } from "../../Utils/slackText.js";
import { dayLabel } from "../../Utils/day.js";

// action_id بتاع الزرار: router.action(OPEN_STANDUP_ACTION) بيمسكه
export const OPEN_STANDUP_ACTION = "ourpulse_open_standup";

const INTROS = {
  first: (team) => `Good morning 👋 Time for today's *${team}* standup`,
  followUp: (team) => `Still waiting for your *${team}* standup 🙂`,
  manual: (team) => `🔔 A reminder about today's *${team}* standup`,
};

/** رسالة التذكير: كلمتين + التاريخ + زرار يفتح الفورم */
export function buildReminderMessage({ team, day, kind }) {
  const intro = INTROS[kind](escapeMrkdwn(team.name));
  return {
    text: intro.replaceAll("*", ""), // للإشعار (من غير نجوم الـ bold)
    blocks: [
      { type: "section", text: mrkdwn(intro) },
      { type: "context", elements: [mrkdwn(dayLabel(day))] },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            action_id: OPEN_STANDUP_ACTION,
            value: String(team._id), // بيرجعلنا لما يدوس: كده نعرف أنهي تيم
            style: "primary",
            text: plain("✍️ Write standup"),
          },
        ],
      },
    ],
  };
}

/** نفس الرسالة بعد ما كتب الطابور: من غير زرار. note = سطر زيادة (زي "هيتنشر مع ملخص الساعة 12:00") */
export function buildReminderAnsweredMessage({ team, day, note }) {
  const text = `✅ You posted today's *${escapeMrkdwn(team.name)}* standup. Thanks!${note ? `\n${note}` : ""}`;
  return {
    text: text.replaceAll("*", ""),
    blocks: [
      { type: "section", text: mrkdwn(text) },
      { type: "context", elements: [mrkdwn(dayLabel(day))] },
    ],
  };
}

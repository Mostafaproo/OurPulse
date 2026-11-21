// What the private reminder messages look like (Block Kit)
import { plain, mrkdwn, escapeMrkdwn } from "../../Utils/slackText.js";
import { dayLabel } from "../../Utils/day.js";

// The buttons' action_ids: router.action(...) handles them
export const OPEN_STANDUP_ACTION = "ourpulse_open_standup";
export const OFF_TODAY_ACTION = "ourpulse_off_today"; // step 6: TimeOff/timeoff.route.js
export const NOT_OFF_ACTION = "ourpulse_not_off";

const INTROS = {
  first: (team) => `Good morning 👋 Time for today's *${team}* standup`,
  followUp: (team) => `Still waiting for your *${team}* standup 🙂`,
  manual: (team) => `🔔 A reminder about today's *${team}* standup`,
};

/** The reminder message: a short line + the date + a button that opens the form */
export function buildReminderMessage({ team, day, kind }) {
  const intro = INTROS[kind](escapeMrkdwn(team.name));
  return {
    text: intro.replaceAll("*", ""), // for the notification (without the bold asterisks)
    blocks: [
      { type: "section", text: mrkdwn(intro) },
      { type: "context", elements: [mrkdwn(dayLabel(day))] },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            action_id: OPEN_STANDUP_ACTION,
            value: String(team._id), // comes back to us on click: that's how we know which team
            style: "primary",
            text: plain("✍️ Write standup"),
          },
          {
            type: "button",
            action_id: OFF_TODAY_ACTION,
            value: String(team._id), // the team's timezone decides which day "today" is
            text: plain("🏖️ Off today"),
          },
        ],
      },
    ],
  };
}

/** The same message after they took the day off: no buttons, no more reminders today */
export function buildReminderOffMessage({ day }) {
  const text = "🏖️ Enjoy your day off! No more reminders today, in any team.\n_Changed your mind? Just write your standup._";
  return {
    text: "Enjoy your day off! No more reminders today.",
    blocks: [
      { type: "section", text: mrkdwn(text) },
      { type: "context", elements: [mrkdwn(dayLabel(day))] },
    ],
  };
}

/** The same message after they wrote the standup: no button. note = an extra line (like "posted with the 12:00 report") */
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

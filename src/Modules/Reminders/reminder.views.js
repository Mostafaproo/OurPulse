// What the private reminder messages look like (Block Kit)
import { plain, mrkdwn, escapeMrkdwn } from "../../Utils/slackText.js";
import { dayLabel } from "../../Utils/day.js";

// The button's action_id: router.action(OPEN_STANDUP_ACTION) handles it
export const OPEN_STANDUP_ACTION = "ourpulse_open_standup";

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
        ],
      },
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

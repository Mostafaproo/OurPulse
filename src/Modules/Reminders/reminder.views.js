import { plain, mrkdwn, escapeMrkdwn } from "../../Utils/slackText.js";
import { dayLabel } from "../../Utils/day.js";

export const OPEN_STANDUP_ACTION = "ourpulse_open_standup";

const INTROS = {
  first: (team) => `Good morning 👋 Time for today's *${team}* standup`,
  followUp: (team) => `Still waiting for your *${team}* standup 🙂`,
  manual: (team) => `🔔 A reminder about today's *${team}* standup`,
};

export function buildReminderMessage({ team, day, kind }) {
  const intro = INTROS[kind](escapeMrkdwn(team.name));
  return {
    text: intro.replaceAll("*", ""), // notifications show plain text
    blocks: [
      { type: "section", text: mrkdwn(intro) },
      { type: "context", elements: [mrkdwn(dayLabel(day))] },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            action_id: OPEN_STANDUP_ACTION,
            value: String(team._id), // sent back on click, so we know the team
            style: "primary",
            text: plain("✍️ Write standup"),
          },
        ],
      },
    ],
  };
}

// The same message once they've written, without the button. note = an extra line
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

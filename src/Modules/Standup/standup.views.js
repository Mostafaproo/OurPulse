import { plain, mrkdwn, escapeMrkdwn, limitText, SECTION_TEXT_MAX } from "../../Utils/slackText.js";
import { dayIn, dayLabel } from "../../Utils/day.js";

export const VIEW_IDS = Object.freeze({
  pickTeam: "ourpulse_pick_team",
  standup: "ourpulse_standup",
});

export const TEAM_BLOCK = "team";
const SELECT_ACTION = "value";
const ANSWER_ACTION = "answer";

// --- Forms ---

export function buildPickTeamModal(teams, intro) {
  return {
    type: "modal",
    callback_id: VIEW_IDS.pickTeam,
    title: plain("Daily standup"),
    submit: plain("Next"),
    close: plain("Cancel"),
    blocks: [
      { type: "section", text: mrkdwn(intro) },
      {
        type: "input",
        block_id: TEAM_BLOCK,
        label: plain("Team"),
        element: {
          type: "static_select",
          action_id: SELECT_ACTION,
          placeholder: plain("Choose a team"),
          options: teams.map((team) => ({ text: plain(team.name), value: String(team._id) })),
        },
      },
    ],
  };
}

export function readPickedTeamId(view) {
  return view.state.values[TEAM_BLOCK]?.[SELECT_ACTION]?.selected_option?.value;
}

// One field per team question, filled with today's answers if they already wrote it
export function buildStandupModal(team, existing, now = new Date()) {
  const previous = new Map((existing?.answers ?? []).map((a) => [a.questionKey, a.text]));
  const header = `*${escapeMrkdwn(team.name)}* team · ${dayLabel(dayIn(team.timezone, now))}`;

  return {
    type: "modal",
    callback_id: VIEW_IDS.standup,
    private_metadata: JSON.stringify({ teamId: String(team._id) }), // hidden, and sent back to us on submit
    title: plain(existing ? "Edit standup" : "Daily standup"),
    submit: plain(existing ? "Save changes" : "Send"),
    close: plain("Cancel"),
    blocks: [
      {
        type: "context",
        elements: [mrkdwn(existing ? `${header} · You already wrote it today, you can edit it` : header)],
      },
      ...team.questions.map((question) => ({
        type: "input",
        block_id: question.key,
        optional: Boolean(question.optional),
        label: plain(question.label),
        element: {
          type: "plain_text_input",
          action_id: ANSWER_ACTION,
          multiline: true,
          max_length: 3000,
          ...(question.placeholder && { placeholder: plain(question.placeholder) }),
          ...(previous.get(question.key) && { initial_value: previous.get(question.key) }),
        },
      })),
    ],
  };
}

// → { answers ready to save, errors for empty required fields }
export function readStandupAnswers(view, team) {
  const values = view.state.values;
  const answers = [];
  const errors = {};

  for (const question of team.questions) {
    if (!values[question.key]) continue; // added to the team after this form was opened

    const text = (values[question.key][ANSWER_ACTION]?.value ?? "").trim();
    if (!text && !question.optional) {
      errors[question.key] = "Please write something here 🙏";
    }
    answers.push({ questionKey: question.key, question: question.label, text });
  }

  return { answers, errors };
}

// --- The standup message in the channel ---

// The author's avatar and name, then their answers. Also used by the byPerson report
export function standupBlocks({ team, standup, author, withTeam = true }) {
  const highlightKeys = new Set(team.questions.filter((q) => q.highlight).map((q) => q.key));
  const title = withTeam
    ? `*${escapeMrkdwn(author.name)}* · *${escapeMrkdwn(team.name)}* standup`
    : `*${escapeMrkdwn(author.name)}*`;

  const header = {
    type: "context",
    elements: [
      ...(author.avatarUrl ? [{ type: "image", image_url: author.avatarUrl, alt_text: author.name }] : []),
      mrkdwn(title),
    ],
  };

  const answerBlocks = standup.answers
    .filter((answer) => answer.text) // skip empty answers, like "no blockers"
    .map((answer) => {
      const icon = highlightKeys.has(answer.questionKey) ? "⚠️ " : "";
      const text = `*${icon}${escapeMrkdwn(answer.question)}*\n${escapeMrkdwn(answer.text)}`;
      return { type: "section", text: mrkdwn(limitText(text, SECTION_TEXT_MAX)) };
    });

  return [header, ...answerBlocks];
}

export function buildStandupMessage({ team, standup, author, edited = false }) {
  const footer = {
    type: "context",
    elements: [mrkdwn(`${dayLabel(standup.day)}${edited ? " · ✏️ edited" : ""}`)],
  };

  return {
    text: `${author.name} posted the ${team.name} standup`, // shown in notifications
    blocks: [...standupBlocks({ team, standup, author }), footer],
  };
}

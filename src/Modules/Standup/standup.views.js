// What the standup looks like in Slack (Block Kit): the forms, reading what was entered, and the channel message.
// All plain functions: they take data and return objects, with no Slack and no database, so they're easy to test
import { plain, mrkdwn, escapeMrkdwn, limitText } from "../../Utils/slackText.js";
import { dayIn, dayLabel } from "../../Utils/day.js";

// callback_id: how the route knows which form was submitted (router.view)
export const VIEW_IDS = Object.freeze({
  pickTeam: "ourpulse_pick_team",
  standup: "ourpulse_standup",
});

export const TEAM_BLOCK = "team";
const SELECT_ACTION = "value";
const ANSWER_ACTION = "answer";

// Max text length of a section block in Slack
const SECTION_TEXT_MAX = 3000;

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------

/** The "pick a team" form */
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

/** The ID of the team picked in the "pick a team" form */
export function readPickedTeamId(view) {
  return view.state.values[TEAM_BLOCK]?.[SELECT_ACTION]?.selected_option?.value;
}

/**
 * The standup form: a field for each of the team's questions.
 * If the person already wrote today's standup (existing), the fields are filled with their answers so they can edit them
 */
export function buildStandupModal(team, existing, now = new Date()) {
  const previous = new Map((existing?.answers ?? []).map((a) => [a.questionKey, a.text]));
  const header = `*${escapeMrkdwn(team.name)}* team · ${dayLabel(dayIn(team.timezone, now))}`;

  return {
    type: "modal",
    callback_id: VIEW_IDS.standup,
    // private_metadata = a place to keep anything we need at submit time (the user doesn't see it)
    private_metadata: JSON.stringify({ teamId: String(team._id) }),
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
        block_id: question.key, // each question's block_id is its key
        optional: Boolean(question.optional), // undefined → an explicit false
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

/**
 * Reads the answers from the form after submit, and returns:
 * - answers: ready to save
 * - errors: { block_id: "message" } if a required field is empty (or only spaces)
 */
export function readStandupAnswers(view, team) {
  const values = view.state.values;
  const answers = [];
  const errors = {};

  for (const question of team.questions) {
    // If the question was added to the team after the form opened, it has no field: skip it
    if (!values[question.key]) continue;

    const text = (values[question.key][ANSWER_ACTION]?.value ?? "").trim();
    if (!text && !question.optional) {
      errors[question.key] = "Please write something here 🙏";
    }
    answers.push({ questionKey: question.key, question: question.label, text });
  }

  return { answers, errors };
}

// ---------------------------------------------------------------------------
// The standup message in the channel
// ---------------------------------------------------------------------------

/**
 * The author's avatar and name + their answers. Used in the standup message and in the report (byPerson)
 * author = { name, avatarUrl } (from users.info)
 */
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

  // Empty answers (like "blocking you?" when there's nothing) aren't shown
  const answerBlocks = standup.answers
    .filter((answer) => answer.text)
    .map((answer) => {
      const icon = highlightKeys.has(answer.questionKey) ? "⚠️ " : "";
      const text = `*${icon}${escapeMrkdwn(answer.question)}*\n${escapeMrkdwn(answer.text)}`;
      return { type: "section", text: mrkdwn(limitText(text, SECTION_TEXT_MAX)) };
    });

  return [header, ...answerBlocks];
}

/**
 * One person's standup message (in the channel, or a reply in the report thread)
 * edited = true if this edits a message that was already posted
 */
export function buildStandupMessage({ team, standup, author, edited = false }) {
  const footer = {
    type: "context",
    elements: [mrkdwn(`${dayLabel(standup.day)}${edited ? " · ✏️ edited" : ""}`)],
  };

  return {
    // text = what shows in notifications, and for people using a screen reader
    text: `${author.name} posted the ${team.name} standup`,
    blocks: [...standupBlocks({ team, standup, author }), footer],
  };
}

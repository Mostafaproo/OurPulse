// Tests for the forms and the standup message (standup.views.js): plain functions, no Slack, no database
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VIEW_IDS,
  buildPickTeamModal,
  readPickedTeamId,
  buildStandupModal,
  readStandupAnswers,
  buildStandupMessage,
} from "../src/Modules/Standup/standup.views.js";
import { DEFAULT_TEAMS } from "../src/config/defaults.js";

const team = { _id: "665f00000000000000000001", ...DEFAULT_TEAMS[2], timezone: "Africa/Cairo", members: [] };
const now = new Date("2026-11-16T08:00:00Z");

// The shape of view.state.values that Slack sends on submit
const stateFor = (answers) => ({
  state: { values: Object.fromEntries(Object.entries(answers).map(([key, value]) => [key, { answer: { value } }])) },
});

test("pick-team modal lists the teams and reads the choice back", () => {
  const view = buildPickTeamModal([team], "Choose");
  assert.equal(view.callback_id, VIEW_IDS.pickTeam);
  assert.deepEqual(view.blocks[1].element.options.map((o) => o.value), [team._id]);

  const submitted = { state: { values: { team: { value: { selected_option: { value: team._id } } } } } };
  assert.equal(readPickedTeamId(submitted), team._id);
});

test("standup modal has one input per question and keeps the team id", () => {
  const view = buildStandupModal(team, null, now);
  assert.equal(view.callback_id, VIEW_IDS.standup);
  assert.deepEqual(JSON.parse(view.private_metadata), { teamId: team._id });

  const inputs = view.blocks.filter((b) => b.type === "input");
  assert.deepEqual(inputs.map((b) => b.block_id), ["yesterday", "today", "blockers"]);
  assert.deepEqual(inputs.map((b) => b.optional), [false, false, true]);
  assert.equal(view.blocks[0].elements[0].text, "*Backend* team · Monday, November 16");
});

test("Slack limits: modal title, submit and close are at most 24 characters", () => {
  for (const existing of [null, { answers: [] }]) {
    const view = buildStandupModal(team, existing, now);
    for (const field of ["title", "submit", "close"]) {
      assert.ok(view[field].text.length <= 24, `${field} is too long`);
    }
  }
});

test("editing: the modal is pre-filled with today's answers", () => {
  const existing = { answers: [{ questionKey: "yesterday", text: "login API" }, { questionKey: "blockers", text: "" }] };
  const view = buildStandupModal(team, existing, now);
  const byKey = Object.fromEntries(view.blocks.filter((b) => b.type === "input").map((b) => [b.block_id, b.element]));
  assert.equal(byKey.yesterday.initial_value, "login API");
  assert.equal("initial_value" in byKey.today, false);
  assert.equal("initial_value" in byKey.blockers, false); // an empty answer = no initial_value
  assert.equal(view.title.text, "Edit standup");
});

test("required answers with only spaces are rejected, optional ones are fine", () => {
  const { errors } = readStandupAnswers(stateFor({ yesterday: "   ", today: "work", blockers: null }), team);
  assert.deepEqual(Object.keys(errors), ["yesterday"]);
});

test("answers are trimmed and keep a copy of the question text", () => {
  const { answers, errors } = readStandupAnswers(stateFor({ yesterday: " a ", today: "b", blockers: "" }), team);
  assert.deepEqual(errors, {});
  assert.deepEqual(answers[0], { questionKey: "yesterday", question: "What did you do yesterday?", text: "a" });
  assert.equal(answers[2].text, "");
});

test("a question added after the modal was opened is ignored, not an error", () => {
  const changed = { ...team, questions: [...team.questions, { key: "mood", label: "How are you feeling?" }] };
  const { answers, errors } = readStandupAnswers(stateFor({ yesterday: "a", today: "b", blockers: "" }), changed);
  assert.deepEqual(errors, {});
  assert.equal(answers.length, 3);
});

test("message: escapes user text, marks blockers, hides empty answers", () => {
  const standup = {
    userId: "U0TEST",
    day: "2026-11-16",
    answers: [
      { questionKey: "yesterday", question: "What did you do yesterday?", text: "<!channel> fixed a & b" },
      { questionKey: "today", question: "What will you do today?", text: "tests" },
      { questionKey: "blockers", question: "Is anything blocking you?", text: "waiting for the API" },
    ],
  };
  const message = buildStandupMessage({ team, standup, author: { name: "Mostafa", avatarUrl: "https://x/a.png" } });
  const sections = message.blocks.filter((b) => b.type === "section").map((b) => b.text.text);

  assert.equal(sections.length, 3);
  assert.match(sections[0], /&lt;!channel&gt; fixed a &amp; b/);
  assert.match(sections[2], /^\*⚠️ /);
  assert.doesNotMatch(sections[1], /⚠️/);
  assert.equal(message.blocks[0].elements[0].type, "image");
  assert.match(message.text, /Mostafa/);

  const quiet = { ...standup, answers: standup.answers.map((a) => (a.questionKey === "blockers" ? { ...a, text: "" } : a)) };
  const quietMessage = buildStandupMessage({ team, standup: quiet, author: { name: "Mostafa" } });
  assert.equal(quietMessage.blocks.filter((b) => b.type === "section").length, 2);
  assert.equal(quietMessage.blocks[0].elements.length, 1); // no avatar → no image element
});

test("message: edited marker, and every section stays within Slack's 3000 limit", () => {
  const standup = {
    userId: "U0TEST",
    day: "2026-11-16",
    answers: [{ questionKey: "today", question: "What will you do today?", text: "&".repeat(3000) }],
  };
  const message = buildStandupMessage({ team, standup, author: { name: "M" }, edited: true });
  assert.ok(message.blocks.every((b) => b.type !== "section" || b.text.text.length <= 3000));
  assert.match(message.blocks.at(-1).elements[0].text, /edited/);
});

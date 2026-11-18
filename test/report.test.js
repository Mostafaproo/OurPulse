// Tests for the report timing (report.schedule.js) and its look (report.views.js): no database, no Slack
import { test } from "node:test";
import assert from "node:assert/strict";
import { reportState, reportOf, describeReport } from "../src/Modules/Reports/report.schedule.js";
import { buildReport } from "../src/Modules/Reports/report.views.js";
import { DEFAULT_TEAMS, DEFAULT_SCHEDULE, DEFAULT_REPORT } from "../src/config/defaults.js";

const cairo = (date, time) => new Date(`${date}T${time}:00+02:00`);
const MONDAY = "2026-11-16";

const team = {
  _id: "665f00000000000000000001",
  ...DEFAULT_TEAMS[1], // Frontend
  timezone: "Africa/Cairo",
  schedule: { ...DEFAULT_SCHEDULE },
  report: { ...DEFAULT_REPORT },
  members: ["U1", "U2", "U3"],
};
const profiles = new Map([
  ["U1", { name: "Ahmed", avatarUrl: "https://x/1.png" }],
  ["U2", { name: "Sara" }],
  ["U3", { name: "Mona" }],
]);
const standup = (userId, yesterday, today, blockers = "") => ({
  userId,
  day: MONDAY,
  answers: [
    { questionKey: "yesterday", question: "What did you do yesterday?", text: yesterday },
    { questionKey: "today", question: "What will you do today?", text: today },
    { questionKey: "blockers", question: "Is anything blocking you?", text: blockers },
  ],
});
const texts = (blocks) => blocks.flatMap((b) => [b.text?.text, ...(b.elements ?? []).map((e) => e.text)]).filter(Boolean);

// ---------------------------------------------------------------------------
// Timing
// ---------------------------------------------------------------------------

test("report is due from 12:00 for two hours, on workdays only", () => {
  const due = (time, t = team, date = MONDAY) => reportState(t, cairo(date, time)).due;
  assert.equal(due("11:59"), false);
  assert.equal(due("12:00"), true);
  assert.equal(due("13:59"), true); //  was the bot down? still posts it
  assert.equal(due("14:00"), false); // more than two hours late
  assert.equal(due("12:00", team, "2026-11-20"), false); // Friday
  assert.equal(reportState(team, cairo(MONDAY, "12:00")).day, MONDAY);
});

test("the report does not depend on reminders being on, but can be turned off", () => {
  const remindersOff = { ...team, schedule: { ...DEFAULT_SCHEDULE, enabled: false } };
  assert.equal(reportState(remindersOff, cairo(MONDAY, "12:00")).due, true);
  const reportOff = { ...team, report: { ...DEFAULT_REPORT, enabled: false } };
  assert.equal(reportState(reportOff, cairo(MONDAY, "12:00")).due, false);
});

test("a team saved before step 4 (no report settings) gets the defaults", () => {
  assert.deepEqual(reportOf({ name: "Old" }), { ...DEFAULT_REPORT });
});

test("describeReport", () => {
  assert.equal(describeReport(DEFAULT_REPORT), "Report at 12:00 · standups in a thread");
  assert.equal(describeReport({ ...DEFAULT_REPORT, style: "byQuestion" }), "Report at 12:00 · grouped by question");
  assert.equal(describeReport({ ...DEFAULT_REPORT, mode: "async" }), "Each standup posted right away · report at 12:00");
  assert.equal(describeReport({ ...DEFAULT_REPORT, enabled: false }), "Report off");
});

// ---------------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------------

test("card: header, how many wrote, who is blocked, who is missing, and a thread hint", () => {
  const standups = [standup("U1", "login", "tests", "waiting for <the API> & the design"), standup("U2", "UI", "review")];
  const { text, blocks } = buildReport({ team, day: MONDAY, standups, profiles, details: "thread" });

  assert.equal(text, "📋 Frontend standup: 2 of 3 posted");
  assert.equal(blocks[0].type, "header");
  assert.equal(blocks[0].text.text, "📋 Frontend standup");
  const all = texts(blocks).join("\n");
  assert.match(all, /Monday, November 16 · \*2\* of \*3\* posted/);
  assert.match(all, /⚠️ Needs help\*\n• \*Ahmed\*: waiting for &lt;the API&gt; &amp; the design/);
  assert.match(all, /Still missing:\* Mona/);
  assert.match(all, /Standups are in the thread 👇/);
  assert.equal(blocks.length, 5); // header + context + blockers + missing + hint
});

test("card: everyone wrote and nobody is blocked", () => {
  const standups = ["U1", "U2", "U3"].map((id) => standup(id, "a", "b"));
  const { blocks } = buildReport({ team, day: MONDAY, standups, profiles, details: "none" });
  const all = texts(blocks).join("\n");
  assert.match(all, /✅ \*Everyone on the team posted today\*/);
  assert.doesNotMatch(all, /Needs help/);
  assert.doesNotMatch(all, /thread/);
  assert.equal(blocks.length, 3);
});

// ---------------------------------------------------------------------------
// The details
// ---------------------------------------------------------------------------

test("byQuestion: one section per answered question, every answer on its own line", () => {
  const standups = [standup("U1", "login", "tests"), standup("U2", "UI", "review")];
  const { blocks } = buildReport({ team, day: MONDAY, standups, profiles, details: "byQuestion" });
  const sections = blocks.filter((b) => b.type === "section").map((b) => b.text.text);
  assert.ok(sections.includes("*What did you do yesterday?*\n• *Ahmed*: login\n• *Sara*: UI"));
  assert.ok(sections.includes("*What will you do today?*\n• *Ahmed*: tests\n• *Sara*: review"));
  assert.equal(sections.some((s) => s.includes("blocking")), false); // nobody answered: hidden
});

test("byPerson: each person with their avatar and answers, without repeating the team name", () => {
  const standups = [standup("U1", "login", "tests")];
  const { blocks } = buildReport({ team, day: MONDAY, standups, profiles, details: "byPerson" });
  const person = blocks.findIndex((b) => b.type === "divider");
  assert.equal(blocks[person + 1].elements[0].type, "image");
  assert.equal(blocks[person + 1].elements[1].text, "*Ahmed*");
  assert.match(blocks[person + 2].text.text, /login/);
});

test("byPerson with a big team falls back to byQuestion to stay under 50 blocks", () => {
  const bigTeam = { ...team, members: Array.from({ length: 15 }, (_, i) => `U${i}`) };
  const standups = bigTeam.members.map((id) => standup(id, "a", "b", "c"));
  const { blocks } = buildReport({ team: bigTeam, day: MONDAY, standups, profiles, details: "byPerson" });
  assert.ok(blocks.length <= 50, `got ${blocks.length} blocks`);
  assert.ok(texts(blocks).some((t) => t.startsWith("*What did you do yesterday?*")));
});

test("none: only the card", () => {
  const { blocks } = buildReport({ team, day: MONDAY, standups: [standup("U1", "a", "b")], profiles, details: "none" });
  assert.equal(blocks.some((b) => b.type === "divider"), false);
});

// Tests for the Home tab and the settings forms (settings.views.js): plain functions, no Slack, no database
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACTIONS,
  VIEWS,
  buildHome,
  buildTeamSettingsModal,
  readTeamSettings,
  buildQuestionsModal,
  readQuestions,
  buildMembersModal,
  readMembers,
  readCreateTeam,
  teamKeyFrom,
} from "../src/Modules/Settings/settings.views.js";
import { DEFAULT_QUESTIONS, DEFAULT_SCHEDULE, DEFAULT_REPORT } from "../src/config/defaults.js";

const team = {
  _id: "665f00000000000000000001",
  key: "frontend",
  name: "Frontend",
  channelId: "C0FRONT",
  timezone: "Africa/Cairo",
  questions: DEFAULT_QUESTIONS.map((q) => ({ optional: false, highlight: false, ...q })),
  members: ["U1", "U2"],
  leads: ["U1"],
  schedule: { ...DEFAULT_SCHEDULE, days: [...DEFAULT_SCHEDULE.days] },
  report: { ...DEFAULT_REPORT },
};

const allButtons = (view) =>
  view.blocks.flatMap((b) => [...(b.elements ?? []), ...(b.accessory ? [b.accessory] : [])]).filter((e) => e.type === "button");
const allText = (view) => view.blocks.flatMap((b) => [b.text?.text, ...(b.elements ?? []).map((e) => e.text?.text ?? e.text)]).join("\n");

// The shape of view.state.values that Slack sends (every field's action_id is "value")
const submitted = (values, privateMetadata) => ({
  private_metadata: privateMetadata,
  state: { values: Object.fromEntries(Object.entries(values).map(([block, value]) => [block, { value }])) },
});

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

test("home for a member: their teams with today's status, and no management section", () => {
  const view = buildHome({ myTeams: [team], wroteTeamIds: new Set(), manageable: [], isAdmin: false, canJoin: true });
  assert.equal(view.type, "home");
  assert.match(allText(view), /\*Frontend\* · ⏳ Not posted yet today/);
  assert.doesNotMatch(allText(view), /Manage teams/);

  const actions = allButtons(view).map((b) => b.action_id);
  assert.deepEqual(actions, ["ourpulse_open_standup", ACTIONS.join]);
  assert.equal(allButtons(view)[0].value, team._id);
});

test("home after posting: ✅ and an Edit button", () => {
  const view = buildHome({ myTeams: [team], wroteTeamIds: new Set([team._id]), manageable: [], isAdmin: false, canJoin: false });
  assert.match(allText(view), /✅ Posted today/);
  assert.equal(allButtons(view)[0].text.text, "✏️ Edit standup");
  assert.equal(allButtons(view).some((b) => b.action_id === ACTIONS.join), false); // canJoin = false
});

test("home for a lead: manage their team, but no Delete and no New team", () => {
  const view = buildHome({ myTeams: [], wroteTeamIds: new Set(), manageable: [team], isAdmin: false, canJoin: true });
  const actions = allButtons(view).map((b) => b.action_id);
  assert.ok(actions.includes(ACTIONS.settings) && actions.includes(ACTIONS.questions) && actions.includes(ACTIONS.members));
  assert.equal(actions.includes(ACTIONS.remove), false);
  assert.equal(actions.includes(ACTIONS.create), false);
  assert.match(allText(view), /You're a lead of these teams/);
});

test("home for an admin: Delete asks for confirmation, and there is a New team button", () => {
  const view = buildHome({ myTeams: [], wroteTeamIds: new Set(), manageable: [team], isAdmin: true, canJoin: false });
  const remove = allButtons(view).find((b) => b.action_id === ACTIONS.remove);
  assert.equal(remove.style, "danger");
  assert.equal(remove.confirm.title.text, "Delete Frontend?");
  assert.ok(allButtons(view).some((b) => b.action_id === ACTIONS.create));
  assert.match(allText(view), /👑 Leads: <@U1>/);
});

test("home stays under Slack's 100-block limit with 25 teams", () => {
  const teams = Array.from({ length: 25 }, (_, i) => ({ ...team, _id: `id${i}`, key: `t${i}`, name: `Team ${i}` }));
  const view = buildHome({ myTeams: teams, wroteTeamIds: new Set(), manageable: teams, isAdmin: true, canJoin: false });
  assert.ok(view.blocks.length <= 100, `got ${view.blocks.length} blocks`);
});

// ---------------------------------------------------------------------------
// Team settings
// ---------------------------------------------------------------------------

test("settings modal starts with the team's current values", () => {
  const view = buildTeamSettingsModal(team);
  assert.equal(view.callback_id, VIEWS.settings);
  assert.deepEqual(JSON.parse(view.private_metadata), { teamId: team._id });
  const block = (id) => view.blocks.find((b) => b.block_id === id).element;
  assert.equal(block("name").initial_value, "Frontend");
  assert.equal(block("channel").initial_conversation, "C0FRONT");
  assert.deepEqual(block("days").initial_options.map((o) => o.value), ["0", "1", "2", "3", "4"]);
  assert.equal(block("reminder_hour").initial_option.value, "10");
  assert.equal(block("reminder_minute").initial_option.value, "00");
  assert.equal(block("report_hour").initial_option.value, "12");
  assert.equal(block("report_minute").initial_option.value, "00");
  assert.equal(block("follow_up").initial_option.value, "60");
  assert.equal(block("report_mode").initial_option.value, "summary");
  assert.equal(block("report_style").initial_option.value, "thread");
  assert.ok(view.title.text.length <= 24);
});

test("settings modal: an unusual follow-up (45) still appears as the selected option", () => {
  const view = buildTeamSettingsModal({ ...team, schedule: { ...team.schedule, followUpAfterMinutes: 45 } });
  const followUp = view.blocks.find((b) => b.block_id === "follow_up").element;
  assert.equal(followUp.initial_option.value, "45");
  assert.ok(followUp.options.some((o) => o.value === "45"));
});

test("settings modal: the time is an hour list and a minutes list (00-59), so any minute can be picked", () => {
  const view = buildTeamSettingsModal({ ...team, schedule: { ...team.schedule, time: "09:47" }, report: { ...team.report, time: "13:05" } });
  const block = (id) => view.blocks.find((b) => b.block_id === id);

  assert.equal(block("reminder_hour").label.text, "First reminder at");
  assert.equal(block("reminder_minute").label.text, "Minutes");
  assert.equal(block("reminder_hour").element.initial_option.text.text, "9 AM");
  assert.equal(block("reminder_minute").element.initial_option.value, "47");
  assert.equal(block("report_hour").element.initial_option.text.text, "1 PM");
  assert.equal(block("report_hour").element.initial_option.value, "13"); // the value is in 24-hour format, as we save it
  assert.equal(block("report_minute").element.initial_option.value, "05");

  const hours = block("reminder_hour").element.options;
  const minutes = block("reminder_minute").element.options.map((o) => o.value);
  assert.equal(hours.length, 24);
  assert.equal(minutes.length, 60); // static_select allows at most 100 options
  assert.deepEqual([hours[0].text.text, hours[12].text.text, hours[23].text.text], ["12 AM", "12 PM", "11 PM"]);
  assert.deepEqual([minutes[0], minutes[59]], ["00", "59"]);
});

test("reading the settings form gives $set fields with dotted paths", () => {
  const view = submitted({
    name: { value: "  Web  " },
    channel: { selected_conversation: "C0WEB" },
    days: { selected_options: [{ value: "4" }, { value: "0" }] },
    reminders_on: { selected_options: [{ value: "on" }] },
    reminder_hour: { selected_option: { value: "09" } },
    reminder_minute: { selected_option: { value: "45" } },
    follow_up: { selected_option: { value: "30" } },
    report_on: { selected_options: [] },
    report_mode: { selected_option: { value: "async" } },
    report_hour: { selected_option: { value: "11" } },
    report_minute: { selected_option: { value: "05" } },
    report_style: { selected_option: { value: "byQuestion" } },
  });
  const { fields, channelId, errors } = readTeamSettings(view);
  assert.deepEqual(errors, {});
  assert.equal(channelId, "C0WEB");
  assert.deepEqual(fields, {
    name: "Web",
    "schedule.enabled": true,
    "schedule.days": [0, 4],
    "schedule.time": "09:45",
    "schedule.followUpAfterMinutes": 30,
    "report.enabled": false,
    "report.mode": "async",
    "report.time": "11:05",
    "report.style": "byQuestion",
  });
});

test("forms opened before the update: the old single time field still works, and no time field leaves the time unchanged", () => {
  const base = {
    name: { value: "Web" },
    days: { selected_options: [{ value: "0" }] },
    reminders_on: { selected_options: [{ value: "on" }] },
    follow_up: { selected_option: { value: "0" } },
    report_on: { selected_options: [] },
    report_mode: { selected_option: { value: "summary" } },
    report_style: { selected_option: { value: "thread" } },
  };

  // The single-field version (timepicker)
  const oldForm = readTeamSettings(submitted({ ...base, reminder_time: { selected_time: "09:30" }, report_time: { selected_time: "12:10" } }));
  assert.equal(oldForm.fields["schedule.time"], "09:30");
  assert.equal(oldForm.fields["report.time"], "12:10");

  // No time field at all (or an hour without minutes): the time isn't changed
  const noTime = readTeamSettings(submitted({ ...base, reminder_hour: { selected_option: { value: "09" } } }));
  assert.deepEqual(noTime.errors, {});
  assert.equal("schedule.time" in noTime.fields, false);
  assert.equal("report.time" in noTime.fields, false);
});

test("settings form errors: empty name, and no work days while reminders are on", () => {
  const view = submitted({
    name: { value: "   " },
    days: { selected_options: [] },
    reminders_on: { selected_options: [{ value: "on" }] },
    reminder_hour: { selected_option: { value: "10" } },
    reminder_minute: { selected_option: { value: "00" } },
    follow_up: { selected_option: { value: "0" } },
    report_on: { selected_options: [] },
    report_mode: { selected_option: { value: "summary" } },
    report_hour: { selected_option: { value: "12" } },
    report_minute: { selected_option: { value: "00" } },
    report_style: { selected_option: { value: "thread" } },
  });
  const { errors } = readTeamSettings(view);
  assert.deepEqual(Object.keys(errors).sort(), ["days", "name"]);
});

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

test("questions modal: one row per question plus two empty rows, with flags pre-checked", () => {
  const view = buildQuestionsModal(team);
  const { keys } = JSON.parse(view.private_metadata);
  assert.deepEqual(keys, ["yesterday", "today", "blockers", null, null]);
  const flags = view.blocks.find((b) => b.block_id === "q2_flags").element.initial_options.map((o) => o.value);
  assert.deepEqual(flags, ["optional", "highlight"]); // blockers: optional and highlighted
  assert.equal(view.blocks.find((b) => b.block_id === "q0").element.initial_value, "What did you do yesterday?");
});

test("questions modal never offers more than 10 rows", () => {
  const ten = Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, label: `Q${i}`, optional: false, highlight: false }));
  const { keys } = JSON.parse(buildQuestionsModal({ ...team, questions: ten }).private_metadata);
  assert.equal(keys.length, 10);
});

test("reading questions: edit keeps the key, empty removes, new rows get a new unique key", () => {
  const view = submitted(
    {
      q0: { value: "What did you finish yesterday?" },
      q0_flags: { selected_options: [] },
      q1: { value: "" }, //                                   ← deleted
      q1_flags: { selected_options: [] },
      q2: { value: "Is anything blocking you?" },
      q2_flags: { selected_options: [{ value: "optional" }, { value: "highlight" }] },
      q3: { value: "Any bugs found?" }, //                   ← new
      q3_flags: { selected_options: [{ value: "highlight" }] },
      q4: { value: null },
      q4_flags: {},
    },
    JSON.stringify({ teamId: team._id, keys: ["yesterday", "today", "blockers", null, null] }),
  );
  const { questions, errors } = readQuestions(view, team);
  assert.deepEqual(errors, {});
  assert.deepEqual(questions.map((q) => q.key).slice(0, 2), ["yesterday", "blockers"]);
  assert.equal(questions[0].label, "What did you finish yesterday?");
  assert.equal(questions[0].placeholder, DEFAULT_QUESTIONS[0].placeholder); // the old placeholder is kept
  assert.match(questions[2].key, /^q_[a-z0-9]+_3$/);
  assert.deepEqual([questions[2].optional, questions[2].highlight], [false, true]);
  assert.equal(questions.length, 3);
});

test("reading questions: removing them all is not allowed", () => {
  const view = submitted(
    { q0: { value: "" }, q1: { value: " " }, q2: { value: "" } },
    JSON.stringify({ teamId: team._id, keys: ["yesterday", "today", "blockers"] }),
  );
  assert.deepEqual(readQuestions(view, team).errors, { q0: "Keep at least one question" });
});

// ---------------------------------------------------------------------------
// Members, and the new team
// ---------------------------------------------------------------------------

test("members modal: the leads field only for admins", () => {
  const forAdmin = buildMembersModal(team, { canEditLeads: true });
  const forLead = buildMembersModal(team, { canEditLeads: false });
  assert.deepEqual(forAdmin.blocks.find((b) => b.block_id === "leads").element.initial_users, ["U1"]);
  assert.equal(forLead.blocks.some((b) => b.block_id === "leads"), false);
  assert.deepEqual(forLead.blocks.find((b) => b.block_id === "members").element.initial_users, ["U1", "U2"]);
});

test("reading members: leads is undefined when the field was not in the form", () => {
  assert.deepEqual(readMembers(submitted({ members: { selected_users: ["U3"] } })), { members: ["U3"], leads: undefined });
  assert.deepEqual(
    readMembers(submitted({ members: { selected_users: [] }, leads: { selected_users: ["U9"] } })),
    { members: [], leads: ["U9"] },
  );
});

test("team key from a name: lowercase English, numbers and dashes", () => {
  assert.equal(teamKeyFrom("Mobile App"), "mobile-app");
  assert.equal(teamKeyFrom("  QA / Testing 2 "), "qa-testing-2");
  assert.equal(teamKeyFrom("الموبايل"), "");
});

test("reading the new team form", () => {
  const ok = readCreateTeam(submitted({ name: { value: "Mobile App" }, key: { value: null }, channel: {} }));
  assert.deepEqual(ok, { name: "Mobile App", key: "mobile-app", channelId: null, errors: {} });

  const typed = readCreateTeam(submitted({ name: { value: "الموبايل" }, key: { value: "Mobile" }, channel: { selected_conversation: "C1" } }));
  assert.equal(typed.key, "mobile");
  assert.equal(typed.channelId, "C1");

  const noKey = readCreateTeam(submitted({ name: { value: "الموبايل" }, key: { value: "" }, channel: {} }));
  assert.ok(noKey.errors.key);
});

// Settings from Slack (step 5) on a real MongoDB (a temporary database, dropped at the end) and a fake Slack.
// Needs MongoDB running on 127.0.0.1:27017
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import TeamModel from "../src/Database/Models/team.model.js";
import StandupModel from "../src/Database/Models/standup.model.js";
import ReminderModel from "../src/Database/Models/reminder.model.js";
import ReportModel from "../src/Database/Models/report.model.js";
import { DEFAULT_TEAMS } from "../src/config/defaults.js";
import { seedTeams, findTeamByKey } from "../src/Modules/Teams/team.service.js";
import { saveTodayStandup } from "../src/Modules/Standup/standup.service.js";
import { teamManagerOnly } from "../src/Middlewares/permission.middleware.js";
import {
  publishHome,
  onHomeOpened,
  onJoinClick,
  openTeamSettings,
  openTeamMembers,
  openCreateTeam,
  onDeleteTeam,
  onTeamSettingsSubmit,
  onQuestionsSubmit,
  onMembersSubmit,
  onCreateTeamSubmit,
} from "../src/Modules/Settings/settings.controller.js";
import { VIEWS, buildTeamSettingsModal, buildQuestionsModal, buildMembersModal } from "../src/Modules/Settings/settings.views.js";

const TEST_DB = "mongodb://127.0.0.1:27017/ourpulse_test_settings";
const [ADMIN, LEAD, MEMBER] = ["U0ADMIN", "U0LEAD", "U0MEMBER"];
const quietLogger = { info() {}, warn() {}, error() {} };

before(async () => {
  await mongoose.connect(TEST_DB, { serverSelectionTimeoutMS: 3000 });
  await mongoose.connection.dropDatabase();
  await Promise.all([TeamModel.init(), StandupModel.init(), ReminderModel.init(), ReportModel.init()]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(async () => {
  await Promise.all([TeamModel.deleteMany({}), StandupModel.deleteMany({}), ReminderModel.deleteMany({}), ReportModel.deleteMany({})]);
  await seedTeams(DEFAULT_TEAMS);
  await TeamModel.updateOne({ key: "frontend" }, { $set: { members: [LEAD, MEMBER], leads: [LEAD], channelId: "C0FRONT" } });
});

/** A fake Slack: only ADMIN is an admin. failFor = channels the bot isn't in */
function fakeClient({ failFor = [] } = {}) {
  const calls = [];
  let ts = 1;
  const record = (method, fn) => async (args) => {
    calls.push({ method, args });
    return fn(args);
  };
  return {
    calls,
    opened: () => calls.filter((c) => c.method === "views.open").map((c) => c.args.view),
    published: () => calls.filter((c) => c.method === "views.publish").map((c) => c.args),
    posts: () => calls.filter((c) => c.method === "chat.postMessage").map((c) => c.args),
    views: { open: record("views.open", () => ({ ok: true })), publish: record("views.publish", () => ({ ok: true })) },
    chat: {
      postMessage: record("chat.postMessage", (args) => {
        if (failFor.includes(args.channel)) {
          throw Object.assign(new Error("not_in_channel"), { data: { ok: false, error: "not_in_channel" } });
        }
        return { ok: true, channel: args.channel, ts: `1763300000.00000${ts++}` };
      }),
    },
    users: {
      info: record("users.info", ({ user }) => ({ ok: true, user: { id: user, real_name: user, is_admin: user === ADMIN } })),
    },
  };
}

const click = (handler, { client, userId, value }) =>
  handler({ ack: async () => {}, body: { user: { id: userId }, trigger_id: "trig" }, action: { value }, client, logger: quietLogger });

/** Submits a form: returns what was passed to ack */
async function submit(handler, { client, userId, view }) {
  const acks = [];
  await handler({ ack: async (response) => acks.push(response), body: { user: { id: userId } }, view, client, logger: quietLogger });
  return acks[0];
}

const withValues = (view, values) => ({
  ...view,
  state: { values: Object.fromEntries(Object.entries(values).map(([block, value]) => [block, { value }])) },
});

/** The settings form after someone changed it (the other values stay as they are) */
function settingsSubmission(team, changes = {}) {
  return withValues(buildTeamSettingsModal(team), {
    name: { value: team.name },
    channel: { selected_conversation: team.channelId },
    days: { selected_options: team.schedule.days.map((d) => ({ value: String(d) })) },
    reminders_on: { selected_options: [{ value: "on" }] },
    reminder_hour: { selected_option: { value: "10" } },
    reminder_minute: { selected_option: { value: "00" } },
    follow_up: { selected_option: { value: "60" } },
    report_on: { selected_options: [{ value: "on" }] },
    report_mode: { selected_option: { value: "summary" } },
    report_hour: { selected_option: { value: "12" } },
    report_minute: { selected_option: { value: "00" } },
    report_style: { selected_option: { value: "thread" } },
    ...changes,
  });
}

// ---------------------------------------------------------------------------
// The Home tab
// ---------------------------------------------------------------------------

test("home: a member sees their team and today's status, but nothing to manage", async () => {
  const client = fakeClient();
  await publishHome(client, MEMBER);
  const [{ user_id, view }] = client.published();
  assert.equal(user_id, MEMBER);
  const text = JSON.stringify(view);
  assert.match(text, /Not posted yet today/);
  assert.doesNotMatch(text, /Manage teams/);

  await saveTodayStandup({ team: await findTeamByKey("frontend"), userId: MEMBER, answers: [] });
  await publishHome(client, MEMBER);
  assert.match(JSON.stringify(client.published()[1].view), /Posted today/);
});

test("home: a lead manages only their team; an admin manages every team", async () => {
  const client = fakeClient();
  await publishHome(client, LEAD);
  await publishHome(client, ADMIN);
  const [lead, admin] = client.published().map((p) => JSON.stringify(p.view));

  assert.match(lead, /ourpulse_team_settings/);
  assert.equal((lead.match(/ourpulse_team_settings/g) ?? []).length, 1); // Frontend only
  assert.doesNotMatch(lead, /ourpulse_team_delete|ourpulse_team_create/);

  assert.equal((admin.match(/ourpulse_team_settings/g) ?? []).length, 3); // all three teams
  assert.match(admin, /ourpulse_team_delete/);
  assert.match(admin, /ourpulse_team_create/);
});

test("app_home_opened: publishes the Home tab, but ignores the Messages tab", async () => {
  const client = fakeClient();
  await onHomeOpened({ event: { user: MEMBER, tab: "messages" }, client, logger: quietLogger });
  assert.equal(client.published().length, 0);
  await onHomeOpened({ event: { user: MEMBER, tab: "home" }, client, logger: quietLogger });
  assert.equal(client.published().length, 1);
});

test("join from Home: only the teams you're not in", async () => {
  const client = fakeClient();
  await click(onJoinClick, { client, userId: MEMBER });
  const options = client.opened()[0].blocks[1].element.options.map((o) => o.text.text);
  assert.deepEqual(options, ["Backend", "Testing"]);
});

// ---------------------------------------------------------------------------
// Permissions
// ---------------------------------------------------------------------------

test("buttons check permissions on the server: a plain member gets a notice, the lead gets the form", async () => {
  const frontend = await findTeamByKey("frontend");
  const client = fakeClient();

  await click(openTeamSettings, { client, userId: MEMBER, value: String(frontend._id) });
  assert.equal(client.opened()[0].callback_id, undefined); // a notice, not a form
  assert.match(JSON.stringify(client.opened()[0]), /Only workspace admins and \*Frontend\* team leads/);

  await click(openTeamSettings, { client, userId: LEAD, value: String(frontend._id) });
  assert.equal(client.opened()[1].callback_id, VIEWS.settings);

  const backend = await findTeamByKey("backend");
  await click(openTeamSettings, { client, userId: LEAD, value: String(backend._id) }); // not their team
  assert.equal(client.opened()[2].callback_id, undefined);
});

test("teamManagerOnly: admins and the team's leads pass, everyone else stops", async () => {
  const run = async (userId, args) => {
    const replies = [];
    let reached = false;
    await teamManagerOnly(
      { command: { user_id: userId }, args, client: fakeClient(), respond: async (t) => replies.push(t) },
      async () => { reached = true; },
    );
    return { reached, replies };
  };

  assert.equal((await run(ADMIN, ["backend"])).reached, true);
  assert.equal((await run(LEAD, ["frontend"])).reached, true);
  const otherTeam = await run(LEAD, ["backend"]);
  assert.equal(otherTeam.reached, false);
  assert.match(otherTeam.replies[0], /Only workspace admins and \*Backend\* team leads/);
  assert.equal((await run(MEMBER, ["frontend"])).reached, false);
  assert.equal((await run(MEMBER, [])).reached, true); // no team: the controller replies with the choices
});

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------

test("settings: saved with dotted paths, the new channel is tested first, and Home refreshes", async () => {
  const frontend = await findTeamByKey("frontend");
  const client = fakeClient();
  const view = settingsSubmission(frontend, {
    name: { value: "Web" },
    channel: { selected_conversation: "C0WEB" },
    reminder_hour: { selected_option: { value: "09" } },
    reminder_minute: { selected_option: { value: "35" } }, // any minute
    report_minute: { selected_option: { value: "15" } }, // the hour stays (12); only the minutes changed

    report_style: { selected_option: { value: "byQuestion" } },
  });

  assert.equal(await submit(onTeamSettingsSubmit, { client, userId: LEAD, view }), undefined); // ack() = close

  const saved = await findTeamByKey("frontend");
  assert.equal(saved.name, "Web");
  assert.equal(saved.channelId, "C0WEB");
  assert.equal(saved.schedule.time, "09:35");
  assert.equal(saved.report.time, "12:15");
  assert.deepEqual(saved.schedule.days, [0, 1, 2, 3, 4]); // what didn't change stayed the same
  assert.equal(saved.report.style, "byQuestion");
  assert.equal(client.posts()[0].channel, "C0WEB"); // ✅ posted in the new channel
  assert.equal(client.published()[0].user_id, LEAD);
});

test("settings: a channel the bot is not in shows an error inside the form, and nothing is saved", async () => {
  const frontend = await findTeamByKey("frontend");
  const client = fakeClient({ failFor: ["C0SECRET"] });
  const view = settingsSubmission(frontend, { name: { value: "Web" }, channel: { selected_conversation: "C0SECRET" } });

  const ack = await submit(onTeamSettingsSubmit, { client, userId: ADMIN, view });
  assert.equal(ack.response_action, "errors");
  assert.match(ack.errors.channel, /invite @OurPulse/);
  assert.equal((await findTeamByKey("frontend")).name, "Frontend");
});

test("settings: someone who lost access while the form was open gets a notice instead", async () => {
  const frontend = await findTeamByKey("frontend");
  const ack = await submit(onTeamSettingsSubmit, { client: fakeClient(), userId: MEMBER, view: settingsSubmission(frontend) });
  assert.equal(ack.response_action, "update");
  assert.match(JSON.stringify(ack.view), /Only workspace admins/);
});

test("questions: edit, remove and add are saved, and old keys are kept", async () => {
  const frontend = await findTeamByKey("frontend");
  const view = withValues(buildQuestionsModal(frontend), {
    q0: { value: "What did you finish yesterday?" },
    q1: { value: "" },
    q2: { value: "Is anything blocking you?" },
    q2_flags: { selected_options: [{ value: "optional" }, { value: "highlight" }] },
    q3: { value: "Any bugs found?" },
    q4: { value: null },
  });
  assert.equal(await submit(onQuestionsSubmit, { client: fakeClient(), userId: LEAD, view }), undefined);

  const saved = (await findTeamByKey("frontend")).questions;
  assert.deepEqual(saved.map((q) => q.label), ["What did you finish yesterday?", "Is anything blocking you?", "Any bugs found?"]);
  assert.deepEqual(saved.slice(0, 2).map((q) => q.key), ["yesterday", "blockers"]);
});

test("members: a lead can change members but not leads; an admin can change both", async () => {
  const frontend = await findTeamByKey("frontend");
  // Even if the form has a leads field (built for an admin), a lead can't change it
  const view = withValues(buildMembersModal(frontend, { canEditLeads: true }), {
    members: { selected_users: [LEAD, MEMBER, "U0NEW"] },
    leads: { selected_users: [MEMBER] },
  });

  await submit(onMembersSubmit, { client: fakeClient(), userId: LEAD, view });
  let saved = await findTeamByKey("frontend");
  assert.deepEqual(saved.members, [LEAD, MEMBER, "U0NEW"]);
  assert.deepEqual(saved.leads, [LEAD]);

  await submit(onMembersSubmit, { client: fakeClient(), userId: ADMIN, view });
  saved = await findTeamByKey("frontend");
  assert.deepEqual(saved.leads, [MEMBER]);
});

test("new team: admins only, the key must be free, and it starts with the defaults", async () => {
  const client = fakeClient();
  await click(openCreateTeam, { client, userId: LEAD });
  assert.match(JSON.stringify(client.opened()[0]), /Only workspace admins can create teams/);

  const form = (name, key) => withValues({ callback_id: VIEWS.create }, { name: { value: name }, key: { value: key }, channel: {} });

  const taken = await submit(onCreateTeamSubmit, { client, userId: ADMIN, view: form("Front", "frontend") });
  assert.match(taken.errors.key, /already used by the Frontend team/);

  const denied = await submit(onCreateTeamSubmit, { client, userId: LEAD, view: form("Mobile", "") });
  assert.equal(denied.response_action, "update");

  assert.equal(await submit(onCreateTeamSubmit, { client, userId: ADMIN, view: form("Mobile App", "") }), undefined);
  const mobile = await findTeamByKey("mobile-app");
  assert.equal(mobile.name, "Mobile App");
  assert.equal(mobile.questions.length, 3);
  assert.equal(mobile.schedule.time, "10:00");
  assert.deepEqual(mobile.leads, []);
});

test("delete: admins only, and it removes the team with its standups, reminders and reports", async () => {
  const frontend = await findTeamByKey("frontend");
  await saveTodayStandup({ team: frontend, userId: MEMBER, answers: [] });
  await ReminderModel.create({ team: frontend._id, userId: MEMBER, day: "2026-11-17", kind: "first", sentAt: new Date() });
  await ReportModel.create({ team: frontend._id, day: "2026-11-17" });

  const client = fakeClient();
  await click(onDeleteTeam, { client, userId: LEAD, value: String(frontend._id) });
  assert.ok(await findTeamByKey("frontend"));
  assert.match(JSON.stringify(client.opened()[0]), /Only workspace admins can delete teams/);

  await click(onDeleteTeam, { client, userId: ADMIN, value: String(frontend._id) });
  assert.equal(await findTeamByKey("frontend"), null);
  assert.equal(await StandupModel.countDocuments({ team: frontend._id }), 0);
  assert.equal(await ReminderModel.countDocuments({ team: frontend._id }), 0);
  assert.equal(await ReportModel.countDocuments({ team: frontend._id }), 0);
  assert.match(client.posts().at(-1).text, /Deleted the \*Frontend\* team with 1 standup\(s\), 1 reminder\(s\) and 1 report\(s\)/);
  assert.equal(client.published().at(-1).user_id, ADMIN);
});

test("members modal opened by a lead has no leads field", async () => {
  const frontend = await findTeamByKey("frontend");
  const client = fakeClient();
  await click(openTeamMembers, { client, userId: LEAD, value: String(frontend._id) });
  assert.equal(client.opened()[0].blocks.some((b) => b.block_id === "leads"), false);
  await click(openTeamMembers, { client, userId: ADMIN, value: String(frontend._id) });
  assert.equal(client.opened()[1].blocks.some((b) => b.block_id === "leads"), true);
});

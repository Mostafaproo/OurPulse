// The standup end to end on a real MongoDB (a temporary database, dropped at the end) and a fake Slack.
// Needs MongoDB running on 127.0.0.1:27017
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import TeamModel from "../src/Database/Models/team.model.js";
import StandupModel from "../src/Database/Models/standup.model.js";
import { DEFAULT_TEAMS } from "../src/config/defaults.js";
import { seedTeams, findTeamByKey, linkChannel } from "../src/Modules/Teams/team.service.js";
import { saveTodayStandup } from "../src/Modules/Standup/standup.service.js";
import { openStandup, onPickTeamSubmit, onStandupSubmit } from "../src/Modules/Standup/standup.controller.js";
import { VIEW_IDS } from "../src/Modules/Standup/standup.views.js";
import { linkTeamChannel } from "../src/Modules/Teams/team.controller.js";

const TEST_DB = "mongodb://127.0.0.1:27017/ourpulse_test_flow";
const USER = "U0ALICE";
const logger = { info() {}, warn() {}, error: (err) => { throw err; } };

before(async () => {
  await mongoose.connect(TEST_DB, { serverSelectionTimeoutMS: 3000 });
  await mongoose.connection.dropDatabase();
  await Promise.all([TeamModel.init(), StandupModel.init()]); // wait for the indexes to be built (the unique one matters most)
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(async () => {
  await Promise.all([TeamModel.deleteMany({}), StandupModel.deleteMany({})]);
  await seedTeams(DEFAULT_TEAMS);
  // This file tests instant posting (step 2) = async mode. summary mode (the report) is in reports.flow.test.js
  await TeamModel.updateMany({}, { $set: { "report.mode": "async" } });
});

/** A fake Slack: records every call and replies like the real Slack */
function fakeClient({ postError } = {}) {
  const calls = [];
  let nextTs = 1;
  const record = (method, response) => async (args) => {
    calls.push({ method, args });
    return typeof response === "function" ? response(args) : response;
  };
  return {
    calls,
    views: { open: record("views.open", { ok: true }) },
    users: {
      info: record("users.info", ({ user }) => ({
        ok: true,
        user: { id: user, name: "alice", real_name: "Alice", is_admin: true, profile: { display_name: "Alice", image_72: "https://x/a.png" } },
      })),
    },
    chat: {
      postMessage: record("chat.postMessage", (args) => {
        if (postError && args.channel.startsWith("C")) {
          throw Object.assign(new Error(postError), { data: { ok: false, error: postError } });
        }
        return { ok: true, channel: args.channel, ts: `1763300000.00000${nextTs++}` };
      }),
      update: record("chat.update", { ok: true }),
    },
  };
}

const submittedView = (view, answers) => ({
  ...view,
  state: { values: Object.fromEntries(Object.entries(answers).map(([key, value]) => [key, { answer: { value } }])) },
});

async function submitStandup(client, view, answers) {
  const acks = [];
  await onStandupSubmit({
    ack: async (response) => acks.push(response),
    body: { user: { id: USER } },
    view: submittedView(view, answers),
    client,
    logger,
  });
  return acks;
}

test("seed is safe to run twice and does not touch edited teams", async () => {
  await TeamModel.updateOne({ key: "backend" }, { $set: { name: "Backend Team" } });
  assert.deepEqual(await seedTeams(DEFAULT_TEAMS), []);
  assert.equal(await TeamModel.countDocuments(), 3);
  assert.equal((await findTeamByKey("BACKEND")).name, "Backend Team");
});

test("new user: pick a team, then the same modal turns into the standup form", async () => {
  const client = fakeClient();
  await openStandup({ command: { user_id: USER, trigger_id: "trig" }, client, respond: assert.fail });

  const opened = client.calls.find((c) => c.method === "views.open").args;
  assert.equal(opened.trigger_id, "trig");
  assert.equal(opened.view.callback_id, VIEW_IDS.pickTeam);
  assert.equal(opened.view.blocks[1].element.options.length, 3);

  const backend = await findTeamByKey("backend");
  let ackResponse;
  await onPickTeamSubmit({
    ack: async (r) => { ackResponse = r; },
    body: { user: { id: USER } },
    view: { state: { values: { team: { value: { selected_option: { value: String(backend._id) } } } } } },
  });

  assert.equal(ackResponse.response_action, "update");
  assert.equal(ackResponse.view.callback_id, VIEW_IDS.standup);
  assert.deepEqual((await findTeamByKey("backend")).members, [USER]);
});

test("member of one team: /ourpulse opens the standup form directly", async () => {
  await TeamModel.updateOne({ key: "frontend" }, { $addToSet: { members: USER } });
  const client = fakeClient();
  await openStandup({ command: { user_id: USER, trigger_id: "t" }, client, respond: assert.fail });
  assert.equal(client.calls[0].args.view.callback_id, VIEW_IDS.standup);
});

test("member of two teams: /ourpulse asks which team, showing only those two", async () => {
  await TeamModel.updateMany({ key: { $in: ["frontend", "testing"] } }, { $addToSet: { members: USER } });
  const client = fakeClient();
  await openStandup({ command: { user_id: USER, trigger_id: "t" }, client, respond: assert.fail });
  const view = client.calls[0].args.view;
  assert.equal(view.callback_id, VIEW_IDS.pickTeam);
  assert.deepEqual(view.blocks[1].element.options.map((o) => o.text.text), ["Frontend", "Testing"]);
});

test("submit posts to the team channel; submitting again the same day edits the same message", async () => {
  const backend = await findTeamByKey("backend");
  await linkChannel(backend._id, "C0BACKEND");
  await TeamModel.updateOne({ _id: backend._id }, { $addToSet: { members: USER } });

  const client = fakeClient();
  await openStandup({ command: { user_id: USER, trigger_id: "t" }, client, respond: assert.fail });
  const form = client.calls[0].args.view;

  const acks = await submitStandup(client, form, { yesterday: "login API", today: "tests", blockers: "" });
  assert.deepEqual(acks, [undefined]); // an empty ack() = close the modal

  const posted = client.calls.filter((c) => c.method === "chat.postMessage");
  assert.equal(posted.length, 1);
  assert.equal(posted[0].args.channel, "C0BACKEND");

  const saved = await StandupModel.findOne({ userId: USER }).lean();
  assert.deepEqual(saved.message, { channel: "C0BACKEND", ts: "1763300000.000001" });

  // Second time the same day: the same document, and chat.update instead of postMessage
  await submitStandup(client, form, { yesterday: "login API", today: "tests + review", blockers: "waiting for design" });
  assert.equal(await StandupModel.countDocuments(), 1);
  assert.equal(client.calls.filter((c) => c.method === "chat.postMessage").length, 1);
  const update = client.calls.find((c) => c.method === "chat.update").args;
  assert.equal(update.ts, "1763300000.000001");
  assert.match(update.blocks.at(-1).elements[0].text, /edited/);
});

test("empty required answer: errors shown inside the modal, nothing saved", async () => {
  const backend = await findTeamByKey("backend");
  const client = fakeClient();
  const form = { private_metadata: JSON.stringify({ teamId: String(backend._id) }) };
  const acks = await submitStandup(client, form, { yesterday: "", today: "x", blockers: "" });
  assert.deepEqual(acks, [{ response_action: "errors", errors: { yesterday: "Please write something here 🙏" } }]);
  assert.equal(await StandupModel.countDocuments(), 0);
});

test("team without a channel: saved, and the user gets a DM explaining why nobody sees it", async () => {
  const testing = await findTeamByKey("testing");
  const client = fakeClient();
  const form = { private_metadata: JSON.stringify({ teamId: String(testing._id) }) };
  await submitStandup(client, form, { yesterday: "a", today: "b", blockers: "" });

  assert.equal(await StandupModel.countDocuments(), 1);
  const dm = client.calls.find((c) => c.method === "chat.postMessage").args;
  assert.equal(dm.channel, USER);
  assert.match(dm.text, /\/ourpulse link testing/);
});

test("bot not in the channel: saved, and the user is told to /invite the bot", async () => {
  const frontend = await findTeamByKey("frontend");
  await linkChannel(frontend._id, "C0FRONT");
  const client = fakeClient({ postError: "not_in_channel" });
  const form = { private_metadata: JSON.stringify({ teamId: String(frontend._id) }) };
  await submitStandup(client, form, { yesterday: "a", today: "b", blockers: "" });

  assert.equal(await StandupModel.countDocuments(), 1);
  const dm = client.calls.filter((c) => c.method === "chat.postMessage").at(-1).args;
  assert.equal(dm.channel, USER);
  assert.match(dm.text, /\/invite @OurPulse/);
});

test("the unique index blocks a second document for the same team, user and day", async () => {
  const backend = await findTeamByKey("backend");
  await saveTodayStandup({ team: backend, userId: USER, answers: [] });
  const doc = await StandupModel.findOne().lean();
  await assert.rejects(
    StandupModel.create({ team: backend._id, userId: USER, day: doc.day }),
    (err) => err.code === 11000,
  );
});

test("link: only saved after the bot can post in the channel", async () => {
  // Who can use it (admins and the lead) is tested in settings.flow.test.js (teamManagerOnly)
  const replies = [];
  const respond = async (text) => replies.push(text);

  const botOutside = fakeClient({ postError: "not_in_channel" });
  await linkTeamChannel({ command: { user_id: USER, channel_id: "C0X" }, args: ["backend"], client: botOutside, respond });
  assert.match(replies.at(-1), /\/invite @OurPulse/);
  assert.equal((await findTeamByKey("backend")).channelId, null);

  const ok = fakeClient();
  await linkTeamChannel({ command: { user_id: USER, channel_id: "C0X" }, args: ["Backend"], client: ok, respond });
  assert.equal((await findTeamByKey("backend")).channelId, "C0X");
});

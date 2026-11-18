// Tests for the Router (Utils/slackRouter.js), the middleware, the real routes, and help/whoami
// No Slack: a fake app captures what gets registered, with fake ack/respond/client
import { test } from "node:test";
import assert from "node:assert/strict";
import { Router, mountRouters } from "../src/Utils/slackRouter.js";
import { teamManagerOnly } from "../src/Middlewares/permission.middleware.js";
import ourPulseRouter from "../src/Modules/OurPulse/ourpulse.route.js";
import teamRouter from "../src/Modules/Teams/team.route.js";
import standupRouter from "../src/Modules/Standup/standup.route.js";
import reminderRouter from "../src/Modules/Reminders/reminder.route.js";
import reportRouter from "../src/Modules/Reports/report.route.js";
import settingsRouter from "../src/Modules/Settings/settings.route.js";

const ALL_ROUTERS = [ourPulseRouter, teamRouter, standupRouter, reminderRouter, reportRouter, settingsRouter];

function fakeApp() {
  const app = { commands: {}, views: {}, actions: {}, events: {} };
  app.command = (name, fn) => { app.commands[name] = fn; };
  app.view = (id, fn) => { app.views[id] = fn; };
  app.action = (id, fn) => { app.actions[id] = fn; };
  app.event = (type, fn) => { app.events[type] = fn; };
  return app;
}

/** Types "/ourpulse <text>" and returns what happened */
async function type(app, text, { client = {} } = {}) {
  const replies = [];
  const errors = [];
  let acked = false;
  await app.commands["/ourpulse"]({
    command: { text, user_id: "U0TEST" },
    ack: async () => { acked = true; },
    respond: async (message) => replies.push(message),
    client,
    logger: { error: (err) => errors.push(err) },
  });
  return { acked, replies, errors };
}

/** An app with fake routes that record who was called and with what */
function spyApp() {
  const seen = [];
  const router = Router();
  router.command("", async ({ args }) => { seen.push({ name: "standup", args }); });
  router.command("link", async ({ args }) => { seen.push({ name: "link", args }); });
  router.command("boom", async () => { throw new Error("database is down"); });
  const app = fakeApp();
  mountRouters(app, "/ourpulse", [router]);
  return { app, seen };
}

const adminClient = (isAdmin) => ({
  users: {
    info: async ({ user }) => ({
      ok: true,
      user: { id: user, real_name: "Test User", tz: "Africa/Cairo", tz_label: "EET", is_admin: isAdmin, is_owner: false },
    }),
  },
});

test("the real routers mount without conflicts: one /ourpulse command, 6 forms, 7 buttons, 1 event", () => {
  const app = fakeApp();
  mountRouters(app, "/ourpulse", ALL_ROUTERS);
  assert.deepEqual(Object.keys(app.commands), ["/ourpulse"]);
  assert.deepEqual(Object.keys(app.views).sort(), [
    "ourpulse_create_submit",
    "ourpulse_members_submit",
    "ourpulse_pick_team",
    "ourpulse_questions_submit",
    "ourpulse_settings_submit",
    "ourpulse_standup",
  ]);
  assert.deepEqual(Object.keys(app.actions).sort(), [
    "ourpulse_home_join",
    "ourpulse_open_standup",
    "ourpulse_team_create",
    "ourpulse_team_delete",
    "ourpulse_team_members",
    "ourpulse_team_questions",
    "ourpulse_team_settings",
  ]);
  assert.deepEqual(Object.keys(app.events), ["app_home_opened"]);
});

test("empty or blank text goes to the \"\" route, and ack comes first", async () => {
  for (const text of ["", "   "]) {
    const { app, seen } = spyApp();
    const { acked, replies } = await type(app, text);
    assert.equal(acked, true);
    assert.deepEqual(replies, []);
    assert.deepEqual(seen, [{ name: "standup", args: [] }]);
  }
});

test("subcommand is case-insensitive and the rest become args", async () => {
  const { app, seen } = spyApp();
  await type(app, "LINK  Backend extra");
  assert.deepEqual(seen, [{ name: "link", args: ["Backend", "extra"] }]);
});

test("unknown subcommand names it and points to help", async () => {
  const { app } = spyApp();
  const { replies } = await type(app, "foo bar");
  assert.match(replies[0], /I don't know `foo`/);
  assert.match(replies[0], /\/ourpulse help/);
});

test("Object.prototype names are not subcommands (Map, not a plain object)", async () => {
  const { app } = spyApp();
  for (const text of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
    const { replies } = await type(app, text);
    assert.match(replies[0], /I don't know/, `"${text}" should be unknown`);
  }
});

test("a failing controller is logged and the user gets a friendly message", async () => {
  const { app } = spyApp();
  const { replies, errors } = await type(app, "boom");
  assert.equal(errors[0].message, "database is down");
  assert.match(replies[0], /Something went wrong/);
});

test("registering the same subcommand, view, action or event twice is an error", () => {
  const a = Router().command("x", async () => {});
  const b = Router().command("x", async () => {});
  assert.throws(() => mountRouters(fakeApp(), "/ourpulse", [a, b]), /registered twice/);
  const c = Router().view("v", async () => {});
  const d = Router().view("v", async () => {});
  assert.throws(() => mountRouters(fakeApp(), "/ourpulse", [c, d]), /registered twice/);
  const e = Router().event("app_home_opened", async () => {});
  const f = Router().event("app_home_opened", async () => {});
  assert.throws(() => mountRouters(fakeApp(), "/ourpulse", [e, f]), /registered twice/);
});

test("middleware chain: a middleware can stop the request, or call next() to reach the controller", async () => {
  const calls = [];
  const onlyAllowed = async ({ args, respond }, next) => {
    if (args[0] !== "please") return respond("🔒 Not allowed");
    await next();
  };
  const router = Router().command("secret", onlyAllowed, async () => { calls.push("controller"); });
  const app = fakeApp();
  mountRouters(app, "/ourpulse", [router]);

  const blocked = await type(app, "secret");
  assert.deepEqual(calls, []);
  assert.match(blocked.replies[0], /Not allowed/);

  const allowed = await type(app, "secret please");
  assert.deepEqual(calls, ["controller"]);
  assert.deepEqual(allowed.replies, []);
});

test("link, remind and report are protected by teamManagerOnly in the real routes", () => {
  // teamManagerOnly itself is tested in settings.flow.test.js (it needs a database to find the team)
  assert.equal(teamRouter.routes.commands.get("link")[0], teamManagerOnly);
  assert.equal(reminderRouter.routes.commands.get("remind")[0], teamManagerOnly);
  assert.equal(reportRouter.routes.commands.get("report")[0], teamManagerOnly);
  assert.equal(teamRouter.routes.commands.get("teams").length, 1); // no middleware
});

test("help lists every real subcommand, with no hidden characters (copy and paste works)", async () => {
  const app = fakeApp();
  mountRouters(app, "/ourpulse", ALL_ROUTERS);
  const { replies } = await type(app, "help");
  const names = ALL_ROUTERS.flatMap((r) => [...r.routes.commands.keys()]).filter(Boolean);
  for (const name of names) {
    assert.match(replies[0], new RegExp(`/ourpulse ${name}`), `help is missing "${name}"`);
  }
  assert.doesNotMatch(replies[0], /‎/);
});

test("whoami asks Slack about the caller and shows the timezone", async () => {
  const app = fakeApp();
  mountRouters(app, "/ourpulse", ALL_ROUTERS);
  const { replies } = await type(app, "whoami", { client: adminClient(true) });
  assert.match(replies[0], /Test User/);
  assert.match(replies[0], /Africa\/Cairo/);
});

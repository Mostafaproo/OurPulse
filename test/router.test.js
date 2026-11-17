// اختبارات الـ Router (Utils/slackRouter.js)، والـ middleware، والـ routes الحقيقية، و help/whoami
// من غير Slack: app مزيف بيمسك اللي اتسجل، و ack/respond/client مزيفين
import { test } from "node:test";
import assert from "node:assert/strict";
import { Router, mountRouters } from "../src/Utils/slackRouter.js";
import { adminOnly } from "../src/Middlewares/admin.middleware.js";
import ourPulseRouter from "../src/Modules/OurPulse/ourpulse.route.js";
import teamRouter from "../src/Modules/Teams/team.route.js";
import standupRouter from "../src/Modules/Standup/standup.route.js";
import reminderRouter from "../src/Modules/Reminders/reminder.route.js";
import reportRouter from "../src/Modules/Reports/report.route.js";

const ALL_ROUTERS = [ourPulseRouter, teamRouter, standupRouter, reminderRouter, reportRouter];

function fakeApp() {
  const app = { commands: {}, views: {}, actions: {} };
  app.command = (name, fn) => { app.commands[name] = fn; };
  app.view = (id, fn) => { app.views[id] = fn; };
  app.action = (id, fn) => { app.actions[id] = fn; };
  return app;
}

/** يكتب "/ourpulse <text>" ويرجّع اللي حصل */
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

/** app فيه routes مزيفة بتسجّل مين اتنادى وبإيه */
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

test("the real routers mount without conflicts: one /ourpulse command, 2 forms, 1 button", () => {
  const app = fakeApp();
  mountRouters(app, "/ourpulse", ALL_ROUTERS);
  assert.deepEqual(Object.keys(app.commands), ["/ourpulse"]);
  assert.deepEqual(Object.keys(app.views).sort(), ["ourpulse_pick_team", "ourpulse_standup"]);
  assert.deepEqual(Object.keys(app.actions), ["ourpulse_open_standup"]);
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

test("registering the same subcommand, view or action twice is an error", () => {
  const a = Router().command("x", async () => {});
  const b = Router().command("x", async () => {});
  assert.throws(() => mountRouters(fakeApp(), "/ourpulse", [a, b]), /registered twice/);
  const c = Router().view("v", async () => {});
  const d = Router().view("v", async () => {});
  assert.throws(() => mountRouters(fakeApp(), "/ourpulse", [c, d]), /registered twice/);
});

test("middleware: adminOnly stops non-admins before the controller, lets admins through", async () => {
  const calls = [];
  const router = Router().command("secret", adminOnly, async () => { calls.push("controller"); });
  const app = fakeApp();
  mountRouters(app, "/ourpulse", [router]);

  const blocked = await type(app, "secret", { client: adminClient(false) });
  assert.deepEqual(calls, []);
  assert.match(blocked.replies[0], /admins only/);

  const allowed = await type(app, "secret", { client: adminClient(true) });
  assert.deepEqual(calls, ["controller"]);
  assert.deepEqual(allowed.replies, []);
});

test("link, remind and report are protected by adminOnly in the real routes", () => {
  assert.equal(teamRouter.routes.commands.get("link")[0], adminOnly);
  assert.equal(reminderRouter.routes.commands.get("remind")[0], adminOnly);
  assert.equal(reportRouter.routes.commands.get("report")[0], adminOnly);
  assert.equal(teamRouter.routes.commands.get("teams").length, 1); // من غير middleware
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

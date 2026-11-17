// Router زي بتاع Express، بس لـ Slack:
//
//   router.command("link", teamManagerOnly, linkTeamChannel)  ← زي router.delete("/delete/:id", auth, deleteMessage)
//   router.view("ourpulse_standup", onStandupSubmit)            ← submit لفورم (modal)
//   router.action("ourpulse_open_standup", onClick)             ← ضغطة زرار
//   router.event("app_home_opened", onHomeOpened)               ← event من Slack (الخطوة 5)
//
// و mountRouters بيركّبهم كلهم على الـ app، زي app.use("/api/...", router) في app.controller.js بتاع Sara7a
import { cmd } from "./slackText.js";

export function Router() {
  const routes = { commands: new Map(), views: new Map(), actions: new Map(), events: new Map() };
  return {
    routes,
    /** /ourpulse <name>: الـ handlers بيتنفذوا بالترتيب (middlewares وبعدين الـ controller) */
    command(name, ...handlers) {
      routes.commands.set(name, handlers);
      return this;
    },
    view(callbackId, handler) {
      routes.views.set(callbackId, handler);
      return this;
    },
    action(actionId, handler) {
      routes.actions.set(actionId, handler);
      return this;
    },
    /** event من Slack (زي app_home_opened). Bolt بيعمل ack للـ events لوحده */
    event(type, handler) {
      routes.events.set(type, handler);
      return this;
    },
  };
}

/**
 * بيشغّل الـ handlers واحد ورا التاني. كل middleware لازم ينادي next() عشان اللي بعده يشتغل،
 * ولو منادهاش (زي teamManagerOnly لما المستخدم مش مسموحله) الطلب بيقف عنده. زي Express بالظبط
 */
function chain(handlers) {
  return async (args) => {
    let index = 0;
    const next = async () => {
      const handler = handlers[index++];
      if (handler) await handler(args, next);
    };
    await next();
  };
}

/**
 * بيركّب كل الـ routers على الـ app:
 * - أمر واحد (/ourpulse) بيقرا الأمر الفرعي ويوديه للـ route بتاعه
 * - كل الفورمز (app.view) وكل الزراير (app.action) وكل الـ events (app.event)
 */
export function mountRouters(app, slashCommand, routers) {
  const commands = new Map();
  const views = new Set();
  const actions = new Set();
  const events = new Set();

  for (const router of routers) {
    for (const [name, handlers] of router.routes.commands) {
      if (commands.has(name)) throw new Error(`Subcommand "${name}" is registered twice`);
      commands.set(name, chain(handlers));
    }
    for (const [callbackId, handler] of router.routes.views) {
      if (views.has(callbackId)) throw new Error(`View "${callbackId}" is registered twice`);
      views.add(callbackId);
      app.view(callbackId, handler);
    }
    for (const [actionId, handler] of router.routes.actions) {
      if (actions.has(actionId)) throw new Error(`Action "${actionId}" is registered twice`);
      actions.add(actionId);
      app.action(actionId, handler);
    }
    for (const [type, handler] of router.routes.events) {
      if (events.has(type)) throw new Error(`Event "${type}" is registered twice`);
      events.add(type);
      app.event(type, handler);
    }
  }

  app.command(slashCommand, async ({ command, ack, respond, client, logger }) => {
    await ack(); // الأول دايماً: Slack بيستنى 3 ثواني بس

    // "/ourpulse link backend" ← name = "link" و args = ["backend"]
    // filter(Boolean): "".split(/\s+/) بيرجع [""]، فبنشيل النصوص الفاضية عشان الـ default يشتغل
    const [name = "", ...args] = command.text.trim().split(/\s+/).filter(Boolean);

    // Map مش object عادي: كده "/ourpulse constructor" مش هيلاقي Object.prototype.constructor
    const run = commands.get(name.toLowerCase());
    if (!run) {
      return respond(`I don't know ${cmd(name)} 🤔 Try ${cmd(`${slashCommand} help`)}`);
    }

    try {
      await run({ command, args, respond, client, logger });
    } catch (err) {
      // زي الـ global error handler في Sara7a: نسجّل الـ error، ونرد على المستخدم برسالة مفهومة
      logger.error(err);
      await respond("Something went wrong 😕 Please try again, and tell an admin if it keeps happening");
    }
  });
}

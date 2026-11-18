// A Router like Express's, but for Slack:
//
//   router.command("link", teamManagerOnly, linkTeamChannel)  ← like router.delete("/delete/:id", auth, deleteMessage)
//   router.view("ourpulse_standup", onStandupSubmit)            ← a form (modal) submit
//   router.action("ourpulse_open_standup", onClick)             ← a button click
//   router.event("app_home_opened", onHomeOpened)               ← an event from Slack (step 5)
//
// and mountRouters mounts them all on the app, like app.use("/api/...", router) in Sara7a's app.controller.js
import { cmd } from "./slackText.js";

export function Router() {
  const routes = { commands: new Map(), views: new Map(), actions: new Map(), events: new Map() };
  return {
    routes,
    /** /ourpulse <name>: the handlers run in order (middlewares, then the controller) */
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
    /** An event from Slack (like app_home_opened). Bolt acks events by itself */
    event(type, handler) {
      routes.events.set(type, handler);
      return this;
    },
  };
}

/**
 * Runs the handlers one after the other. Each middleware must call next() for the next one to run,
 * and if it doesn't (like teamManagerOnly when the user isn't allowed), the request stops there. Just like Express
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
 * Mounts all the routers on the app:
 * - one command (/ourpulse) reads the subcommand and sends it to its route
 * - all forms (app.view), all buttons (app.action) and all events (app.event)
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
    await ack(); // always first: Slack waits only 3 seconds

    // "/ourpulse link backend" → name = "link" and args = ["backend"]
    // filter(Boolean): "".split(/\s+/) returns [""], so we drop empty strings and the default kicks in
    const [name = "", ...args] = command.text.trim().split(/\s+/).filter(Boolean);

    // A Map, not a plain object: so "/ourpulse constructor" won't find Object.prototype.constructor
    const run = commands.get(name.toLowerCase());
    if (!run) {
      return respond(`I don't know ${cmd(name)} 🤔 Try ${cmd(`${slashCommand} help`)}`);
    }

    try {
      await run({ command, args, respond, client, logger });
    } catch (err) {
      // Like the global error handler in Sara7a: log the error, and reply to the user with a clear message
      logger.error(err);
      await respond("Something went wrong 😕 Please try again, and tell an admin if it keeps happening");
    }
  });
}

// An Express-style router for Slack: router.command("link", teamManagerOnly, linkTeamChannel)
import { cmd } from "./slackText.js";

export function Router() {
  const routes = { commands: new Map(), views: new Map(), actions: new Map(), events: new Map() };
  return {
    routes,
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
    event(type, handler) {
      routes.events.set(type, handler);
      return this;
    },
  };
}

// Runs the handlers in order. A middleware that doesn't call next() stops the request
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

// One /ourpulse command that hands off to the subcommands, plus every form, button and event
export function mountRouters(app, slashCommand, routers) {
  const commands = new Map();
  const registered = new Set();
  const once = (kind, id) => {
    if (registered.has(`${kind}:${id}`)) throw new Error(`${kind} "${id}" is registered twice`);
    registered.add(`${kind}:${id}`);
  };

  for (const { routes } of routers) {
    for (const [name, handlers] of routes.commands) {
      once("Subcommand", name);
      commands.set(name, chain(handlers));
    }
    for (const [callbackId, handler] of routes.views) {
      once("View", callbackId);
      app.view(callbackId, handler);
    }
    for (const [actionId, handler] of routes.actions) {
      once("Action", actionId);
      app.action(actionId, handler);
    }
    for (const [type, handler] of routes.events) {
      once("Event", type);
      app.event(type, handler);
    }
  }

  app.command(slashCommand, async ({ command, ack, respond, client, logger }) => {
    await ack(); // Slack shows an error if we don't ack within 3 seconds

    // "/ourpulse link backend" → name "link", args ["backend"]
    const [name = "", ...args] = command.text.trim().split(/\s+/).filter(Boolean);
    const run = commands.get(name.toLowerCase());
    if (!run) return respond(`I don't know ${cmd(name)} 🤔 Try ${cmd(`${slashCommand} help`)}`);

    try {
      await run({ command, args, respond, client, logger });
    } catch (err) {
      logger.error(err);
      await respond("Something went wrong 😕 Please try again, and tell an admin if it keeps happening");
    }
  });
}

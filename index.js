import { App } from "@slack/bolt";
import { env } from "./src/config/env.js";
import bootstrap from "./src/app.controller.js";
import { disconnectDB } from "./src/config/db.js";
import { startScheduler } from "./src/Utils/scheduler.js";
import { runReminderTick } from "./src/Modules/Reminders/reminder.controller.js";
import { runReportTick } from "./src/Modules/Reports/report.controller.js";

const app = new App({
  token: env.slackBotToken,
  appToken: env.slackAppToken,
  socketMode: true, // the bot connects out to Slack, so the server needs no public URL or open port
  logLevel: env.logLevel,
});

await bootstrap(app, { homeBanners: env.homeBanners });
await app.start();
console.log("⚡ OurPulse is running (Socket Mode)");

const scheduler = startScheduler({
  client: app.client,
  logger: app.logger,
  jobs: [runReminderTick, runReportTick],
});
console.log("⏰ Scheduler started: reminders + daily report (checks every minute)");

// Stop taking new work first, then close the database
async function shutdown(signal) {
  console.log(`${signal} received, stopping the scheduler, Slack and MongoDB...`);
  await scheduler.stop();
  await app.stop();
  await disconnectDB();
  process.exit(0);
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

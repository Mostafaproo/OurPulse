// Entry point (like index.js in Sara7a): creates the app, sets it up with bootstrap, and starts it
import { App } from "@slack/bolt";
import { env } from "./src/config/env.js";
import bootstrap from "./src/app.controller.js";
import { disconnectDB } from "./src/config/db.js";
import { startScheduler } from "./src/Utils/scheduler.js";
import { runReminderTick } from "./src/Modules/Reminders/reminder.controller.js";
import { runReportTick } from "./src/Modules/Reports/report.controller.js";
import { runWeeklyTick } from "./src/Modules/Weekly/weekly.controller.js";

const app = new App({
  token: env.slackBotToken, //    xoxb-: for calling the Web API
  appToken: env.slackAppToken, // xapp-: for opening the Socket Mode connection
  socketMode: true,
  logLevel: env.logLevel,
});

await bootstrap(app); // database + routes + error handler

await app.start(); // like app.listen in Sara7a (but no port: Socket Mode)
console.log("⚡ OurPulse is running (Socket Mode)");

// The scheduler starts after Slack: it needs both (the database to know who, and Slack to send).
// Every minute: reminders first, then the daily report, then the weekly summary (step 6)
const scheduler = startScheduler({
  client: app.client,
  logger: app.logger,
  jobs: [runReminderTick, runReportTick, runWeeklyTick],
});
console.log("⏰ Scheduler started: reminders + daily report + weekly summary (checks every minute)");

async function shutdown(signal) {
  console.log(`${signal} received, stopping the scheduler, Slack and MongoDB...`);
  await scheduler.stop(); //  1) no new reminders or reports
  await app.stop(); //        2) no new commands
  await disconnectDB(); //    3) then the database
  process.exit(0);
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

// نقطة البداية (زي index.js في Sara7a): ينشئ الـ app، ويجهّزه بـ bootstrap، ويشغّله
import { App } from "@slack/bolt";
import { env } from "./src/config/env.js";
import bootstrap from "./src/app.controller.js";
import { disconnectDB } from "./src/config/db.js";
import { startScheduler } from "./src/Utils/scheduler.js";
import { runReminderTick } from "./src/Modules/Reminders/reminder.controller.js";
import { runReportTick } from "./src/Modules/Reports/report.controller.js";

const app = new App({
  token: env.slackBotToken, //    xoxb-: للكلام مع Web API
  appToken: env.slackAppToken, // xapp-: لفتح اتصال Socket Mode
  socketMode: true,
  logLevel: env.logLevel,
});

await bootstrap(app); // الـ database + الـ routes + الـ error handler

await app.start(); // زي app.listen في Sara7a (بس من غير port: Socket Mode)
console.log("⚡ OurPulse is running (Socket Mode)");

// المنبّه بعد Slack: محتاج الاتنين (الـ database عشان يعرف مين، و Slack عشان يبعت).
// كل دقيقة: التذكير الأول، وبعدين الملخص
const scheduler = startScheduler({
  client: app.client,
  logger: app.logger,
  jobs: [runReminderTick, runReportTick],
});
console.log("⏰ Scheduler started: reminders + daily report (checks every minute)");

async function shutdown(signal) {
  console.log(`${signal} received, stopping the scheduler, Slack and MongoDB...`);
  await scheduler.stop(); //  1) مفيش تذكيرات ولا ملخصات جديدة
  await app.stop(); //        2) مفيش أوامر جديدة
  await disconnectDB(); //    3) وبعدين الـ database
  process.exit(0);
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

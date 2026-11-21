// bootstrap (like app.controller.js in Sara7a): connects the database, mounts the routes, and sets the global error handler
import connectDB from "./config/db.js";
import { mountRouters } from "./Utils/slackRouter.js";
import ourPulseRouter from "./Modules/OurPulse/ourpulse.route.js";
import teamRouter from "./Modules/Teams/team.route.js";
import standupRouter from "./Modules/Standup/standup.route.js";
import reminderRouter from "./Modules/Reminders/reminder.route.js";
import reportRouter from "./Modules/Reports/report.route.js";
import settingsRouter from "./Modules/Settings/settings.route.js";
import historyRouter from "./Modules/History/history.route.js";
import blockerRouter from "./Modules/Blockers/blocker.route.js";
import weeklyRouter from "./Modules/Weekly/weekly.route.js";
import timeOffRouter from "./Modules/TimeOff/timeoff.route.js";

const bootstrap = async (app) => {
  // Database first: if it's down, there's no point accepting commands we can't save
  await connectDB();

  // Like app.use("/api/auth", authRouter) in Sara7a: all commands live under /ourpulse,
  // and each router adds its own commands, forms, buttons and events
  mountRouters(app, "/ourpulse", [
    ourPulseRouter,
    teamRouter,
    standupRouter,
    reminderRouter,
    reportRouter,
    settingsRouter,
    historyRouter, //  step 6
    blockerRouter, //  step 6
    weeklyRouter, //   step 6
    timeOffRouter, //  step 6
  ]);

  // Global error handler: any error from a form or a button that nobody caught ends up here
  app.error(async (error) => {
    console.error("Global Error Handler:", error.code ?? "", error.original ?? error);
  });
};

export default bootstrap;

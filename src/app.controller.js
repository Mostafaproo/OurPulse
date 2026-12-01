import connectDB from "./config/db.js";
import { mountRouters } from "./Utils/slackRouter.js";
import { setHomeBanner } from "./Modules/Settings/settings.controller.js";
import ourPulseRouter from "./Modules/OurPulse/ourpulse.route.js";
import teamRouter from "./Modules/Teams/team.route.js";
import standupRouter from "./Modules/Standup/standup.route.js";
import reminderRouter from "./Modules/Reminders/reminder.route.js";
import reportRouter from "./Modules/Reports/report.route.js";
import settingsRouter from "./Modules/Settings/settings.route.js";

const bootstrap = async (app, { homeBanners } = {}) => {
  await connectDB(); // first: no point taking commands we can't save
  setHomeBanner(homeBanners);

  mountRouters(app, "/ourpulse", [ourPulseRouter, teamRouter, standupRouter, reminderRouter, reportRouter, settingsRouter]);

  // Errors from forms and buttons that no handler caught
  app.error(async (error) => {
    console.error("Global Error Handler:", error.code ?? "", error.original ?? error);
  });
};

export default bootstrap;

// bootstrap (زي app.controller.js في Sara7a): يوصل الـ database، ويركّب الـ routes، ويحط الـ global error handler
import connectDB from "./config/db.js";
import { mountRouters } from "./Utils/slackRouter.js";
import ourPulseRouter from "./Modules/OurPulse/ourpulse.route.js";
import teamRouter from "./Modules/Teams/team.route.js";
import standupRouter from "./Modules/Standup/standup.route.js";
import reminderRouter from "./Modules/Reminders/reminder.route.js";
import reportRouter from "./Modules/Reports/report.route.js";
import settingsRouter from "./Modules/Settings/settings.route.js";

const bootstrap = async (app) => {
  // الـ database الأول: لو مش شغالة، مفيش لازمة نستقبل أوامر مش هنعرف نحفظها
  await connectDB();

  // زي app.use("/api/auth", authRouter) في Sara7a: كل الأوامر تحت /ourpulse،
  // وكل router بيضيف أوامره وفورمزه وزرايره و events بتاعته
  mountRouters(app, "/ourpulse", [ourPulseRouter, teamRouter, standupRouter, reminderRouter, reportRouter, settingsRouter]);

  // global error handler: أي error يطلع من فورم أو زرار ومحدش مسكه بيوصل هنا
  app.error(async (error) => {
    console.error("Global Error Handler:", error.code ?? "", error.original ?? error);
  });
};

export default bootstrap;

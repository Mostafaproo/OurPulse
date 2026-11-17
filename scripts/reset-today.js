// أداة للتجربة بس: تمسح طوابير وتذكيرات وملخص النهارده لتيم، كأن اليوم لسه بادئ.
// كده تقدر تجرّب التذكير والملخص أكتر من مرة في نفس اليوم.
// ⚠️ متستخدمهاش على data حقيقية: بتمسح طوابير **كل** أعضاء التيم النهارده
//
// الاستخدام:  node --env-file=.env scripts/reset-today.js <team>
// مثال:       node --env-file=.env scripts/reset-today.js testing
import connectDB, { disconnectDB } from "../src/config/db.js";
import StandupModel from "../src/Database/Models/standup.model.js";
import ReminderModel from "../src/Database/Models/reminder.model.js";
import ReportModel from "../src/Database/Models/report.model.js";
import { findTeamByKey } from "../src/Modules/Teams/team.service.js";
import { dayIn } from "../src/Utils/day.js";

const [key] = process.argv.slice(2);
if (!key) {
  console.error("Usage: node --env-file=.env scripts/reset-today.js <team>");
  process.exit(1);
}

await connectDB();
try {
  const team = await findTeamByKey(key);
  if (!team) {
    console.error(`No team "${key}"`);
    process.exitCode = 1;
  } else {
    const day = dayIn(team.timezone);
    const filter = { team: team._id, day };
    const standups = await StandupModel.deleteMany(filter);
    const reminders = await ReminderModel.deleteMany(filter);
    const reports = await ReportModel.deleteMany(filter);
    console.log(
      `${team.key} ${day}: deleted ${standups.deletedCount} standup(s), ${reminders.deletedCount} reminder(s), ${reports.deletedCount} report(s)`,
    );
    console.log("Messages already posted in Slack stay there (delete them by hand if you want).");
  }
} finally {
  await disconnectDB();
}

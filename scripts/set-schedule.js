// Testing tool: changes a team's reminder time without Compass (until we build settings in Slack in step 5)
//
// Usage:   node --env-file=.env scripts/set-schedule.js <team> <HH:mm> [followUpMinutes]
// Example: node --env-file=.env scripts/set-schedule.js testing 15:30 2
// Undo:    node --env-file=.env scripts/set-schedule.js testing 10:00 60
import connectDB, { disconnectDB } from "../src/config/db.js";
import TeamModel from "../src/Database/Models/team.model.js";
import { scheduleOf } from "../src/Modules/Reminders/reminder.schedule.js";

const [key, time, followUp] = process.argv.slice(2);
if (!key || !time) {
  console.error("Usage: node --env-file=.env scripts/set-schedule.js <team> <HH:mm> [followUpMinutes]");
  process.exit(1);
}

await connectDB();
try {
  const update = { "schedule.time": time };
  if (followUp !== undefined) update["schedule.followUpAfterMinutes"] = Number(followUp);

  // runValidators: so "9:5" or "25:00" are rejected by the same rules as the model
  const team = await TeamModel.findOneAndUpdate(
    { key: key.toLowerCase() },
    { $set: update },
    { returnDocument: "after", runValidators: true },
  ).lean();

  if (!team) {
    console.error(`No team "${key}". Teams: ${(await TeamModel.distinct("key")).join(", ")}`);
    process.exitCode = 1;
  } else {
    const schedule = scheduleOf(team);
    console.log(
      `${team.key}: days ${schedule.days.join(",")} at ${schedule.time}, follow-up +${schedule.followUpAfterMinutes}m, members: ${team.members.length}`,
    );
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}

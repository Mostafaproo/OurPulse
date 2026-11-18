// Testing tool: changes a team's settings from the terminal, without Compass.
// Usage: node --env-file=.env scripts/set-team.js <team> <field=value>...   (e.g. frontend report.time=15:30 report.mode=async)
import connectDB, { disconnectDB } from "../src/config/db.js";
import TeamModel from "../src/Database/Models/team.model.js";
import { scheduleOf } from "../src/Modules/Reminders/reminder.schedule.js";
import { reportOf } from "../src/Modules/Reports/report.schedule.js";

// Allowed fields only. Why? In an update, Mongoose ignores any field that isn't in the schema (strict mode)
// without saying anything, so a typo like report.tme=12:00 would pass as if it had worked
const FIELDS = {
  "schedule.enabled": "boolean",
  "schedule.days": "days",
  "schedule.time": "string",
  "schedule.followUpAfterMinutes": "number",
  "report.enabled": "boolean",
  "report.mode": "string",
  "report.time": "string",
  "report.style": "string",
};

function parse(type, raw) {
  if (type === "boolean") return raw === "true";
  if (type === "number") return Number(raw);
  if (type === "days") return raw.split(",").map(Number);
  return raw;
}

const [key, ...pairs] = process.argv.slice(2);
if (!key || pairs.length === 0) {
  console.error("Usage: node --env-file=.env scripts/set-team.js <team> <field=value> [field=value ...]");
  console.error(`Fields: ${Object.keys(FIELDS).join(", ")}`);
  process.exit(1);
}

const update = {};
for (const pair of pairs) {
  const [field, raw] = pair.split("=");
  if (!FIELDS[field] || raw === undefined) {
    console.error(`Unknown field or missing value: "${pair}". Fields: ${Object.keys(FIELDS).join(", ")}`);
    process.exit(1);
  }
  update[field] = parse(FIELDS[field], raw);
}

await connectDB();
try {
  // runValidators: values are checked with the same rules as the model ("25:00" and report.mode=xyz are rejected)
  const team = await TeamModel.findOneAndUpdate(
    { key: key.toLowerCase() },
    { $set: update },
    { returnDocument: "after", runValidators: true },
  ).lean();

  if (!team) {
    console.error(`No team "${key}". Teams: ${(await TeamModel.distinct("key")).join(", ")}`);
    process.exitCode = 1;
  } else {
    console.log(`${team.key}:`);
    console.log("  schedule:", JSON.stringify(scheduleOf(team)));
    console.log("  report:  ", JSON.stringify(reportOf(team)));
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}

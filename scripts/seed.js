// Creates the default teams (Testing, Frontend, Backend) if missing, and gives old teams the default settings they lack.
// Safe to run again: it never deletes or changes anything that already exists.
import connectDB, { disconnectDB } from "../src/config/db.js";
import { DEFAULT_TEAMS } from "../src/config/defaults.js";
import { seedTeams, backfillTeamSettings, listTeams } from "../src/Modules/Teams/team.service.js";

await connectDB();
try {
  const created = await seedTeams(DEFAULT_TEAMS);
  console.log(created.length > 0 ? `Created teams: ${created.join(", ")}` : "All default teams already exist");

  const backfilled = await backfillTeamSettings();
  if (backfilled.schedule > 0) console.log(`Added the default reminder schedule to ${backfilled.schedule} old team(s)`);
  if (backfilled.report > 0) console.log(`Added the default daily report settings to ${backfilled.report} old team(s)`);
  if (backfilled.leads > 0) console.log(`Added an empty leads list to ${backfilled.leads} old team(s)`);
  if (backfilled.weekly > 0) console.log(`Added the default weekly summary settings to ${backfilled.weekly} old team(s)`);

  for (const team of await listTeams()) {
    const { schedule, report } = team;
    console.log(
      `- ${team.key.padEnd(9)} channel: ${(team.channelId ?? "not linked").padEnd(12)} members: ${team.members.length}` +
        `  reminders: ${schedule.enabled ? `${schedule.time} (+${schedule.followUpAfterMinutes}m)` : "off"}` +
        `  report: ${report.enabled ? `${report.mode} at ${report.time}, ${report.style}` : "off"}`,
    );
  }
} finally {
  await disconnectDB();
}

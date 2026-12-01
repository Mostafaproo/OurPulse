// Creates the default teams if they're missing. Safe to run again: it never changes existing teams
import connectDB, { disconnectDB } from "../src/config/db.js";
import { DEFAULT_TEAMS } from "../src/config/defaults.js";
import { seedTeams, listTeams } from "../src/Modules/Teams/team.service.js";

await connectDB();
try {
  const created = await seedTeams(DEFAULT_TEAMS);
  console.log(created.length > 0 ? `Created teams: ${created.join(", ")}` : "All default teams already exist");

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

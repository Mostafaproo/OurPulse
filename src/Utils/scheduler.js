// The scheduler: every minute it runs all the timed jobs (reminders and reports), one after the other
import cron from "node-cron";

export const startScheduler = ({ client, logger, jobs }) =>
  // "* * * * *" = every minute (at second 0)
  cron.schedule(
    "* * * * *",
    async () => {
      for (const job of jobs) {
        try {
          await job({ client, logger });
        } catch (err) {
          // A job crashed? The rest carry on, and the next minute will try again
          logger.error(`Scheduled job ${job.name} failed:`, err);
        }
      }
    },
    {
      name: "ourpulse-scheduler",
      noOverlap: true, // if one run takes longer than a minute, the next one doesn't start on top of it
    },
  );

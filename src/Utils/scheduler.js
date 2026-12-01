import cron from "node-cron";

// Once a minute, run every job one after the other
export const startScheduler = ({ client, logger, jobs }) =>
  cron.schedule(
    "* * * * *",
    async () => {
      for (const job of jobs) {
        try {
          await job({ client, logger });
        } catch (err) {
          logger.error(`Scheduled job ${job.name} failed:`, err); // the other jobs still run, and this one retries next minute
        }
      }
    },
    { name: "ourpulse-scheduler", noOverlap: true }, // a slow run never overlaps the next one
  );

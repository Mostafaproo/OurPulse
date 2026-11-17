// المنبّه: كل دقيقة بيشغّل كل الشغل اللي ليه ميعاد (التذكير والملخص)، واحد ورا التاني
import cron from "node-cron";

export const startScheduler = ({ client, logger, jobs }) =>
  // "* * * * *" = كل دقيقة (في الثانية 0)
  cron.schedule(
    "* * * * *",
    async () => {
      for (const job of jobs) {
        try {
          await job({ client, logger });
        } catch (err) {
          // job وقعت؟ الباقي يكمّل، والدقيقة الجاية هتحاول تاني
          logger.error(`Scheduled job ${job.name} failed:`, err);
        }
      }
    },
    {
      name: "ourpulse-scheduler",
      noOverlap: true, // لو دقيقة خدت وقت أطول من دقيقة، اللي بعدها متبدأش فوقها
    },
  );

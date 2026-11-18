// Reads the env once and checks it's valid before anything starts (fail fast)

function required(name, prefix) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing ${name} in .env`);
  }
  if (!value.startsWith(prefix)) {
    throw new Error(`${name} must start with "${prefix}" (got "${value.slice(0, 5)}...")`);
  }
  return value;
}

const LOG_LEVELS = ["debug", "info", "warn", "error"];
const logLevel = process.env.LOG_LEVEL?.trim() || "info";
if (!LOG_LEVELS.includes(logLevel)) {
  throw new Error(`LOG_LEVEL must be one of: ${LOG_LEVELS.join(", ")}`);
}

// 127.0.0.1, not localhost: since Node 17, localhost may resolve to ::1 (IPv6),
// and MongoDB on this machine listens on 127.0.0.1 only
const DEFAULT_MONGODB_URI = "mongodb://127.0.0.1:27017/ourpulse";
const mongoUri = process.env.MONGODB_URI?.trim() || DEFAULT_MONGODB_URI;
if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
  throw new Error('MONGODB_URI must start with "mongodb://" or "mongodb+srv://"');
}

export const env = Object.freeze({
  slackBotToken: required("SLACK_BOT_TOKEN", "xoxb-"),
  slackAppToken: required("SLACK_APP_TOKEN", "xapp-"),
  logLevel,
  mongoUri,
});

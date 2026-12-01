// Read and check the env once, so a missing token stops the bot right at startup

function required(name, prefix) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name} in .env`);
  if (!value.startsWith(prefix)) throw new Error(`${name} must start with "${prefix}" (got "${value.slice(0, 5)}...")`);
  return value;
}

const LOG_LEVELS = ["debug", "info", "warn", "error"];
const logLevel = process.env.LOG_LEVEL?.trim() || "info";
if (!LOG_LEVELS.includes(logLevel)) throw new Error(`LOG_LEVEL must be one of: ${LOG_LEVELS.join(", ")}`);

// 127.0.0.1, not localhost: Node may turn localhost into ::1 (IPv6), and local MongoDB listens on IPv4
const DEFAULT_MONGODB_URI = "mongodb://127.0.0.1:27017/ourpulse";
const mongoUri = process.env.MONGODB_URI?.trim() || DEFAULT_MONGODB_URI;
if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) throw new Error('MONGODB_URI must start with "mongodb://" or "mongodb+srv://"');

// Optional pictures for the Home tab. A bad link is skipped with a warning; Slack shows 10 at most
const homeBanners = (process.env.HOME_BANNER_URL ?? "")
  .split(",")
  .map((url) => url.trim())
  .filter((url) => url && isValidBannerLink(url))
  .slice(0, 10);

function isValidBannerLink(url) {
  let problem = null;
  if (!url.startsWith("https://") || !URL.canParse(url)) problem = "it must be a full link that starts with https://";
  else if (url.includes(".slack.com/archives/")) problem = "this links to a message. Open the picture → ⋮ → Copy link to file";

  if (problem) console.warn(`⚠️ HOME_BANNER_URL: skipped "${url}": ${problem}`);
  return !problem;
}

export const env = Object.freeze({
  slackBotToken: required("SLACK_BOT_TOKEN", "xoxb-"),
  slackAppToken: required("SLACK_APP_TOKEN", "xapp-"),
  logLevel,
  mongoUri,
  homeBanners,
});

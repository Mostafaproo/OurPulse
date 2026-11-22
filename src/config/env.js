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

// Optional: the pictures on top of the Home tab, links separated by commas (1 = one picture, 2 to 10 = a carousel).
// They're only pictures, so a wrong link is skipped with a warning instead of stopping the bot
const MAX_HOME_BANNERS = 10; // a Slack carousel holds up to 10 cards
const homeBanners = [];
for (const url of (process.env.HOME_BANNER_URL ?? "").split(",").map((u) => u.trim()).filter(Boolean)) {
  const problem = bannerLinkProblem(url);
  if (problem) console.warn(`⚠️ HOME_BANNER_URL: skipped "${url}": ${problem}`);
  else homeBanners.push(url);
}
if (homeBanners.length > MAX_HOME_BANNERS) {
  console.warn(`⚠️ HOME_BANNER_URL: only the first ${MAX_HOME_BANNERS} links are used (a carousel holds ${MAX_HOME_BANNERS})`);
  homeBanners.length = MAX_HOME_BANNERS;
}

/** Why a picture link can't work, or null if it looks fine */
function bannerLinkProblem(url) {
  if (!url.startsWith("https://") || !URL.canParse(url)) return "it must be a full link that starts with https://";
  if (/\.slack\.com\/archives\//.test(url)) {
    return "this is a link to a message, not to the picture. Hover over the picture itself → ⋮ → Copy link to file (it has /files/ in it)";
  }
  return null;
}

export const env = Object.freeze({
  slackBotToken: required("SLACK_BOT_TOKEN", "xoxb-"),
  slackAppToken: required("SLACK_APP_TOKEN", "xapp-"),
  logLevel,
  mongoUri,
  homeBanners,
});

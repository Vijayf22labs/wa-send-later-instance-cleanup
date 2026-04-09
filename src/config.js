const requireEnv = (key) => {
  const v = process.env[key];
  if (!v) throw new Error(`Missing required env var: ${key}`);
  return v;
};

const getEnv = (key, fallback = undefined) => {
  const v = process.env[key];
  return v == null || v === "" ? fallback : v;
};

const getEnvBool = (key, fallback = false) => {
  const raw = getEnv(key, "");
  if (!raw) return fallback;
  return ["true", "1", "yes", "y", "on"].includes(String(raw).toLowerCase());
};

const getPositiveInt = (key, fallback) => {
  const raw = getEnv(key, "");
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${key} must be a number >= 0`);
  return Math.floor(n);
};

const getPositiveIntAtLeast1 = (key, fallback) => {
  const n = getPositiveInt(key, fallback);
  if (n < 1) throw new Error(`${key} must be >= 1`);
  return n;
};

module.exports = {
  port: Number(getEnv("PORT", "3000")),
  mongoUri: requireEnv("MONGODB_URI"),
  codechatApiBaseUrl: requireEnv("CODECHAT_API"),
  codechatApiKey: requireEnv("CODECHAT_API_KEY"),
  runEveryDays: getPositiveIntAtLeast1("RUN_EVERY_DAYS", 1),
  cronEnable: getEnvBool("CRON_ENABLE", true),
  instanceDelayMs: getPositiveInt("INSTANCE_DELAY_MS", 0),
  slackDrainWebhook: getEnv("SLACK_DRAIN_WEBHOOK", ""),
  dryRun: getEnv("DRY_RUN", "false").toLowerCase() === "true"
};


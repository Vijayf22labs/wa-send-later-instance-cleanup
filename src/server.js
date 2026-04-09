require("dotenv").config();

const express = require("express");

const config = require("./config");
const { connectMongo } = require("./mongo");
const { runCleanupOnce } = require("./cleanup");
const { postSlackWebhook, buildCleanupSummary } = require("./slack");

async function main() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  const mongoClient = await connectMongo({ mongoUri: config.mongoUri });
  const db = mongoClient.db();

  const runCleanup = async () => {
    const startedAt = Date.now();
    console.log(`[cleanup] run started at=${new Date().toISOString()} dryRun=${config.dryRun}`);
    const out = await runCleanupOnce({
      db,
      codechatApiBaseUrl: config.codechatApiBaseUrl,
      codechatApiKey: config.codechatApiKey,
      instanceDelayMs: config.instanceDelayMs,
      dryRun: config.dryRun
    });
    const deleted = out.results.filter((r) => r.action === "deleted").length;
    const eligible = out.results.filter((r) => r.action === "dry_run_delete").length;
    console.log(
      `[cleanup] scanned=${out.scanned} deleted=${deleted} eligible(dryRun)=${eligible} tookMs=${Date.now() - startedAt} at=${new Date().toISOString()}`
    );
    return out;
  };

  app.get("/health", (req, res) => {
    res.json({
      ok: true,
      scheduler: {
        enabled: config.cronEnable,
        mode: "every_n_days",
        runEveryDays: config.runEveryDays
      },
      instanceDelayMs: config.instanceDelayMs,
      dryRun: config.dryRun
    });
  });

  app.post("/cleanup/run", async (req, res) => {
    try {
      const out = await runCleanup();
      res.json(out);
    } catch (e) {
      res.status(500).json({
        error: e?.message || "cleanup failed",
        status: e?.status || null,
        payload: e?.payload || null
      });
    }
  });

  if (config.cronEnable) {
    const intervalMs = config.runEveryDays * 24 * 60 * 60 * 1000;
    console.log(`[scheduler] enabled: every ${config.runEveryDays} day(s) (interval)`);

    const tick = () => {
      console.log(`[scheduler] tick at=${new Date().toISOString()}`);
      runCleanup()
        .then(async (out) => {
          if (!config.slackDrainWebhook) return;
          try {
            await postSlackWebhook(config.slackDrainWebhook, buildCleanupSummary({ out, dryRun: config.dryRun }));
          } catch (e) {
            console.error("[slack] notify failed", e?.message || e);
          }
        })
        .catch((e) => console.error("[cleanup] failed", e?.message || e));
    };
    tick();
    setInterval(tick, intervalMs);
  } else {
    console.log("[scheduler] disabled (CRON_ENABLE=false). Use POST /cleanup/run to run manually.");
  }

  app.listen(config.port, () => {
    console.log(`instance-cleanup listening on :${config.port}`);
  });
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});


const { createCodechatClient } = require("./codechatClient");

function pickToken(instance) {
  return instance?.Auth?.token || null;
}

function isOnline(status) {
  return String(status || "").toUpperCase() === "ONLINE";
}

function isOffline(status) {
  return String(status || "").toUpperCase() === "OFFLINE";
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function shouldDeleteForInstance({ db, instanceName, logger }) {
  const users = db.collection("users");

  const withMessagesCount = await users.countDocuments({
    instance_id: instanceName,
    "messages.0": { $exists: true }
  });

  logger?.log?.(`[cleanup][mongo] instance=${instanceName} docsWithNonEmptyMessages=${withMessagesCount}`);
  return withMessagesCount === 0;
}

async function deleteMongoData({ db, instanceName }) {
  const users = db.collection("users");
  const instances = db.collection("instances");

  const usersRes = await users.deleteMany({ instance_id: instanceName });
  const instancesRes = await instances.deleteMany({ uuid: instanceName });

  return {
    usersDeleted: usersRes.deletedCount,
    instancesDeleted: instancesRes.deletedCount
  };
}

async function runCleanupOnce({
  db,
  codechatApiBaseUrl,
  codechatApiKey,
  instanceDelayMs = 0,
  dryRun = false,
  logger = console
}) {
  const codechat = createCodechatClient({ baseUrl: codechatApiBaseUrl, apiKey: codechatApiKey });

  const instances = await codechat.fetchInstances();
  if (!Array.isArray(instances)) {
    throw new Error("Unexpected response from fetchInstances (expected array).");
  }

  const results = [];
  logger.log?.(
    `[cleanup] fetched ${instances.length} instances; instanceDelayMs=${instanceDelayMs} dryRun=${dryRun}`
  );

  for (let i = 0; i < instances.length; i++) {
    const inst = instances[i];
    const name = inst?.name;
    const connectionStatus = inst?.connectionStatus;
    const token = pickToken(inst);
    const current = i + 1;
    const remaining = instances.length - current;
    const percent = Math.round((current / Math.max(instances.length, 1)) * 100);

    logger.log?.(
      `\n➡ Processing instance ${current}/${instances.length} (${percent}%) - ${remaining} remaining\n   Instance: ${name || "?"} (Status: ${connectionStatus || "UNKNOWN"})`
    );

    if (!name || !token) {
      results.push({ name: name || null, action: "skip", reason: "missing name/token" });
      logger.log?.(`[cleanup][${i + 1}/${instances.length}] skip name=${name || "?"} reason=missing_name_or_token`);
      if (instanceDelayMs > 0 && i < instances.length - 1) await sleep(instanceDelayMs);
      continue;
    }

    if (isOnline(connectionStatus)) {
      results.push({ name, action: "skip", reason: `status ${connectionStatus || "UNKNOWN"}` });
      logger.log?.(
        `[cleanup][${i + 1}/${instances.length}] skip name=${name} reason=status_${connectionStatus || "UNKNOWN"}`
      );
      if (instanceDelayMs > 0 && i < instances.length - 1) await sleep(instanceDelayMs);
      continue;
    }

    if (!isOffline(connectionStatus)) {
      results.push({ name, action: "skip", reason: `status ${connectionStatus || "UNKNOWN"}` });
      logger.log?.(
        `[cleanup][${i + 1}/${instances.length}] skip name=${name} reason=status_${connectionStatus || "UNKNOWN"}`
      );
      if (instanceDelayMs > 0 && i < instances.length - 1) await sleep(instanceDelayMs);
      continue;
    }

    const canDelete = await shouldDeleteForInstance({ db, instanceName: name, logger });
    if (!canDelete) {
      results.push({ name, action: "skip", reason: "has messages" });
      logger.log?.(`[cleanup][${i + 1}/${instances.length}] skip name=${name} reason=has_messages`);
      if (instanceDelayMs > 0 && i < instances.length - 1) await sleep(instanceDelayMs);
      continue;
    }

    if (dryRun) {
      results.push({ name, action: "dry_run_delete", reason: "eligible" });
      logger.log?.(`[cleanup][${i + 1}/${instances.length}] eligible name=${name} action=dry_run_delete`);
      if (instanceDelayMs > 0 && i < instances.length - 1) await sleep(instanceDelayMs);
      continue;
    }

    logger.log?.("  - Making logout request...");
    try {
      await codechat.logoutInstance({ name, token });
      logger.log?.("  - Logout completed ✓");
    } catch (e) {
      logger.warn?.("logoutInstance failed", { name, status: e?.status, payload: e?.payload });
      results.push({ name, action: "warn", reason: "logout failed", errorStatus: e?.status || null });
      logger.log?.(`[cleanup][${i + 1}/${instances.length}] warn name=${name} reason=logout_failed`);
    }

    logger.log?.("  - Proceeding to delete instance...");
    try {
      await codechat.deleteInstance({ name, token, force: true });
      logger.log?.("  - Delete completed ✓");
    } catch (e) {
      logger.warn?.("deleteInstance failed", { name, status: e?.status, payload: e?.payload });
      results.push({ name, action: "skip", reason: "delete api failed", errorStatus: e?.status || null });
      logger.log?.(`[cleanup][${i + 1}/${instances.length}] skip name=${name} reason=delete_api_failed`);
      if (instanceDelayMs > 0 && i < instances.length - 1) await sleep(instanceDelayMs);
      continue;
    }

    const mongoDelete = await deleteMongoData({ db, instanceName: name });
    results.push({ name, action: "deleted", mongo: mongoDelete });
    logger.log?.(
      `[cleanup][${i + 1}/${instances.length}] deleted name=${name} usersDeleted=${mongoDelete.usersDeleted} instancesDeleted=${mongoDelete.instancesDeleted}`
    );

    if (instanceDelayMs > 0 && i < instances.length - 1) {
      await sleep(instanceDelayMs);
    }
  }

  return {
    scanned: instances.length,
    results
  };
}

module.exports = { runCleanupOnce };


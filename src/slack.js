async function postSlackWebhook(webhookUrl, payload) {
  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(`Slack webhook failed HTTP ${res.status}`);
    err.status = res.status;
    err.payload = text;
    throw err;
  }
}

function buildCleanupSummary({ out, dryRun }) {
  const byAction = out.results.reduce((acc, r) => {
    const k = r.action || "unknown";
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});

  const deleted = byAction.deleted || 0;
  const eligible = byAction.dry_run_delete || 0;
  const skipped = byAction.skip || 0;

  const lines = [
    `*Instance cleanup finished*`,
    `- scanned: *${out.scanned}*`,
    `- deleted: *${deleted}*`,
    `- skipped: *${skipped}*`
  ];

  if (dryRun) lines.push(`- dryRun eligible: *${eligible}*`);

  return {
    text: lines.join("\n")
  };
}

module.exports = { postSlackWebhook, buildCleanupSummary };


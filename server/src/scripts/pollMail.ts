// Entry point for the scheduled Gmail poll — run as a standalone process by the
// hourly GitHub Actions workflow (.github/workflows/poll-mail.yml → `npm run
// poll-mail`), NOT called over HTTP. Running it as a standalone process instead
// of an API endpoint means the batch scan is never tied to a live request/
// response cycle, and needs no separate auth scheme the way a network-reachable
// trigger endpoint would.
import { scanAllConnectedMailUsers } from "../modules/googleMail/googleMailPollingService.js";
import { enableCrossProcessPacing } from "../modules/ai/aiGateway.js";

async function main() {
  // This is the one process that opts into cross-process AI pacing — it's the
  // only one capable of firing many Gemini calls back-to-back in a loop. See
  // aiGateway.ts for why the 4 live interactive AI features never do this.
  enableCrossProcessPacing();
  console.log("[mailPoll] cross-process AI pacing: enabled");

  const startedAt = Date.now();
  const summary = await scanAllConnectedMailUsers();
  const durationMs = Date.now() - startedAt;

  const totalScanned = summary.results.reduce(
    (sum, result) => sum + (result.status === "ok" ? result.scanned : 0),
    0
  );
  const totalCreated = summary.results.reduce(
    (sum, result) => sum + (result.status === "ok" ? result.created : 0),
    0
  );
  const totalErrored = summary.results.reduce(
    (sum, result) => sum + (result.status === "ok" ? result.errored : 0),
    0
  );

  console.log(
    `[mailPoll] processed ${summary.usersProcessed} user(s), ${summary.usersFailed} failed, ` +
      `${summary.usersSkippedExpired} skipped (expired connection), ` +
      `${totalScanned} email(s) scanned, ${totalCreated} notification(s) created, ` +
      `${totalErrored} message(s) errored, ${durationMs}ms`
  );
  const failures = summary.results.filter((result) => result.status === "error");
  if (failures.length > 0) {
    console.log("[mailPoll] failures:", JSON.stringify(failures));
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    // An error escaping scanAllConnectedMailUsers means something broke
    // before per-user isolation even kicked in (e.g. couldn't list
    // connections) — a real infra problem, so exit non-zero to surface as a
    // failed run in Render's cron dashboard.
    console.error("[mailPoll] batch run crashed:", err);
    process.exit(1);
  });

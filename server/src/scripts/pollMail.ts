// Entry point for the scheduled Gmail poll — meant to be run directly by a
// Render Cron Job (`node dist/scripts/pollMail.js`), NOT called over HTTP.
// Running it as a standalone process instead of an API endpoint means the
// batch scan is never tied to a live request/response cycle, and needs no
// separate auth scheme the way a network-reachable trigger endpoint would.
import { scanAllConnectedMailUsers } from "../modules/googleMail/googleMailPollingService.js";

async function main() {
  const summary = await scanAllConnectedMailUsers();
  console.log(
    `[mailPoll] processed ${summary.usersProcessed} user(s), ${summary.usersFailed} failed`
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

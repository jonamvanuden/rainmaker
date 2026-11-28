/**
 * Rainmaker — FireDontHire's writer agent.
 *
 *   node src/index.ts serve            dashboard + scheduler (what the systemd service runs)
 *   node src/index.ts run              one real run now: claim idea → write → save draft
 *   node src/index.ts dry-run [topic]  write without claiming or saving (output in the run log)
 *   node src/index.ts check            verify config, database and site API
 *   node src/index.ts migrate          apply database migrations
 */
import { config } from "./config.ts";
import { closeDb, migrate, q } from "./db.ts";
import { fdh } from "./fdh.ts";
import { recoverStaleRuns, runAndWait } from "./runner.ts";
import { startScheduler } from "./scheduler.ts";
import { startServer } from "./server.ts";

const [cmd = "serve", ...rest] = process.argv.slice(2);

async function main() {
  switch (cmd) {
    case "serve": {
      await migrate();
      await recoverStaleRuns();
      startServer();
      startScheduler();
      return; // keep running
    }
    case "migrate":
      await migrate();
      break;
    case "check": {
      await migrate();
      console.log("✅ Database OK");
      const ctx = await fdh.context();
      console.log(`✅ FireDontHire API OK — ${ctx.posts.length} posts`);
      config.llm.apiKey();
      console.log(`✅ LLM configured: ${config.llm.provider} / ${config.llm.model}`);
      config.dashboard.user();
      config.dashboard.password();
      console.log("✅ Dashboard login configured");
      break;
    }
    case "run":
    case "dry-run": {
      await migrate();
      const id = await runAndWait({ trigger: "cli", dryRun: cmd === "dry-run", topic: rest.join(" ") || undefined });
      const [run] = await q("select status, log from runs where id = $1", [id]);
      console.log(`\nRun #${id}: ${run.status}`);
      if (cmd === "dry-run") console.log(run.log);
      break;
    }
    default:
      console.error(`Unknown command "${cmd}". Use: serve | run | dry-run | check | migrate`);
      process.exitCode = 1;
  }
  await closeDb();
}

main().catch(async (e) => {
  console.error(e instanceof Error ? e.message : e);
  await closeDb().catch(() => {});
  process.exit(1);
});

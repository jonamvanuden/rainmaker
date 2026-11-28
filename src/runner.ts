import { config } from "./config.ts";
import { q } from "./db.ts";
import { fdh, type Idea } from "./fdh.ts";
import { estimateCost } from "./llm.ts";
import { notify } from "./notify.ts";
import { writeArticle } from "./writer.ts";

export type Trigger = "schedule" | "manual" | "cli";

let busy = false;
export const isBusy = () => busy;

const COLUMNS = new Set([
  "status",
  "idea_id",
  "idea_title",
  "post_id",
  "post_title",
  "edit_url",
  "words",
  "model",
  "input_tokens",
  "output_tokens",
  "cost_usd",
  "error",
  "log",
]);

async function updateRun(id: number, patch: Record<string, unknown>, finish = false) {
  const keys = Object.keys(patch).filter((k) => COLUMNS.has(k));
  const sets = keys.map((k, i) => `${k} = $${i + 2}`);
  if (finish) sets.push("finished_at = now()");
  if (!sets.length) return;
  await q(`update runs set ${sets.join(", ")} where id = $1`, [id, ...keys.map((k) => patch[k])]);
}

/** Marks runs left "running" by a crash/restart as failed. */
export async function recoverStaleRuns() {
  await q(
    "update runs set status = 'failed', error = coalesce(error, 'Interrupted (service restarted)'), finished_at = now() where status = 'running'"
  );
}

/**
 * Starts a run and returns its id immediately; the work continues in the background.
 * Throws if another run is in progress.
 */
export async function startRun(opts: { trigger: Trigger; dryRun?: boolean; topic?: string }): Promise<number> {
  if (busy) throw new Error("A run is already in progress.");
  busy = true;
  let id: number;
  try {
    const rows = await q<{ id: number }>(
      "insert into runs (agent, trigger, status, dry_run, model) values ('rainmaker', $1, 'running', $2, $3) returning id",
      [opts.trigger, Boolean(opts.dryRun), config.llm.model]
    );
    id = rows[0].id;
  } catch (e) {
    busy = false;
    throw e;
  }
  execute(id, opts).finally(() => {
    busy = false;
  });
  return id;
}

/** Runs to completion (for CLI use). */
export async function runAndWait(opts: { trigger: Trigger; dryRun?: boolean; topic?: string }) {
  const id = await startRun(opts);
  while (busy) await new Promise((r) => setTimeout(r, 500));
  return id;
}

async function execute(id: number, opts: { trigger: Trigger; dryRun?: boolean; topic?: string }) {
  const lines: string[] = [];
  const log = (msg: string) => {
    const line = `[${new Date().toISOString().slice(11, 19)}] ${msg}`;
    lines.push(line);
    console.log(`run #${id} ${line}`);
  };
  const patch: Record<string, unknown> = {};
  let idea: Idea | null = null;

  try {
    log(`Started (${opts.trigger}${opts.dryRun ? ", dry run" : ""}) with ${config.llm.provider}/${config.llm.model}`);
    const ctx = await fdh.context();
    log(`Site context: ${ctx.posts.length} posts, ${ctx.tags.length} tags`);

    if (opts.dryRun) {
      idea = {
        id: "dry-run",
        fromStage: "inbox",
        title: opts.topic?.trim() || "Why AI agents fail in month two",
        notes: "",
        narrative: null,
        category: null,
        tags: [],
        targetDate: null,
      };
    } else {
      idea = await fdh.claim();
      if (!idea) {
        log("Backlog is empty.");
        patch.status = "empty";
        await notify("🌵 Rainmaker: backlog is empty — add ideas to the Ideas board.");
        return;
      }
      log(`Claimed idea #${idea.id} from ${idea.fromStage}: ${idea.title}`);
    }
    patch.idea_id = String(idea.id);
    patch.idea_title = idea.title;

    const { article, inputTokens, outputTokens } = await writeArticle(idea, ctx, log);
    patch.words = article.words;
    patch.input_tokens = inputTokens;
    patch.output_tokens = outputTokens;
    patch.cost_usd = estimateCost(inputTokens, outputTokens).toFixed(4);
    patch.post_title = article.title;
    log(`Wrote “${article.title}” — ${article.words} words, category ${article.category}, tags ${article.tags.join(", ")}`);

    if (opts.dryRun) {
      log(`\n----- DRY RUN OUTPUT -----\n# ${article.title}\n\n${article.markdown}\n\nExcerpt: ${article.excerpt}\nTweet: ${article.tweet}`);
      patch.status = "dry-run";
      return;
    }

    const draft = await fdh.createDraft({
      title: article.title,
      markdown: article.markdown,
      excerpt: article.excerpt,
      category: article.category,
      tags: article.tags,
      narrative: idea.narrative,
      tweetText: article.tweet,
      ideaId: idea.id,
    });
    patch.post_id = String(draft.id);
    patch.edit_url = draft.editUrl;
    patch.status = "drafted";
    log(`Draft saved: ${draft.editUrl}`);

    await notify(
      `📝 Rainmaker drafted “${article.title}” (${article.words} words).\nReview & publish: ${draft.editUrl}\nTweet on publish: ${article.tweet}`
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const usage = (e as any)?.usage;
    if (usage) {
      patch.input_tokens = usage.inputTokens;
      patch.output_tokens = usage.outputTokens;
      patch.cost_usd = estimateCost(usage.inputTokens, usage.outputTokens).toFixed(4);
    }
    patch.status = "failed";
    patch.error = msg;
    log(`FAILED: ${msg}`);
    if (idea && !opts.dryRun) {
      await fdh.release(idea.id, msg).catch((err) => log(`Could not release idea: ${err.message}`));
      log("Idea returned to the Brain dump.");
    }
    await notify(`⚠️ Rainmaker run #${id} failed${idea ? ` on “${idea.title}”` : ""}: ${msg}`);
  } finally {
    patch.log = lines.join("\n");
    await updateRun(id, patch, true).catch((e) => console.error("could not save run", e));
  }
}

/**
 * Rainmaker — FireDontHire's writer agent.
 *
 *   node src/index.ts            claim the next backlog idea, write it, save as DRAFT, notify
 *   node src/index.ts --dry-run  write from the next idea but don't claim or save anything (prints the article)
 *   node src/index.ts --check    verify config + API access, no writing
 */
import { config } from "./config.ts";
import { fdh, type Idea } from "./fdh.ts";
import { notify } from "./notify.ts";
import { writeArticle } from "./writer.ts";

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");

async function check() {
  const ctx = await fdh.context();
  console.log(`✅ FireDontHire API OK — ${ctx.posts.length} posts, ${ctx.categories.length} categories`);
  config.llm.apiKey();
  console.log(`✅ LLM configured: ${config.llm.provider} / ${config.llm.model}`);
}

async function run() {
  const ctx = await fdh.context();

  let idea: Idea | null;
  if (dryRun) {
    idea = {
      id: "dry-run",
      fromStage: "inbox",
      title: process.env.DRY_RUN_TOPIC || "Why AI agents fail in month two",
      notes: "",
      narrative: null,
      category: null,
      tags: [],
      targetDate: null,
    };
  } else {
    idea = await fdh.claim();
    if (!idea) {
      await notify("🌵 Rainmaker: backlog is empty — add ideas to the Ideas board.");
      return;
    }
  }

  console.log(`✍️  Writing: ${idea.title}`);
  try {
    const article = await writeArticle(idea, ctx);

    if (dryRun) {
      console.log(`\n# ${article.title}\n\n${article.markdown}\n\n---\nExcerpt: ${article.excerpt}\nCategory: ${article.category}\nTags: ${article.tags.join(", ")}\nTweet: ${article.tweet}\nWords: ${article.words}`);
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

    await notify(
      `📝 Rainmaker drafted “${article.title}” (${article.words} words) from idea “${idea.title}”.\n` +
        `Review & publish: ${draft.editUrl}\n` +
        `Tweet on publish: ${article.tweet}`
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!dryRun) await fdh.release(idea.id, msg).catch(() => {});
    await notify(`⚠️ Rainmaker failed on “${idea.title}”: ${msg}\nThe idea is back in the Brain dump.`);
    process.exitCode = 1;
  }
}

(args.has("--check") ? check() : run()).catch(async (e) => {
  await notify(`⚠️ Rainmaker error: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
});

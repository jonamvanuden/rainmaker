import { readFileSync } from "node:fs";
import { config } from "./config.ts";
import type { Idea, SiteContext } from "./fdh.ts";
import { complete } from "./llm.ts";

export type Article = {
  title: string;
  excerpt: string;
  category: string;
  tags: string[];
  tweet: string;
  markdown: string;
  words: number;
};

const FORMAT = `Return your answer in exactly this format and nothing else:

<title>The article title</title>
<excerpt>1–2 sentence teaser for the article card (max 250 characters)</excerpt>
<category>One existing category name</category>
<tags>tag-one, tag-two, tag-three</tags>
<tweet>The tweet text (max 250 characters, no link)</tweet>
<article>
The full article in Markdown. Do not repeat the title as a heading.
</article>`;

function buildPrompts(idea: Idea, ctx: SiteContext) {
  const style = readFileSync(config.styleFile, "utf8");
  const narrative = ctx.narratives.find((n) => n.slug === idea.narrative);

  const system = `You are Rainmaker, the staff writer for FireDontHire (${ctx.site}).
You write one finished blog article at a time. A human editor reviews every draft before it is published.

Follow this style guide strictly:

${style}`;

  const user = `Write an article from this backlog item.

## Backlog item
Title / keywords: ${idea.title}
Notes from the founder: ${idea.notes?.trim() || "(none)"}
${narrative ? `Marketing narrative to serve: ${narrative.name} — ${narrative.description ?? ""}` : ""}
${idea.category ? `Preferred category: ${idea.category}` : ""}
${idea.tags.length ? `Suggested tags: ${idea.tags.join(", ")}` : ""}

## Existing articles — do not repeat them; you may reference one naturally with a Markdown link if it genuinely fits
${ctx.posts.slice(0, 40).map((p) => `- ${p.title} (${p.url})`).join("\n") || "(none yet)"}

## Existing categories
${ctx.categories.map((c) => c.name).join(", ")}

## Existing tags (reuse where they fit)
${ctx.tags.map((t) => t.slug).join(", ")}

${FORMAT}`;

  return { system, user };
}

function pick(text: string, tag: string) {
  const m = text.match(new RegExp(`<${tag}>\\s*([\\s\\S]*?)\\s*</${tag}>`, "i"));
  return m?.[1]?.trim() ?? "";
}

export function parseArticle(raw: string, ctx: SiteContext): Article {
  const title = pick(raw, "title").replace(/^#+\s*/, "");
  let markdown = pick(raw, "article");
  // Drop a leading H1 that repeats the title.
  markdown = markdown.replace(/^#\s+.+\n+/, "");
  const words = markdown.split(/\s+/).filter(Boolean).length;

  const catRaw = pick(raw, "category");
  const category =
    ctx.categories.find((c) => c.name.toLowerCase() === catRaw.toLowerCase() || c.slug === catRaw.toLowerCase())
      ?.name ?? "Business";

  const tags = pick(raw, "tags")
    .split(/[,\n]/)
    .map((t) => t.trim().replace(/^#/, "").toLowerCase().replace(/\s+/g, "-"))
    .filter(Boolean)
    .slice(0, 6);

  let tweet = pick(raw, "tweet").replace(/https?:\/\/\S+/g, "").trim();
  if (tweet.length > 250) tweet = tweet.slice(0, 249).replace(/\s+\S*$/, "") + "…";

  let excerpt = pick(raw, "excerpt");
  if (excerpt.length > 280) excerpt = excerpt.slice(0, 279).replace(/\s+\S*$/, "") + "…";

  const problems: string[] = [];
  if (!title) problems.push("missing title");
  if (words < 400) problems.push(`article too short (${words} words)`);
  if (!tweet) problems.push("missing tweet");
  if (!excerpt) problems.push("missing excerpt");
  if (problems.length) throw new Error(`LLM output rejected: ${problems.join(", ")}`);

  return { title, excerpt, category, tags, tweet, markdown, words };
}

export type WriteResult = { article: Article; inputTokens: number; outputTokens: number };

export async function writeArticle(
  idea: Idea,
  ctx: SiteContext,
  log: (msg: string) => void = console.log
): Promise<WriteResult> {
  const { system, user } = buildPrompts(idea, ctx);
  let inputTokens = 0;
  let outputTokens = 0;
  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    log(`LLM call (attempt ${attempt})…`);
    const res = await complete(system, user);
    inputTokens += res.inputTokens;
    outputTokens += res.outputTokens;
    log(`LLM answered: ${res.inputTokens} in / ${res.outputTokens} out tokens`);
    try {
      return { article: parseArticle(res.text, ctx), inputTokens, outputTokens };
    } catch (e) {
      lastError = e;
      log(`Attempt ${attempt} rejected: ${e instanceof Error ? e.message : e}`);
    }
  }
  const err = lastError instanceof Error ? lastError : new Error(String(lastError));
  (err as any).usage = { inputTokens, outputTokens };
  throw err;
}

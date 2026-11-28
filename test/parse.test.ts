import { test } from "node:test";
import assert from "node:assert/strict";
import { parseArticle } from "../src/writer.ts";

const ctx = {
  site: "https://firedonthire.com",
  posts: [],
  categories: [
    { name: "Business", slug: "business" },
    { name: "Tech", slug: "tech" },
  ],
  tags: [],
  narratives: [],
};

const body = Array.from({ length: 450 }, (_, i) => `word${i}`).join(" ");

test("parses a well-formed answer", () => {
  const raw = `<title>Why Agents Fail in Month Two</title>
<excerpt>Most agent projects die after launch. Here is why.</excerpt>
<category>tech</category>
<tags>AI Agents, onboarding, #Costs</tags>
<tweet>The pilot worked. Month two didn't. https://example.com</tweet>
<article>
# Why Agents Fail in Month Two

${body}
</article>`;
  const a = parseArticle(raw, ctx);
  assert.equal(a.title, "Why Agents Fail in Month Two");
  assert.equal(a.category, "Tech");
  assert.deepEqual(a.tags, ["ai-agents", "onboarding", "costs"]);
  assert.ok(!a.tweet.includes("http"));
  assert.ok(!a.markdown.startsWith("#"));
  assert.ok(a.words >= 400);
});

test("rejects short articles", () => {
  const raw = `<title>T</title><excerpt>E</excerpt><category>x</category><tags>a</tags><tweet>t</tweet><article>too short</article>`;
  assert.throws(() => parseArticle(raw, ctx), /too short/);
});

test("unknown category falls back to Business", () => {
  const raw = `<title>T</title><excerpt>E</excerpt><category>Cooking</category><tags>a</tags><tweet>t</tweet><article>${body}</article>`;
  assert.equal(parseArticle(raw, ctx).category, "Business");
});

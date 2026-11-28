import { config } from "./config.ts";

/**
 * One function, two backends:
 *  - anthropic: native Messages API (default)
 *  - openai:    any OpenAI-compatible /chat/completions endpoint (e.g. vLLM on RunPod)
 */
export async function complete(system: string, user: string): Promise<string> {
  const { provider, model, maxTokens } = config.llm;

  if (provider === "anthropic") {
    const base = (config.llm.baseUrl || "https://api.anthropic.com").replace(/\/$/, "");
    const res = await fetch(`${base}/v1/messages`, {
      method: "POST",
      headers: {
        "x-api-key": config.llm.apiKey(),
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
      signal: AbortSignal.timeout(300000),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${data?.error?.message ?? "unknown error"}`);
    return (data.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  }

  const base = (config.llm.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.llm.apiKey()}`, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(300000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`LLM API ${res.status}: ${data?.error?.message ?? "unknown error"}`);
  return data.choices?.[0]?.message?.content ?? "";
}

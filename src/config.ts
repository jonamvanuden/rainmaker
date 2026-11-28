import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Tiny .env loader (no dependencies). Existing environment variables win. */
function loadEnv(file: string) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (line.trim().startsWith("#")) continue;
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const value = m[2].replace(/^(['"])(.*)\1$/, "$2");
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}
loadEnv(join(ROOT, ".env"));

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name} in .env`);
  return v;
}

export const config = {
  fdhUrl: (process.env.FDH_URL || "https://firedonthire.com").replace(/\/$/, ""),
  fdhKey: () => req("FDH_API_KEY"),
  databaseUrl: () => req("DATABASE_URL"),
  llm: {
    provider: (process.env.LLM_PROVIDER || "anthropic") as "anthropic" | "openai",
    apiKey: () => req("LLM_API_KEY"),
    baseUrl: process.env.LLM_BASE_URL || "",
    model: process.env.LLM_MODEL || "claude-sonnet-5-5",
    maxTokens: Number(process.env.LLM_MAX_TOKENS || 6000),
    // Estimated USD per million tokens, for the cost column (adjust to your model's pricing).
    priceIn: Number(process.env.LLM_PRICE_INPUT_PER_MTOK || 3),
    priceOut: Number(process.env.LLM_PRICE_OUTPUT_PER_MTOK || 15),
  },
  schedule: {
    // ISO weekdays: 1 = Monday … 7 = Sunday
    days: (process.env.SCHEDULE_DAYS || "1,2,3,4,5").split(",").map((d) => Number(d.trim())).filter(Boolean),
    time: process.env.SCHEDULE_TIME || "07:40",
    timeZone: process.env.SCHEDULE_TZ || "Europe/Berlin",
  },
  dashboard: {
    port: Number(process.env.PORT || 3010),
    host: process.env.HOST || "127.0.0.1",
    user: () => req("DASHBOARD_USER"),
    password: () => req("DASHBOARD_PASSWORD"),
    sessionSecret: () => req("SESSION_SECRET"),
  },
  notifyWebhook: process.env.NOTIFY_WEBHOOK_URL || "",
  styleFile: join(ROOT, process.env.STYLE_FILE || "STYLE.md"),
};

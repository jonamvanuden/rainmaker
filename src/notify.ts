import { config } from "./config.ts";

/** Sends a message to Slack, Discord, ntfy.sh or any webhook. Never throws. */
export async function notify(text: string) {
  console.log(text);
  const url = config.notifyWebhook;
  if (!url) return;
  try {
    if (url.includes("ntfy.sh") || url.includes("/ntfy/")) {
      await fetch(url, { method: "POST", body: text, headers: { Title: "Rainmaker" } });
    } else {
      // Slack uses "text", Discord uses "content".
      await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, content: text }),
      });
    }
  } catch (e) {
    console.error("notify failed:", e);
  }
}

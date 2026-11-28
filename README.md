# Rainmaker

FireDontHire's writer agent. Every weekday morning it takes the next idea from the
[Ideas board](https://firedonthire.com/admin/ideas-board), writes an article in the house style
([`STYLE.md`](STYLE.md)) and saves it as a **draft** with a ready-made tweet.
You review and click **Publish** in `/admin` → the article goes live and the tweet is posted to X.

```
Ideas board (🧩 Shaping first, then 💭 Brain dump)
   → Rainmaker (Mon–Fri 07:40 Berlin, systemd timer)
      → LLM + STYLE.md → draft post + tweet text, idea moves to ✍️ Drafting
      → notification (Slack / Discord / ntfy)
   → you approve in /admin → live + tweeted
```

Zero npm dependencies — plain TypeScript run directly by Node ≥ 22.18.

## Setup on the server

1. Add the repo secrets `SSH_KEY`, `SSH_HOST`, `SSH_USER` (same as the firedonthire repo) and push → deploys to `/srv/rainmaker`.
2. Create the config:
   ```bash
   cd /srv/rainmaker && cp .env.example .env && nano .env
   ```
   - `FDH_API_KEY` = `PUBLISH_API_KEY` from `/srv/firedonthire/.env`
   - `LLM_API_KEY` = your Anthropic API key (console.anthropic.com), or set `LLM_PROVIDER=openai` + `LLM_BASE_URL` for a vLLM/RunPod endpoint
   - `NOTIFY_WEBHOOK_URL` = optional, e.g. `https://ntfy.sh/firedonthire-<random>` (install the ntfy app to get pushes)
3. Test and enable:
   ```bash
   node src/index.ts --check          # config + API access
   node src/index.ts --dry-run        # writes an article to the terminal, saves nothing
   bash deploy/install.sh             # enables the weekday timer
   ```

## Everyday use
- **Feed the backlog:** drag ideas into 🧩 Shaping (picked first) or dump keywords into 💭 Brain dump — in the admin or via Claude (“add to backlog: …”).
- **Run now:** `systemctl start rainmaker` · **Logs:** `journalctl -u rainmaker -n 50`
- **Next run:** `systemctl list-timers rainmaker.timer`
- **Change the voice:** edit `STYLE.md` and push.
- **Change the schedule:** edit `deploy/rainmaker.timer` and push.

If writing fails, the idea goes back to the Brain dump with the error added to its notes, and you get a notification.

# Rainmaker

FireDontHire's writer agent, with its own dashboard at **https://rainmaker.firedonthire.com**.

Every scheduled morning it takes the next idea from the [Ideas board](https://firedonthire.com/admin/ideas-board)
(🧩 Shaping first, then 💭 Brain dump), writes an article in the house style ([`STYLE.md`](STYLE.md)) and saves it
as a **draft** with a ready-made tweet. You approve by clicking **Publish** in FireDontHire's `/admin` → the article
goes live and the tweet is posted to X.

```
┌──────────── /srv/rainmaker  (one Node process, systemd: rainmaker) ─────────────┐
│  scheduler (Mon–Fri 07:40 Berlin) ─► runner ─► Postgres DB "rainmaker"          │
│  dashboard (login from .env)      ◄─ runs, logs, tokens, cost, pause/run now   │
└───────────────┬─────────────────────────────────────────────────────────────────┘
                │ agent API (Bearer FDH_API_KEY): claim idea, save draft, status
                ▼
        FireDontHire (Payload, DB "firedonthire") — content only
```

- Plain TypeScript run directly by Node ≥ 22.18; one dependency (`pg`), installed by GitHub Actions.
- Own Postgres database; additive SQL migrations in `migrations/` run automatically on start.
- Deploys on push to `main` (GitHub Actions → rsync → `deploy/install.sh` restarts the service).

## Setup on the server (once)

```bash
# 1. Database
sudo -u postgres psql -c "CREATE USER rainmaker WITH PASSWORD 'CHOOSE_A_PASSWORD';"
sudo -u postgres psql -c "CREATE DATABASE rainmaker OWNER rainmaker;"

# 2. Config
cd /srv/rainmaker && cp .env.example .env
grep '^PUBLISH_API_KEY=' /srv/firedonthire/.env      # → FDH_API_KEY
openssl rand -hex 32                                  # → SESSION_SECRET
nano .env

# 3. Check, then start
sudo -u www-data node src/index.ts check
bash deploy/install.sh

# 4. Public dashboard (after the DNS A record rainmaker → server IP exists)
cp deploy/nginx-rainmaker.conf /etc/nginx/sites-available/rainmaker.firedonthire.com
ln -sf /etc/nginx/sites-available/rainmaker.firedonthire.com /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d rainmaker.firedonthire.com --redirect
```

## Everyday use
- **Dashboard:** next run, last run, backlog size, drafts awaiting approval, every run with log, tokens and cost.
  Buttons: **Run now**, **Dry run** (any topic, saves nothing), **Pause / Resume schedule**.
- **Feed the backlog:** Ideas board in FireDontHire's admin, or tell Claude “add to backlog: …”.
- **Change the voice:** edit `STYLE.md` and push.
- **Change the schedule:** `SCHEDULE_DAYS` / `SCHEDULE_TIME` in `.env`, then `systemctl restart rainmaker`.
- **CLI:** `node src/index.ts run | dry-run "<topic>" | check | migrate` · **Logs:** `journalctl -u rainmaker -n 50`

If a run fails, the idea goes back to the Brain dump with the error in its notes, and you get a notification.

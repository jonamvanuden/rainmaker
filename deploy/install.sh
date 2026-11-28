#!/usr/bin/env bash
# Installs/updates the systemd units on the server. Safe to run repeatedly.
set -euo pipefail
cd /srv/rainmaker

cp deploy/rainmaker.service /etc/systemd/system/rainmaker.service
cp deploy/rainmaker.timer /etc/systemd/system/rainmaker.timer
chown -R www-data:www-data /srv/rainmaker
systemctl daemon-reload

if [ -f .env ]; then
  systemctl enable --now rainmaker.timer
  echo "✅ Rainmaker timer active — next run:"
  systemctl list-timers rainmaker.timer --no-pager | sed -n 2p
else
  echo "⚠️  /srv/rainmaker/.env missing — copy .env.example to .env and fill it in, then: systemctl enable --now rainmaker.timer"
fi

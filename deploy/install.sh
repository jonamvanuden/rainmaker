#!/usr/bin/env bash
# Installs/updates Rainmaker's systemd service on the server. Safe to run repeatedly.
set -euo pipefail
cd /srv/rainmaker

# The old once-a-day timer is replaced by the always-on service (it schedules itself).
if systemctl list-unit-files | grep -q '^rainmaker.timer'; then
  systemctl disable --now rainmaker.timer || true
  rm -f /etc/systemd/system/rainmaker.timer
fi

cp deploy/rainmaker.service /etc/systemd/system/rainmaker.service
chown -R www-data:www-data /srv/rainmaker
systemctl daemon-reload

if [ -f .env ]; then
  systemctl enable rainmaker >/dev/null 2>&1
  systemctl restart rainmaker
  sleep 3
  if systemctl is-active --quiet rainmaker; then
    echo "✅ Rainmaker running (dashboard on 127.0.0.1:3010)"
  else
    journalctl -u rainmaker -n 30 --no-pager
    exit 1
  fi
else
  echo "⚠️  /srv/rainmaker/.env missing — see README → Setup. Then: systemctl enable --now rainmaker"
fi

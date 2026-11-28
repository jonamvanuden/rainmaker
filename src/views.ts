import { config } from "./config.ts";

export const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const fmtTime = (d: string | Date | null | undefined) =>
  d
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: config.schedule.timeZone,
        weekday: "short",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(d))
    : "–";

export const fmtDuration = (a?: string | Date | null, b?: string | Date | null) => {
  if (!a || !b) return "–";
  const s = Math.round((new Date(b).getTime() - new Date(a).getTime()) / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
};

export const fmtUsd = (v: unknown) => (v == null ? "–" : `$${Number(v).toFixed(Number(v) < 1 ? 3 : 2)}`);

const STATUS_LABEL: Record<string, string> = {
  running: "Running",
  drafted: "Drafted",
  empty: "Backlog empty",
  failed: "Failed",
  "dry-run": "Dry run",
  draft: "Awaiting approval",
  published: "Published",
};

export const pill = (status: string) =>
  `<span class="pill pill-${esc(status)}">${esc(STATUS_LABEL[status] ?? status)}</span>`;

const CSS = `
*{box-sizing:border-box}
:root{--o:#ff5a1f;--grad:linear-gradient(135deg,#ff8a1f,#ff4d0d);--ink:#0f1115;--text:#2a2f3a;--muted:#626877;--b:#ececf0;--soft:#fafafb}
body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--text);background:var(--soft)}
a{color:inherit}
.wrap{max-width:1180px;margin:0 auto;padding:0 24px}
header{background:#fff;border-bottom:1px solid var(--b)}
header .wrap{display:flex;align-items:center;gap:20px;height:64px}
.brand{font-weight:800;font-size:20px;letter-spacing:-.03em;color:var(--ink);text-decoration:none}
.brand span{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
header nav{margin-left:auto;display:flex;gap:16px;align-items:center;font-size:14px}
header nav a{color:var(--muted);text-decoration:none}
header nav a:hover{color:var(--o)}
h1{font-size:26px;color:var(--ink);letter-spacing:-.02em;margin:28px 0 4px}
h2{font-size:17px;color:var(--ink);margin:0 0 12px}
.muted{color:var(--muted)}.small{font-size:13px}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:20px 0}
.card{background:#fff;border:1px solid var(--b);border-radius:12px;padding:16px 18px}
.kpi-label{font-size:12.5px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.kpi-value{font-size:24px;font-weight:800;color:var(--ink);margin-top:4px;font-variant-numeric:tabular-nums}
.kpi-hint{font-size:13px;color:var(--muted)}
.row{display:grid;grid-template-columns:2fr 1fr;gap:14px;margin-bottom:14px}
.actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.actions form{display:flex;gap:8px;align-items:center}
button,.btn{font:inherit;font-weight:600;font-size:14px;padding:9px 16px;border-radius:8px;border:1px solid #d6d8de;background:#fff;color:var(--ink);cursor:pointer;text-decoration:none;display:inline-block}
button:hover,.btn:hover{background:var(--soft)}
button.primary{background:var(--grad);border-color:transparent;color:#fff}
button:disabled{opacity:.5;cursor:default}
input{font:inherit;padding:9px 12px;border:1px solid #d6d8de;border-radius:8px;min-width:0}
input:focus{outline:2px solid rgba(255,90,31,.35);border-color:var(--o)}
table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
th{text-align:left;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:600;padding:8px 10px;border-bottom:1px solid var(--b);white-space:nowrap}
td{padding:9px 10px;border-bottom:1px solid #f2f2f5;vertical-align:top}
tr:hover td{background:var(--soft)}
.pill{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;background:#f1f1f4;color:var(--ink)}
.pill-running{background:#e8f0ff;color:#1d4ed8}
.pill-drafted,.pill-draft{background:#fff1e8;color:#c2410c}
.pill-published{background:#e7f7ec;color:#15803d}
.pill-failed{background:#fdecea;color:#b71c1c}
.pill-empty,.pill-dry-run{background:#f1f1f4;color:var(--muted)}
pre{background:#0f1115;color:#e6e6e6;padding:16px;border-radius:10px;overflow:auto;font-size:13px;line-height:1.5;white-space:pre-wrap;word-break:break-word}
.flash{padding:10px 14px;border-radius:8px;margin:16px 0;font-size:14px}
.flash-ok{background:#e7f7ec;color:#15803d}.flash-err{background:#fdecea;color:#b71c1c}
ul.plain{list-style:none;padding:0;margin:0;display:grid;gap:8px}
.login{max-width:360px;margin:12vh auto;background:#fff;border:1px solid var(--b);border-radius:14px;padding:28px}
.login form{display:grid;gap:12px}
.login label{display:grid;gap:6px;font-weight:600;font-size:14px;color:var(--ink)}
footer{padding:30px 0;color:var(--muted);font-size:12.5px}
@media(max-width:900px){.grid{grid-template-columns:1fr 1fr}.row{grid-template-columns:1fr}.hide-sm{display:none}}
`;

export function layout(title: string, body: string, opts: { refresh?: number; nav?: boolean } = {}) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
${opts.refresh ? `<meta http-equiv="refresh" content="${opts.refresh}">` : ""}
<title>${esc(title)} · Rainmaker</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#ff5a1f"/><text x="32" y="44" font-size="34" text-anchor="middle" fill="#fff" font-family="sans-serif" font-weight="800">R</text></svg>'
  )}">
<style>${CSS}</style></head><body>
${
  opts.nav === false
    ? ""
    : `<header><div class="wrap"><a class="brand" href="/">Rain<span>maker</span></a>
<nav><a href="/">Overview</a><a href="${esc(config.fdhUrl)}/admin/ideas-board" target="_blank" rel="noopener">Ideas board ↗</a>
<form method="post" action="/logout"><button type="submit">Log out</button></form></nav></div></header>`
}
<main class="wrap">${body}</main>
<footer class="wrap">Rainmaker · FireDontHire writer agent</footer>
</body></html>`;
}

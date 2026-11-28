import http from "node:http";
import { checkCredentials, clearCookie, createSession, lockedOut, recordFailure, recordSuccess, sessionCookie, verifySession } from "./auth.ts";
import { config } from "./config.ts";
import { getSetting, q, setSetting } from "./db.ts";
import { fdh, type SiteStatus } from "./fdh.ts";
import { isBusy, startRun } from "./runner.ts";
import { nextRun } from "./time.ts";
import { esc, fmtDuration, fmtTime, fmtUsd, layout, pill } from "./views.ts";

type Req = http.IncomingMessage;
type Res = http.ServerResponse;

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Cache-Control": "no-store",
};

const isSecure = (req: Req) => req.headers["x-forwarded-proto"] === "https";
const clientIp = (req: Req) =>
  String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim() || req.socket.remoteAddress || "unknown";

function send(res: Res, status: number, html: string, headers: Record<string, string | string[]> = {}) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", ...SECURITY_HEADERS, ...headers });
  res.end(html);
}

function redirect(res: Res, to: string, headers: Record<string, string | string[]> = {}) {
  res.writeHead(303, { Location: to, ...SECURITY_HEADERS, ...headers });
  res.end();
}

async function readForm(req: Req): Promise<URLSearchParams> {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 10_000) throw new Error("Request too large");
  }
  return new URLSearchParams(body);
}

/** Basic CSRF defence on top of SameSite=Strict: POSTs must come from this host. */
function sameOrigin(req: Req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/* ------------------------------ pages ------------------------------ */

function loginPage(error?: string) {
  return layout(
    "Log in",
    `<div class="login">
  <a class="brand" href="/">Rain<span>maker</span></a>
  <p class="muted small">FireDontHire writer agent</p>
  ${error ? `<div class="flash flash-err">${esc(error)}</div>` : ""}
  <form method="post" action="/login">
    <label>Username <input name="user" autocomplete="username" required autofocus></label>
    <label>Password <input name="password" type="password" autocomplete="current-password" required></label>
    <button class="primary" type="submit">Log in</button>
  </form>
</div>`,
    { nav: false }
  );
}

async function overviewPage(flash?: { ok?: string; err?: string }) {
  const [runs, paused, monthStats] = await Promise.all([
    q(`select * from runs order by started_at desc limit 50`),
    getSetting<boolean>("paused", false),
    q(`select count(*)::int as total,
              count(*) filter (where status = 'drafted')::int as drafted,
              count(*) filter (where status = 'failed')::int as failed,
              coalesce(sum(cost_usd), 0) as cost
         from runs where started_at >= date_trunc('month', now())`),
  ]);

  const postIds = runs.map((r: any) => r.post_id).filter(Boolean);
  let site: SiteStatus | null = null;
  let siteError = "";
  try {
    site = await fdh.status(postIds);
  } catch (e) {
    siteError = e instanceof Error ? e.message : String(e);
  }

  const running = runs.some((r: any) => r.status === "running");
  const last = runs.find((r: any) => r.status !== "running");
  const recent = runs.filter((r: any) => !r.dry_run).slice(0, 20);
  const successRate = recent.length
    ? Math.round((recent.filter((r: any) => r.status === "drafted").length / recent.length) * 100)
    : null;
  const nr = paused ? null : nextRun();
  const m = monthStats[0] ?? { total: 0, drafted: 0, failed: 0, cost: 0 };

  const kpis = `
<div class="grid">
  <div class="card"><div class="kpi-label">Next run</div>
    <div class="kpi-value">${paused ? "Paused" : esc(fmtTime(nr))}</div>
    <div class="kpi-hint">${esc(config.schedule.time)} on days ${esc(config.schedule.days.join(","))} · ${esc(config.schedule.timeZone)}</div></div>
  <div class="card"><div class="kpi-label">Last run</div>
    <div class="kpi-value">${running ? pill("running") : last ? pill(last.status) : "–"}</div>
    <div class="kpi-hint">${last ? esc(fmtTime(last.started_at)) : "No runs yet"}${successRate != null ? ` · ${successRate}% success (last ${recent.length})` : ""}</div></div>
  <div class="card"><div class="kpi-label">Backlog</div>
    <div class="kpi-value">${site ? site.backlog.shaping + site.backlog.inbox : "?"}</div>
    <div class="kpi-hint">${site ? `${site.backlog.shaping} in Shaping · ${site.backlog.inbox} in Brain dump` : "Site unreachable"}</div></div>
  <div class="card"><div class="kpi-label">This month</div>
    <div class="kpi-value">${m.drafted} drafted</div>
    <div class="kpi-hint">${m.total} runs · ${m.failed} failed · ${fmtUsd(m.cost)} est.</div></div>
</div>`;

  const approvals = site?.awaitingApproval ?? [];
  const actions = `
<div class="row">
  <div class="card">
    <h2>Actions</h2>
    <div class="actions">
      <form method="post" action="/run"><button class="primary" ${isBusy() ? "disabled" : ""}>▶ Run now</button></form>
      <form method="post" action="/dry-run"><input name="topic" placeholder="Dry-run topic (optional)" maxlength="200" size="28"><button ${isBusy() ? "disabled" : ""}>Dry run</button></form>
      <form method="post" action="${paused ? "/resume" : "/pause"}"><button>${paused ? "Resume schedule" : "Pause schedule"}</button></form>
    </div>
    <p class="muted small" style="margin:10px 0 0">“Run now” takes the next backlog idea and saves a draft. “Dry run” writes on the given topic without claiming an idea or saving anything.</p>
  </div>
  <div class="card">
    <h2>Awaiting your approval (${approvals.length})</h2>
    ${
      siteError
        ? `<p class="flash flash-err">${esc(siteError)}</p>`
        : approvals.length
          ? `<ul class="plain">${approvals
              .map((a) => `<li><a href="${esc(a.editUrl)}" target="_blank" rel="noopener">${esc(a.title)}</a> <span class="muted small">${esc(fmtTime(a.updatedAt))}</span></li>`)
              .join("")}</ul>`
          : `<p class="muted">Nothing waiting.</p>`
    }
  </div>
</div>`;

  const table = `
<div class="card"><h2>Runs</h2>
<div style="overflow-x:auto"><table>
<thead><tr><th>#</th><th>Started</th><th class="hide-sm">Trigger</th><th>Status</th><th>Idea → article</th><th>Post</th><th class="hide-sm">Words</th><th class="hide-sm">Tokens</th><th>Cost</th><th class="hide-sm">Took</th></tr></thead>
<tbody>
${
  runs.length
    ? runs
        .map((r: any) => {
          const live = r.post_id && site?.posts[r.post_id];
          return `<tr>
<td><a href="/runs/${r.id}">${r.id}</a></td>
<td>${esc(fmtTime(r.started_at))}</td>
<td class="hide-sm">${esc(r.trigger)}${r.dry_run ? " · dry" : ""}</td>
<td>${pill(r.status)}${r.error ? `<div class="small muted" title="${esc(r.error)}">${esc(String(r.error).slice(0, 60))}${String(r.error).length > 60 ? "…" : ""}</div>` : ""}</td>
<td>${esc(r.idea_title ?? "–")}${r.post_title && r.post_title !== r.idea_title ? `<div class="small muted">→ ${esc(r.post_title)}</div>` : ""}</td>
<td>${
            live
              ? `${pill(live.status)} <a class="small" href="${esc(r.edit_url)}" target="_blank" rel="noopener">edit</a>${live.status === "published" ? ` · <a class="small" href="${esc(live.url)}" target="_blank" rel="noopener">view</a>` : ""}${live.tweetUrl ? ` · <a class="small" href="${esc(live.tweetUrl)}" target="_blank" rel="noopener">tweet</a>` : ""}`
              : r.edit_url
                ? `<a class="small" href="${esc(r.edit_url)}" target="_blank" rel="noopener">edit</a>`
                : "–"
          }</td>
<td class="hide-sm">${r.words ?? "–"}</td>
<td class="hide-sm">${r.input_tokens != null ? `${r.input_tokens} / ${r.output_tokens}` : "–"}</td>
<td>${fmtUsd(r.cost_usd)}</td>
<td class="hide-sm">${r.status === "running" ? "…" : esc(fmtDuration(r.started_at, r.finished_at))}</td>
</tr>`;
        })
        .join("")
    : `<tr><td colspan="10" class="muted">No runs yet. Click “Run now” or wait for the schedule.</td></tr>`
}
</tbody></table></div></div>`;

  const flashHtml = flash?.ok
    ? `<div class="flash flash-ok">${esc(flash.ok)}</div>`
    : flash?.err
      ? `<div class="flash flash-err">${esc(flash.err)}</div>`
      : "";

  return layout(
    "Overview",
    `<h1>Overview</h1><p class="muted">${running ? "A run is in progress — this page refreshes automatically." : `Writes drafts from the FireDontHire backlog. Model: ${esc(config.llm.model)}.`}</p>
${flashHtml}${kpis}${actions}${table}`,
    { refresh: running ? 10 : undefined }
  );
}

async function runPage(id: number) {
  const rows = await q(`select * from runs where id = $1`, [id]);
  const r: any = rows[0];
  if (!r) return null;
  const meta: [string, string][] = [
    ["Status", pill(r.status)],
    ["Trigger", esc(`${r.trigger}${r.dry_run ? " (dry run)" : ""}`)],
    ["Started", esc(fmtTime(r.started_at))],
    ["Duration", r.status === "running" ? "running…" : esc(fmtDuration(r.started_at, r.finished_at))],
    ["Idea", esc(r.idea_title ?? "–")],
    ["Article", esc(r.post_title ?? "–")],
    ["Draft", r.edit_url ? `<a href="${esc(r.edit_url)}" target="_blank" rel="noopener">${esc(r.edit_url)}</a>` : "–"],
    ["Model", esc(r.model ?? "–")],
    ["Tokens", r.input_tokens != null ? `${r.input_tokens} in / ${r.output_tokens} out` : "–"],
    ["Est. cost", fmtUsd(r.cost_usd)],
    ["Words", esc(r.words ?? "–")],
  ];
  return layout(
    `Run #${id}`,
    `<h1>Run #${id}</h1><p><a href="/">← All runs</a></p>
${r.error ? `<div class="flash flash-err">${esc(r.error)}</div>` : ""}
<div class="card"><table>${meta.map(([k, v]) => `<tr><th style="width:140px">${k}</th><td>${v}</td></tr>`).join("")}</table></div>
<h2 style="margin-top:22px">Log</h2>
<pre>${esc(r.log ?? (r.status === "running" ? "Running… the log is saved when the run finishes." : "(empty)"))}</pre>`,
    { refresh: r.status === "running" ? 5 : undefined }
  );
}

/* ------------------------------ router ------------------------------ */

async function handle(req: Req, res: Res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;
  const secure = isSecure(req);

  if (path === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    return res.end("ok");
  }

  if (req.method === "POST" && !sameOrigin(req)) return send(res, 403, "Forbidden");

  if (path === "/login") {
    if (req.method === "GET") return send(res, 200, loginPage());
    if (req.method === "POST") {
      const ip = clientIp(req);
      if (lockedOut(ip)) return send(res, 429, loginPage("Too many attempts. Try again in 15 minutes."));
      const form = await readForm(req);
      if (checkCredentials(form.get("user") ?? "", form.get("password") ?? "")) {
        recordSuccess(ip);
        return redirect(res, "/", { "Set-Cookie": sessionCookie(createSession(), secure) });
      }
      recordFailure(ip);
      await new Promise((r) => setTimeout(r, 600));
      return send(res, 401, loginPage("Wrong username or password."));
    }
  }

  if (!verifySession(req.headers.cookie)) {
    return req.method === "GET" ? redirect(res, "/login") : send(res, 401, "Unauthorized");
  }

  if (req.method === "POST") {
    if (path === "/logout") return redirect(res, "/login", { "Set-Cookie": clearCookie(secure) });
    if (path === "/run" || path === "/dry-run") {
      try {
        const form = await readForm(req);
        const id = await startRun({
          trigger: "manual",
          dryRun: path === "/dry-run",
          topic: form.get("topic") ?? undefined,
        });
        return redirect(res, `/runs/${id}`);
      } catch (e) {
        return send(res, 409, await overviewPage({ err: e instanceof Error ? e.message : String(e) }));
      }
    }
    if (path === "/pause" || path === "/resume") {
      await setSetting("paused", path === "/pause");
      return send(res, 200, await overviewPage({ ok: path === "/pause" ? "Schedule paused." : "Schedule resumed." }));
    }
    return send(res, 404, "Not found");
  }

  if (path === "/") return send(res, 200, await overviewPage());
  const m = path.match(/^\/runs\/(\d+)$/);
  if (m) {
    const html = await runPage(Number(m[1]));
    return html ? send(res, 200, html) : send(res, 404, layout("Not found", "<h1>Run not found</h1>"));
  }
  return send(res, 404, layout("Not found", `<h1>Not found</h1><p><a href="/">Back</a></p>`));
}

export function startServer() {
  // Fail fast if auth isn't configured.
  config.dashboard.user();
  config.dashboard.password();
  if (config.dashboard.sessionSecret().length < 24) throw new Error("SESSION_SECRET must be at least 24 characters");

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      console.error(e);
      if (!res.headersSent) send(res, 500, layout("Error", `<h1>Something went wrong</h1><pre>${esc(e?.message ?? e)}</pre>`));
      else res.end();
    });
  });
  server.listen(config.dashboard.port, config.dashboard.host, () =>
    console.log(`dashboard: http://${config.dashboard.host}:${config.dashboard.port}`)
  );
  return server;
}

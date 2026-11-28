import crypto from "node:crypto";
import { config } from "./config.ts";

/**
 * Minimal auth: one user + password from .env, signed session cookie.
 * Changing DASHBOARD_PASSWORD or SESSION_SECRET logs everyone out.
 */

const COOKIE = "rm_session";
const TTL_MS = 12 * 60 * 60 * 1000;

const sha = (s: string) => crypto.createHash("sha256").update(s).digest();
const signingKey = () => sha(`${config.dashboard.sessionSecret()}::${config.dashboard.password()}`);

export function checkCredentials(user: string, password: string) {
  const okUser = crypto.timingSafeEqual(sha(user), sha(config.dashboard.user()));
  const okPass = crypto.timingSafeEqual(sha(password), sha(config.dashboard.password()));
  return okUser && okPass;
}

export function createSession() {
  const payload = `${config.dashboard.user()}|${Date.now() + TTL_MS}`;
  const sig = crypto.createHmac("sha256", signingKey()).update(payload).digest("base64url");
  return `${Buffer.from(payload).toString("base64url")}.${sig}`;
}

export function verifySession(cookieHeader: string | undefined): boolean {
  const raw = parseCookies(cookieHeader)[COOKIE];
  if (!raw) return false;
  const [b64, sig] = raw.split(".");
  if (!b64 || !sig) return false;
  const payload = Buffer.from(b64, "base64url").toString();
  const expected = crypto.createHmac("sha256", signingKey()).update(payload).digest("base64url");
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  const [user, exp] = payload.split("|");
  return user === config.dashboard.user() && Number(exp) > Date.now();
}

export function sessionCookie(value: string, secure: boolean) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${TTL_MS / 1000}${secure ? "; Secure" : ""}`;
}

export function clearCookie(secure: boolean) {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? "; Secure" : ""}`;
}

function parseCookies(header?: string) {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/* ---- brute-force protection: 5 failures per IP → 15 min lockout ---- */
const attempts = new Map<string, { count: number; until: number }>();

export function lockedOut(ip: string) {
  const a = attempts.get(ip);
  return Boolean(a && a.until > Date.now());
}

export function recordFailure(ip: string) {
  const a = attempts.get(ip) ?? { count: 0, until: 0 };
  a.count += 1;
  if (a.count >= 5) {
    a.until = Date.now() + 15 * 60 * 1000;
    a.count = 0;
  }
  attempts.set(ip, a);
}

export function recordSuccess(ip: string) {
  attempts.delete(ip);
}

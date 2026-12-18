/**
 * Small, dependency-free sign-in. Two ways in: Google, or an emailed one-time link.
 * Sessions are random ids; only their SHA-256 hash is stored, so a database leak cannot be replayed.
 * Anyone can also open the demo without signing in (a plain flag cookie; sample emails only, nothing stored).
 */
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { demoViewer, userViewer, type UserViewer, type Viewer } from "./viewer";

export const SESSION_COOKIE = "hemi_session";
export const DEMO_COOKIE = "hemi_demo";
export const SESSION_DAYS = 30;
const LINK_MINUTES = 15;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

export function authConfig() {
  const e = (k: string) => (process.env[k] ?? "").trim();
  return {
    google: !!(e("GOOGLE_CLIENT_ID") && e("GOOGLE_CLIENT_SECRET")),
    email: !!(e("RESEND_API_KEY") && e("EMAIL_FROM")),
    // In development with no email provider the link is shown on screen so sign-in can be tried locally.
    emailDevLink: process.env.NODE_ENV !== "production" && !(e("RESEND_API_KEY") && e("EMAIL_FROM")),
  };
}

/** Sign-in buttons are shown only when at least one way to sign in is configured (or in local development). */
export const signInAvailable = () => { const c = authConfig(); return c.google || c.email || c.emailDevLink; };

export const cookieOpts = (maxAgeSec: number) => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: maxAgeSec });

export async function viewerFromCookies(sessionToken?: string, demo?: string): Promise<Viewer | null> {
  if (sessionToken) {
    const rows = await (await db()).query<{ id: string; email: string }>(
      `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = $1 AND s.expires_at > now()`,
      [sha256(sessionToken)],
    );
    if (rows[0]) return userViewer(rows[0].id, rows[0].email);
  }
  if (demo === "1") return demoViewer();
  return null;
}

/** The viewer for the current request (server components and route handlers). */
export async function getViewer(): Promise<Viewer | null> {
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  return viewerFromCookies(jar.get(SESSION_COOKIE)?.value, jar.get(DEMO_COOKIE)?.value);
}

/** Server pages: the current viewer (user or demo), or send the visitor to the landing page. */
export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) (await import("next/navigation")).redirect("/");
  return v!;
}

/** Pages that only make sense for a signed-in user. */
export async function requireUser(): Promise<UserViewer> {
  const v = await requireViewer();
  if (v.kind !== "user") (await import("next/navigation")).redirect("/signin");
  return v as UserViewer;
}

/** API routes: the signed-in user, or a ready JSON answer (401 signed out, 403 demo). */
export async function apiUser(): Promise<UserViewer | Response> {
  const v = await getViewer();
  if (!v) return Response.json({ error: "Please sign in first." }, { status: 401 });
  if (v.kind !== "user") return Response.json({ error: "The demo is read-only: nothing is stored. Sign in to use your own emails." }, { status: 403 });
  return v;
}

export async function upsertUser(email: string, googleSub?: string): Promise<{ id: string; email: string }> {
  const e = email.trim().toLowerCase();
  const d = await db();
  const rows = await d.query<{ id: string; email: string }>(
    `INSERT INTO users (email, google_sub) VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET google_sub = COALESCE(users.google_sub, EXCLUDED.google_sub)
     RETURNING id, email`,
    [e, googleSub ?? null],
  );
  return rows[0];
}

export async function createSession(userId: string): Promise<string> {
  const token = newToken();
  await (await db()).query(`INSERT INTO sessions (id_hash, user_id, expires_at) VALUES ($1, $2, now() + ($3 || ' days')::interval)`, [sha256(token), userId, String(SESSION_DAYS)]);
  return token;
}
export async function destroySession(token: string) {
  await (await db()).query("DELETE FROM sessions WHERE id_hash = $1", [sha256(token)]);
}

export const validEmail = (s: unknown): s is string => typeof s === "string" && s.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export async function createLoginToken(email: string): Promise<string> {
  const token = newToken();
  await (await db()).query(`INSERT INTO login_tokens (token_hash, email, expires_at) VALUES ($1, $2, now() + ($3 || ' minutes')::interval)`, [sha256(token), email.trim().toLowerCase(), String(LINK_MINUTES)]);
  return token;
}
/** One use only: the UPDATE succeeds for exactly one caller. */
export async function consumeLoginToken(token: string): Promise<string | null> {
  const rows = await (await db()).query<{ email: string }>(
    "UPDATE login_tokens SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING email",
    [sha256(token)],
  );
  return rows[0]?.email ?? null;
}

/** Sends the sign-in link with Resend. Without a verified domain Resend only delivers to the account owner's own address. */
export async function sendLoginEmail(to: string, link: string): Promise<boolean> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      subject: "Your Hemi sign-in link",
      text: `Open this link to sign in to Hemi. It works once and expires in ${LINK_MINUTES} minutes.\n\n${link}\n\nIf you did not ask for this, ignore this email.`,
    }),
  });
  return res.ok;
}

export const appOrigin = (req: Request) => (process.env.APP_URL?.trim() || new URL(req.url).origin).replace(/\/$/, "");

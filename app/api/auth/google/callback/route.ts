import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_DAYS, appOrigin, authConfig, cookieOpts, createSession, getViewer, upsertUser } from "@/lib/auth";
import { finishConnect, gmailEnabled } from "@/lib/gmail-connect";
import { checkClaims, exchangeCode } from "@/lib/google";
import { isUser } from "@/lib/viewer";

const cookieValue = (req: Request, name: string) => {
  const raw = req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`))?.[1];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
};

/** The Gmail "Connect" step comes back here too (the same redirect URI Google sign-in already uses). It is told apart by its own cookie. */
async function gmailReturn(req: Request, origin: string) {
  const to = (q: string) => NextResponse.redirect(new URL(q, origin));
  const viewer = await getViewer();
  if (!gmailEnabled() || !isUser(viewer)) return to("/signin");
  const url = new URL(req.url);
  const r = await finishConnect(viewer, { origin, code: url.searchParams.get("code"), state: url.searchParams.get("state"), error: url.searchParams.get("error"), cookie: cookieValue(req, "hemi_gmail") });
  const res = to(r.ok ? "/inbox" : `/gmail?error=${r.error}`);
  res.cookies.delete({ name: "hemi_gmail", path: "/api/auth" });
  return res;
}

export async function GET(req: Request) {
  const origin = appOrigin(req);
  if (cookieValue(req, "hemi_gmail")) return gmailReturn(req, origin);
  const back = (e: string) => NextResponse.redirect(new URL(`/signin?error=${e}`, origin));
  if (!authConfig().google) return back("google-not-configured");
  const url = new URL(req.url);
  const raw = req.headers.get("cookie")?.match(/hemi_oauth=([^;]+)/)?.[1];
  let tx: { s: string; n: string; v: string } | null = null;
  try {
    tx = raw ? JSON.parse(decodeURIComponent(raw)) : null;
  } catch {}
  const code = url.searchParams.get("code");
  if (!tx || !code || url.searchParams.get("state") !== tx.s) return back("sign-in-failed"); // state must match (CSRF protection)
  try {
    const claims = await exchangeCode({ code, verifier: tx.v, clientId: process.env.GOOGLE_CLIENT_ID!.trim(), clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(), redirectUri: `${origin}/api/auth/google/callback` });
    const who = checkClaims(claims, process.env.GOOGLE_CLIENT_ID!.trim(), tx.n);
    const user = await upsertUser(who.email, who.sub);
    const res = NextResponse.redirect(new URL("/inbox", origin));
    res.cookies.set(SESSION_COOKIE, await createSession(user.id), cookieOpts(SESSION_DAYS * 24 * 3600));
    res.cookies.delete({ name: "hemi_oauth", path: "/api/auth" });
    return res;
  } catch {
    return back("sign-in-failed");
  }
}

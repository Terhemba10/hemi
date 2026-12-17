import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_DAYS, appOrigin, authConfig, cookieOpts, createSession, upsertUser } from "@/lib/auth";
import { checkClaims, exchangeCode } from "@/lib/google";

export async function GET(req: Request) {
  const origin = appOrigin(req);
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

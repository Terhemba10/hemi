import { NextResponse } from "next/server";
import { appOrigin, authConfig, cookieOpts } from "@/lib/auth";
import { authUrl, newTransaction } from "@/lib/google";
import { bump, ipKey } from "@/lib/limits";
import { clientIp } from "@/lib/guard";

export async function GET(req: Request) {
  if (!authConfig().google) return NextResponse.redirect(new URL("/signin?error=google-not-configured", appOrigin(req)));
  if (!(await bump("rpm", `${ipKey(clientIp(req.headers))}:auth:${Math.floor(Date.now() / 60_000)}`, 15)))
    return NextResponse.redirect(new URL("/signin?error=slow-down", appOrigin(req)));
  const t = newTransaction();
  const url = authUrl({ clientId: process.env.GOOGLE_CLIENT_ID!.trim(), redirectUri: `${appOrigin(req)}/api/auth/google/callback`, state: t.state, nonce: t.nonce, challenge: t.challenge });
  const res = NextResponse.redirect(url);
  res.cookies.set("hemi_oauth", JSON.stringify({ s: t.state, n: t.nonce, v: t.verifier }), { ...cookieOpts(600), path: "/api/auth" });
  return res;
}

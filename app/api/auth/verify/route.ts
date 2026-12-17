import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_DAYS, appOrigin, consumeLoginToken, cookieOpts, createSession, upsertUser } from "@/lib/auth";
import { guard } from "@/lib/guard";

/** Form POST from the "Continue" button (a plain GET link could be used up by an email scanner). */
export async function POST(req: Request) {
  const g = await guard(req, { method: "none", rpm: 20 });
  if (g instanceof NextResponse) return g;
  const token = String((await req.formData().catch(() => null))?.get("token") ?? "");
  const email = token ? await consumeLoginToken(token) : null;
  if (!email) return NextResponse.redirect(new URL("/signin?error=link-expired", appOrigin(req)), 303);
  const user = await upsertUser(email);
  const res = NextResponse.redirect(new URL("/inbox", appOrigin(req)), 303);
  res.cookies.set(SESSION_COOKIE, await createSession(user.id), cookieOpts(SESSION_DAYS * 24 * 3600));
  return res;
}

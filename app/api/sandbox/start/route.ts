import { NextResponse } from "next/server";
import { VISITOR_COOKIE, appOrigin, cookieOpts, newVisitorId } from "@/lib/auth";
import { guard } from "@/lib/guard";

/** "Try the sandbox": no sign-in. Gives an anonymous visitor id; only made-up data is ever shown. */
export async function POST(req: Request) {
  const g = await guard(req, { method: "none", rpm: 20 });
  if (g instanceof NextResponse) return g;
  const res = NextResponse.redirect(new URL("/inbox", appOrigin(req)), 303);
  res.cookies.set(VISITOR_COOKIE, newVisitorId(), cookieOpts(7 * 24 * 3600));
  return res;
}

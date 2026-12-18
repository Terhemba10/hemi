import { NextResponse } from "next/server";
import { DEMO_COOKIE, appOrigin, cookieOpts } from "@/lib/auth";
import { guard } from "@/lib/guard";

/** "Try the demo": no sign-in. A plain flag cookie, no id, nothing stored. Sample emails and saved results only. */
export async function POST(req: Request) {
  const g = await guard(req, { method: "none", rpm: 20 });
  if (g instanceof NextResponse) return g;
  const res = NextResponse.redirect(new URL("/inbox", appOrigin(req)), 303);
  res.cookies.set(DEMO_COOKIE, "1", cookieOpts(24 * 3600));
  return res;
}

import { NextResponse } from "next/server";
import { DEMO_COOKIE, appOrigin, cookieOpts } from "@/lib/auth";

/** /demo: opens the read-only demo (sample emails kept in code; nothing stored, no AI). A plain flag cookie only. */
export function GET(req: Request) {
  const res = NextResponse.redirect(new URL("/inbox", appOrigin(req)), 307);
  res.cookies.set(DEMO_COOKIE, "1", cookieOpts(24 * 3600));
  return res;
}

import { NextResponse } from "next/server";
import { appOrigin, apiUser, cookieOpts } from "@/lib/auth";
import { gmailEnabled, startConnect } from "@/lib/gmail-connect";
import { guard } from "@/lib/guard";

/** The "Continue to Google" button on the Connect Gmail screen. A same-origin POST from a signed-in user, then a redirect to Google. */
export async function POST(req: Request) {
  if (!gmailEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const g = await guard(req, { method: "none", rpm: 10 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  const origin = appOrigin(req);
  const s = await startConnect(viewer, origin);
  if (!s.ok) return NextResponse.redirect(new URL("/gmail?error=full", origin), 303);
  const res = NextResponse.redirect(s.url, 303);
  res.cookies.set("hemi_gmail", s.cookie, { ...cookieOpts(600), path: "/api/auth" });
  return res;
}

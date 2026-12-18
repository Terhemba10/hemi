import { NextResponse } from "next/server";
import { appOrigin, apiUser, cookieOpts } from "@/lib/auth";
import { BETA_FULL_TEXT, gmailEnabled, startConnect } from "@/lib/gmail-connect";
import { guard } from "@/lib/guard";

/** The "Continue to Google" button on the Connect Gmail screen. A same-origin POST from a signed-in user, then a redirect to Google. */
export async function POST(req: Request) {
  if (!gmailEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const g = await guard(req, { method: "none", rpm: 10 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  const origin = appOrigin(req);
  const wantsJson = (req.headers.get("accept") ?? "").includes("application/json");
  const s = await startConnect(viewer, origin);
  if (!s.ok) return wantsJson ? NextResponse.json({ error: BETA_FULL_TEXT, full: true }, { status: 409 }) : NextResponse.redirect(new URL("/gmail?error=full", origin), 303);
  // A browser form post is not used by the page (the CSP form-action blocks the redirect to Google); the page calls this with fetch and navigates itself.
  const res = wantsJson ? NextResponse.json({ url: s.url }) : NextResponse.redirect(s.url, 303);
  res.cookies.set("hemi_gmail", s.cookie, { ...cookieOpts(600), path: "/api/auth" });
  return res;
}

import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { gmailEnabled, syncGmail } from "@/lib/gmail-connect";
import { guard } from "@/lib/guard";
import { bump } from "@/lib/limits";

export const maxDuration = 60;

/** Sync this user's Gmail. Never touches anyone else's mail and never calls an AI. At most 4 syncs a minute per user. */
export async function POST(req: Request) {
  if (!gmailEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const g = await guard(req, { method: "none", rpm: 30 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  if (!(await bump("rpm", `${viewer.id}:gmail-sync:${Math.floor(Date.now() / 60_000)}`, 4))) return NextResponse.json({ error: "You are syncing too often. Wait a minute and try again." }, { status: 429 });
  const r = await syncGmail(viewer);
  return NextResponse.json(r, { status: r.ok ? 200 : r.status });
}

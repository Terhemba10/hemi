import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { disconnectGmail, gmailEnabled } from "@/lib/gmail-connect";
import { guard } from "@/lib/guard";

/** Disconnect Gmail: take the permission back at Google, delete the stored token and every Gmail-synced email, result and draft. Pasted and uploaded emails stay. */
export async function POST(req: Request) {
  if (!gmailEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const g = await guard(req, { method: "none", rpm: 10 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  return NextResponse.json({ ok: true, ...(await disconnectGmail(viewer.id)) });
}

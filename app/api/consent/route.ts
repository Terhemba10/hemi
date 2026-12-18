import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { guard } from "@/lib/guard";
import { recordConsent } from "@/lib/store";

/** The user ticked the free-mode notice. Stored with a timestamp. */
export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 500, rpm: 20 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  if (g.body.accepted !== true) return NextResponse.json({ error: "Tick the box to continue." }, { status: 400 });
  await recordConsent(viewer);
  return NextResponse.json({ ok: true });
}

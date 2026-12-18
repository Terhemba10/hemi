import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { getEmails, getSavedDemoAnalyses } from "@/lib/data";
import { guard } from "@/lib/guard";
import { loadSamples, removeSamples } from "@/lib/store";

/** The optional "Load sample emails" / "Remove samples" buttons. Never called automatically. Affects only the caller's own inbox. */
export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 500, rpm: 20 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  if (g.body.action === "load") {
    await loadSamples(viewer, getEmails(), getSavedDemoAnalyses());
    return NextResponse.json({ ok: true });
  }
  if (g.body.action === "remove") {
    await removeSamples(viewer);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}

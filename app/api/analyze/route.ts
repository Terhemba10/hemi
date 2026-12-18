import { NextResponse } from "next/server";
import { analyzeEmail } from "@/lib/analysis-service";
import { apiUser } from "@/lib/auth";
import { getEmails } from "@/lib/data";
import { guard } from "@/lib/guard";
import { getOwnEmail } from "@/lib/store";

export const maxDuration = 60;

/** Analyses ONE email with AI (a sample email, or one of the caller's own). Anything else is a 404. */
export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 2_000, rpm: 60 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  const id = typeof g.body.emailId === "string" ? g.body.emailId : "";
  const sample = getEmails().find((e) => e.id === id);
  const email = sample ?? (await getOwnEmail(viewer, id));
  if (!email) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await analyzeEmail({ viewer, email, persist: sample ? "shared" : "owner", ipKey: g.ipKey, geminiKey: g.geminiKey, force: g.body.force === true && !sample });
  if (!r.ok) return NextResponse.json({ error: r.error, capped: r.capped ?? null, consent: r.consent ?? false }, { status: r.status });
  return NextResponse.json({ ok: true, cached: r.cached, provider: r.analysis.provider, model: r.analysis.model });
}

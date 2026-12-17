import { NextResponse } from "next/server";
import { analyzeEmail } from "@/lib/analysis-service";
import { getViewer } from "@/lib/auth";
import { getEmails } from "@/lib/data";
import { guard } from "@/lib/guard";
import { getPasted } from "@/lib/store";

export const maxDuration = 60;

/** Analyses ONE email with AI (cached results are returned without spending anything). The page loops over emails. */
export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 2_000, rpm: 60 });
  if (g instanceof NextResponse) return g;
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Open the sandbox or sign in first." }, { status: 401 });
  const id = typeof g.body.emailId === "string" ? g.body.emailId : "";
  const sample = getEmails().find((e) => e.id === id);
  const email = sample ?? (await getPasted(viewer)).find((e) => e.id === id);
  if (!email) return NextResponse.json({ error: "Unknown email" }, { status: 404 });
  const r = await analyzeEmail({ viewer, email, persist: sample ? "shared" : "owner", ipKey: g.ipKey, geminiKey: g.geminiKey });
  if (!r.ok) return NextResponse.json({ error: r.error, capped: r.capped ?? null }, { status: r.status });
  return NextResponse.json({ ok: true, cached: r.cached, provider: r.analysis.provider, model: r.analysis.model });
}

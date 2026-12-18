import { NextResponse } from "next/server";
import { analyzeEmail } from "@/lib/analysis-service";
import { apiUser } from "@/lib/auth";
import { getBrands, getCreator, getNow } from "@/lib/data";
import { getLabeled, isOwner } from "@/lib/gmail";
import { guard } from "@/lib/guard";
import { analyzeUnjudged } from "@/lib/pipeline";

export const maxDuration = 60;

/** Owner mode only. Reads one "Hemi test" message from Gmail (read-only), analyses it, returns the result. Nothing is stored. */
export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 1_000, rpm: 20 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response || !isOwner(viewer)) return NextResponse.json({ error: "Not found" }, { status: 404 }); // looks absent to everyone else
  const creatorId = typeof g.body.creatorId === "string" ? g.body.creatorId : "maya";
  if (!getCreator(creatorId)) return NextResponse.json({ error: "Unknown creator" }, { status: 400 });
  let email: Awaited<ReturnType<typeof getLabeled>>;
  try {
    email = await getLabeled(String(g.body.id ?? ""), creatorId);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
  if (!email) return NextResponse.json({ error: `That message does not carry the “Hemi test” label.` }, { status: 403 });
  const r = await analyzeEmail({ viewer, email, persist: "none", ipKey: g.ipKey, geminiKey: g.geminiKey });
  if (r.ok) return NextResponse.json({ sandbox: true, email, analysis: r.analysis });
  return NextResponse.json({ sandbox: true, email, analysis: analyzeUnjudged(email, getCreator(creatorId)!, getBrands(), getNow(), r.error), notice: r.error, capped: r.capped ?? null });
}

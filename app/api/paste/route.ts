import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { analyzeEmail } from "@/lib/analysis-service";
import { getViewer } from "@/lib/auth";
import { getBrands, getCreator, getNow } from "@/lib/data";
import { guard } from "@/lib/guard";
import { analyzeUnjudged } from "@/lib/pipeline";
import { savePasted } from "@/lib/store";
import type { Email } from "@/lib/types";

export const maxDuration = 60;
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/**
 * Analyses an email the visitor pasted in (untrusted like any other email).
 * Signed-in users: saved to their own workspace. Sandbox: analysed and returned, NEVER stored.
 */
export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 16_000, rpm: 20 });
  if (g instanceof NextResponse) return g;
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Open the sandbox or sign in first." }, { status: 401 });
  const b = g.body;
  const creator = getCreator(clip(b.creatorId, 40));
  const body = clip(b.body, 8000);
  const address = clip(b.fromAddress, 200);
  if (!creator) return NextResponse.json({ error: "Choose which creator this email is for." }, { status: 400 });
  if (body.length < 5) return NextResponse.json({ error: "Paste the email text." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return NextResponse.json({ error: "Enter the sender's email address, e.g. name@brand.com." }, { status: 400 });

  const email: Email = {
    id: "p-" + createHash("sha1").update([viewer.owner, creator.id, address, clip(b.subject, 200), body].join("\n")).digest("hex").slice(0, 8),
    creatorId: creator.id,
    from: { name: clip(b.fromName, 100) || address.split("@")[0], address },
    replyTo: clip(b.replyTo, 200) || null,
    subject: clip(b.subject, 200) || "(no subject)",
    receivedAt: new Date().toISOString(),
    pasted: true,
    attachments: clip(b.attachments, 500).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10),
    body,
  };

  if (viewer.kind === "user") {
    await savePasted(viewer, email);
    const r = await analyzeEmail({ viewer, email, persist: "owner", ipKey: g.ipKey, geminiKey: g.geminiKey });
    // The email stays saved so it can be analysed later; the page shows why it is not analysed yet.
    if (!r.ok) return NextResponse.json({ id: email.id, error: r.error, capped: r.capped ?? null }, { status: r.status });
    return NextResponse.json({ id: email.id });
  }

  // Sandbox: nothing is written to the database.
  const r = await analyzeEmail({ viewer, email, persist: "none", ipKey: g.ipKey, geminiKey: g.geminiKey });
  if (r.ok) return NextResponse.json({ sandbox: true, email, analysis: r.analysis });
  const analysis = analyzeUnjudged(email, creator, getBrands(), getNow(), r.error);
  return NextResponse.json({ sandbox: true, email, analysis, notice: r.error, capped: r.capped ?? null });
}

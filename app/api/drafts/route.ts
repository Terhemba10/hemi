import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { getRows } from "@/lib/data";
import { guard } from "@/lib/guard";
import { saveDraft } from "@/lib/store";
import { DEAL_LABELS } from "@/lib/types";

export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 10_000, rpm: 60 });
  if (g instanceof NextResponse) return g;
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Open the sandbox or sign in first." }, { status: 401 });
  const emailId = typeof g.body.emailId === "string" ? g.body.emailId : "";
  const text = typeof g.body.text === "string" ? g.body.text : "";
  const status = g.body.status === "approved" ? "approved" : "draft";
  const row = (await getRows(viewer)).find((r) => r.email.id === emailId);
  if (!row) return NextResponse.json({ error: "Unknown email" }, { status: 404 });
  if (!row.analysis?.draft || !DEAL_LABELS.includes(row.analysis.label))
    return NextResponse.json({ error: "Hemi does not keep replies for scams, spam or emails it could not judge." }, { status: 400 });
  if (!text.trim() || text.length > 6000) return NextResponse.json({ error: "Draft must be 1-6000 characters." }, { status: 400 });
  // Saves to the database only. There is deliberately no code anywhere that sends email.
  await saveDraft(viewer, { emailId, text, status, updatedAt: new Date().toISOString() });
  return NextResponse.json({ ok: true });
}

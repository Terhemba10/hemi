import { NextResponse } from "next/server";
import { getRows } from "@/lib/data";
import { saveDraft } from "@/lib/store";
import { DEAL_LABELS } from "@/lib/types";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const emailId = typeof body?.emailId === "string" ? body.emailId : "";
  const text = typeof body?.text === "string" ? body.text : "";
  const status = body?.status === "approved" ? "approved" : "draft";
  const row = getRows().find((r) => r.email.id === emailId);
  if (!row) return NextResponse.json({ error: "Unknown email" }, { status: 404 });
  if (!row.analysis?.draft || !DEAL_LABELS.includes(row.analysis.label))
    return NextResponse.json({ error: "Hemi does not keep replies for scams, spam or emails it could not judge." }, { status: 400 });
  if (!text.trim() || text.length > 6000) return NextResponse.json({ error: "Draft must be 1-6000 characters." }, { status: 400 });
  // Saves locally only. There is deliberately no code anywhere that sends email.
  saveDraft({ emailId, text, status, updatedAt: new Date().toISOString() });
  return NextResponse.json({ ok: true });
}

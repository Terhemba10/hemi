import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { getRows } from "@/lib/data";
import { guard } from "@/lib/guard";
import { deleteDraft, saveDraft } from "@/lib/store";
import { DEAL_LABELS } from "@/lib/types";

/** Drafts are only suggestions saved for the user to copy. Nothing here (or anywhere in Hemi) sends email. */
export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 10_000, rpm: 60 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  const emailId = typeof g.body.emailId === "string" ? g.body.emailId : "";
  const text = typeof g.body.text === "string" ? g.body.text : "";
  const status = g.body.status === "approved" ? "approved" : "draft";
  const row = (await getRows(viewer)).find((r) => r.email.id === emailId);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!row.analysis?.draft || !DEAL_LABELS.includes(row.analysis.label))
    return NextResponse.json({ error: "Hemi does not keep replies for scams, spam or emails it could not judge." }, { status: 400 });
  if (!text.trim() || text.length > 6000) return NextResponse.json({ error: "Draft must be 1-6000 characters." }, { status: 400 });
  await saveDraft(viewer, { emailId, text, status, updatedAt: new Date().toISOString() });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const g = await guard(req, { maxBytes: 1_000, rpm: 60 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  const emailId = typeof g.body.emailId === "string" ? g.body.emailId : "";
  if (!(await deleteDraft(viewer, emailId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

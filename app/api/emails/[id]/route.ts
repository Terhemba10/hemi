import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { guard } from "@/lib/guard";
import { deleteEmail, getAnalyses, getDrafts, getOwnEmail } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

/** One of the caller's own emails with its result and draft. Someone else's id looks exactly like a missing one: 404. */
export async function GET(req: Request, { params }: Ctx) {
  const g = await guard(req, { method: "none", rpm: 120 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  const { id } = await params;
  const email = await getOwnEmail(viewer, id);
  if (!email) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ email, analysis: (await getAnalyses(viewer))[id] ?? null, draft: (await getDrafts(viewer))[id] ?? null });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const g = await guard(req, { method: "none", rpm: 60 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  const { id } = await params;
  if (!(await deleteEmail(viewer, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

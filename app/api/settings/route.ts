import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { guard } from "@/lib/guard";
import { saveSettings } from "@/lib/store";

export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 2_000, rpm: 30 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  const clean = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
  const s = { managerName: clean(g.body.managerName), agencyName: clean(g.body.agencyName), signature: clean(g.body.signature) };
  if (!s.managerName) return NextResponse.json({ error: "Your name is required." }, { status: 400 });
  await saveSettings(viewer, s);
  return NextResponse.json({ ok: true });
}

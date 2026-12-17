import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { guard } from "@/lib/guard";
import { saveSettings } from "@/lib/store";

export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 2_000, rpm: 30 });
  if (g instanceof NextResponse) return g;
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Open the sandbox or sign in first." }, { status: 401 });
  const clean = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
  const s = { managerName: clean(g.body.managerName), agencyName: clean(g.body.agencyName), signature: clean(g.body.signature) };
  if (!s.managerName) return NextResponse.json({ error: "Your name is required." }, { status: 400 });
  await saveSettings(viewer, s);
  return NextResponse.json({ ok: true });
}

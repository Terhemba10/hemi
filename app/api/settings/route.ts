import { NextResponse } from "next/server";
import { saveSettings } from "@/lib/store";

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  const clean = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
  const s = { managerName: clean(b?.managerName), agencyName: clean(b?.agencyName), signature: clean(b?.signature) };
  if (!s.managerName) return NextResponse.json({ error: "Your name is required." }, { status: 400 });
  saveSettings(s);
  return NextResponse.json({ ok: true });
}

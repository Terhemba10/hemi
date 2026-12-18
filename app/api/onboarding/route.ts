import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { guard } from "@/lib/guard";
import { completeOnboarding } from "@/lib/store";

export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 1_000, rpm: 20 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  const name = typeof g.body.name === "string" ? g.body.name.trim().slice(0, 100) : "";
  const kind = ["brand", "clients", "general"].includes(g.body.kind) ? g.body.kind : null;
  if (!name) return NextResponse.json({ error: "Please tell us your name." }, { status: 400 });
  if (!kind) return NextResponse.json({ error: "Choose what kind of emails you get." }, { status: 400 });
  await completeOnboarding(viewer, name, kind);
  return NextResponse.json({ ok: true });
}

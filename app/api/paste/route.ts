import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getBrands, getCreator, getNow } from "@/lib/data";
import { analyzeLive, analyzeOffline, hasApiKey } from "@/lib/pipeline";
import { getLiveAnalyses, getSettings, saveLiveAnalysis, savePasted } from "@/lib/store";
import type { Email } from "@/lib/types";

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/** Analyses an email the user pasted in. The text is treated as untrusted like any other email. */
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  const creator = getCreator(clip(b?.creatorId, 40));
  const body = clip(b?.body, 8000);
  const address = clip(b?.fromAddress, 200);
  if (!creator) return NextResponse.json({ error: "Choose which creator this email is for." }, { status: 400 });
  if (body.length < 5) return NextResponse.json({ error: "Paste the email text." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return NextResponse.json({ error: "Enter the sender's email address, e.g. name@brand.com." }, { status: 400 });

  const email: Email = {
    id: "p-" + createHash("sha1").update([creator.id, address, clip(b?.subject, 200), body].join("\n")).digest("hex").slice(0, 8),
    creatorId: creator.id,
    from: { name: clip(b?.fromName, 100) || address.split("@")[0], address },
    replyTo: clip(b?.replyTo, 200) || null,
    subject: clip(b?.subject, 200) || "(no subject)",
    receivedAt: new Date().toISOString(),
    attachments: clip(b?.attachments, 500).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10),
    body,
  };
  savePasted(email);

  if (!hasApiKey()) {
    analyzeOffline(email, creator, getBrands(), getSettings(), getNow()); // demo mode computes on the fly; nothing to cache
    return NextResponse.json({ id: email.id, mode: "demo" });
  }
  if (getLiveAnalyses()[email.id]) return NextResponse.json({ id: email.id, mode: "cached" });
  const a = await analyzeLive(email, creator, getBrands(), getSettings(), getNow());
  if (a.source !== "live") {
    const why = a.notes.find((n) => n.startsWith("The AI call failed")) ?? "AI unavailable.";
    return NextResponse.json({ error: why, id: email.id }, { status: 502 });
  }
  saveLiveAnalysis(a);
  return NextResponse.json({ id: email.id, mode: "live", provider: a.provider, model: a.model });
}

import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { analyzeEmail } from "@/lib/analysis-service";
import { apiUser } from "@/lib/auth";
import { guard } from "@/lib/guard";
import { getPasted, savePasted } from "@/lib/store";
import type { Email } from "@/lib/types";

export const maxDuration = 60;
const MAX_EMAILS = 100;
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/**
 * Saves an email the user pasted (encrypted, theirs only) and analyses it.
 * Without consent to the free-mode notice, or when AI is unavailable, only Hemi's offline safety checks run.
 * Emails are untrusted data and are never opened, followed or sent anywhere except to the AI after consent.
 */
export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 16_000, rpm: 20 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  const b = g.body;
  const body = clip(b.body, 8000);
  const address = clip(b.fromAddress, 200);
  if (body.length < 5) return NextResponse.json({ error: "Paste the email text." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return NextResponse.json({ error: "Enter the sender's email address, e.g. name@brand.com." }, { status: 400 });
  if ((await getPasted(viewer)).filter((e) => !e.sample).length >= MAX_EMAILS) return NextResponse.json({ error: `You have ${MAX_EMAILS} saved emails. Delete some to add more.` }, { status: 400 });

  const email: Email = {
    id: "p-" + createHash("sha1").update([viewer.id, address, clip(b.subject, 200), body].join("\n")).digest("hex").slice(0, 10),
    creatorId: "me",
    from: { name: clip(b.fromName, 100) || address.split("@")[0], address },
    replyTo: clip(b.replyTo, 200) || null,
    subject: clip(b.subject, 200) || "(no subject)",
    receivedAt: new Date().toISOString(),
    pasted: true,
    attachments: clip(b.attachments, 500).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10),
    body,
  };
  await savePasted(viewer, email);
  const r = await analyzeEmail({ viewer, email, persist: "owner", ipKey: g.ipKey, geminiKey: g.geminiKey });
  // The email stays saved either way. If AI was not used, the page shows the offline safety checks and says why.
  if (!r.ok) return NextResponse.json({ id: email.id, aiUsed: false, consent: r.consent ?? false, notice: r.error, capped: r.capped ?? null });
  return NextResponse.json({ id: email.id, aiUsed: true });
}

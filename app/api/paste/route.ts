import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { guard } from "@/lib/guard";
import { MAX_EMAILS, atEmailCap, ingestEmail } from "@/lib/ingest";
import type { Email } from "@/lib/types";

export const maxDuration = 60;
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/**
 * Saves an email the user pasted (encrypted, theirs only) and analyses it.
 * Without consent to the free-mode notice, or when AI is unavailable, only Hemi's offline safety checks run.
 * Emails are untrusted data and are never opened, followed or sent anywhere except to the AI after consent.
 */
export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 200_000, rpm: 20 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  const b = g.body;
  const body = clip(b.body, 8000);
  const address = clip(b.fromAddress, 200);
  if (body.length < 5) return NextResponse.json({ error: "Paste the email text." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return NextResponse.json({ error: "Enter the sender's email address, e.g. name@brand.example." }, { status: 400 });
  if (await atEmailCap(viewer)) return NextResponse.json({ error: `You have ${MAX_EMAILS} saved emails. Delete some to add more.` }, { status: 400 });

  const email: Email = {
    id: "p-" + createHash("sha1").update([viewer.id, address, clip(b.subject, 200), body].join("\n")).digest("hex").slice(0, 10),
    creatorId: "me",
    from: { name: clip(b.fromName, 100) || address.split("@")[0], address },
    replyTo: clip(b.replyTo, 200) || null,
    subject: clip(b.subject, 200) || "(no subject)",
    receivedAt: new Date().toISOString(),
    pasted: true,
    source: "paste",
    attachments: clip(b.attachments, 500).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10),
    body,
  };
  return NextResponse.json(await ingestEmail(viewer, email, g.ipKey, g.geminiKey));
}

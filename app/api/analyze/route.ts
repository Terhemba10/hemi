import { NextResponse } from "next/server";
import { getAllEmails } from "@/lib/data";
import { jobStatus, startJob } from "@/lib/jobs";
import { hasApiKey } from "@/lib/pipeline";
import { getLiveAnalyses } from "@/lib/store";

/** Starts a background run (each email is analysed once; cached results are skipped). */
export async function POST(req: Request) {
  if (!hasApiKey()) return NextResponse.json({ error: "No AI provider key is set. Hemi is in demo mode." }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const emails = body?.emailId ? getAllEmails().filter((e) => e.id === body.emailId) : getAllEmails();
  if (!emails.length) return NextResponse.json({ error: "Unknown email" }, { status: 404 });
  return NextResponse.json(startJob(emails, !!body?.force));
}

/** Progress for the UI. */
export async function GET() {
  const cached = Object.keys(getLiveAnalyses()).length;
  return NextResponse.json({ ...jobStatus(), cached, total_emails: getAllEmails().length });
}

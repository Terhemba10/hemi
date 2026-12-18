import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { ACCEPTED, MAX_FILE_BYTES, MAX_FILES, UploadError, extractFile } from "@/lib/extract";
import { guard } from "@/lib/guard";
import { MAX_EMAILS, atEmailCap, ingestEmail } from "@/lib/ingest";
import type { Email } from "@/lib/types";

export const maxDuration = 60;

const clip = (v: string | undefined, n: number) => (v ?? "").trim().slice(0, n);
export interface UploadResult {
  name: string;
  ok: boolean;
  id?: string;
  error?: string;
  aiUsed?: boolean;
  consent?: boolean;
  notice?: string;
  capped?: string | null;
  truncated?: boolean;
}

/**
 * Upload .txt / .eml / .pdf / .docx files. Each file becomes ONE email in the caller's own inbox (encrypted).
 * The file is read in memory, turned into text and thrown away; it is never stored.
 * File text is untrusted data: it goes through the same injection, scam and spam checks as a pasted email.
 */
export async function POST(req: Request) {
  const g = await guard(req, { method: "none", rpm: 30 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;

  if (!(req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) return NextResponse.json({ error: "Send the files as a form upload." }, { status: 415 });
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_FILES * MAX_FILE_BYTES + 1_000_000) return NextResponse.json({ error: "That upload is too big (5 MB per file, 10 files at a time)." }, { status: 413 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "The upload could not be read. Please try again." }, { status: 400 });
  }
  const files = form.getAll("file").filter((f): f is File => typeof f !== "string");
  if (files.length === 0) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  if (files.length > MAX_FILES) return NextResponse.json({ error: `You can upload up to ${MAX_FILES} files at a time.` }, { status: 400 });

  const results: UploadResult[] = [];
  for (const f of files) {
    const name = clip(f.name.replace(/[\\/]/g, "_"), 120) || "file";
    try {
      if (f.size > MAX_FILE_BYTES) throw new UploadError("size", `"${name}" is too big (5 MB maximum per file).`);
      if (await atEmailCap(viewer)) throw new UploadError("size", `You have ${MAX_EMAILS} saved emails. Delete some to add more.`);
      const x = await extractFile(new Uint8Array(await f.arrayBuffer()), name);
      const base = name.replace(/\.[^.]+$/, "");
      const email: Email = {
        id: `p-${createHash("sha1").update([viewer.id, name, x.text].join("\n")).digest("hex").slice(0, 10)}`,
        creatorId: "me",
        from: { name: clip(x.from?.name, 100) || base, address: clip(x.from?.address, 200) || "uploaded-file@hemi.invalid" },
        replyTo: clip(x.replyTo, 200) || null,
        subject: clip(x.subject, 200) || base,
        receivedAt: new Date().toISOString(),
        pasted: true,
        source: "upload",
        attachments: [],
        body: x.text,
      };
      results.push({ name, ok: true, truncated: x.truncated, ...(await ingestEmail(viewer, email, g.ipKey, g.geminiKey)) });
    } catch (e) {
      // Only our own friendly messages are shown; anything unexpected becomes a generic one (no file contents in logs or errors).
      results.push({ name, ok: false, error: e instanceof UploadError ? e.message : "This file could not be read. Paste the text instead." });
    }
  }
  return NextResponse.json({ results, accepted: ACCEPTED });
}

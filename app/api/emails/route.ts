import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { guard } from "@/lib/guard";
import { revokeStored } from "@/lib/gmail-connect";
import { deleteAllEmails } from "@/lib/store";

/** "Delete all my emails": only the caller's own emails, results and drafts. The account and settings stay. */
export async function DELETE(req: Request) {
  const g = await guard(req, { method: "none", rpm: 10 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  await revokeStored(viewer.id); // take the Gmail permission back at Google before the token is deleted
  return NextResponse.json({ ok: true, deleted: await deleteAllEmails(viewer) });
}

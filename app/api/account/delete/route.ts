import { NextResponse } from "next/server";
import { SESSION_COOKIE, apiUser } from "@/lib/auth";
import { guard } from "@/lib/guard";
import { revokeStored } from "@/lib/gmail-connect";
import { deleteAccount } from "@/lib/store";

/** Deletes the account and everything in it. The caller must send {"confirm":"DELETE"}. */
export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 500, rpm: 5 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  if (g.body.confirm !== "DELETE") return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 });
  await revokeStored(viewer.id); // even if the feature is switched off later, a stored Gmail permission is taken back
  await deleteAccount(viewer);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}

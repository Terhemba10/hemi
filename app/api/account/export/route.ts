import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { guard } from "@/lib/guard";
import { exportUser } from "@/lib/store";

/** Everything stored for the signed-in user, as a JSON download. */
export async function GET(req: Request) {
  const g = await guard(req, { method: "none", rpm: 10 });
  if (g instanceof NextResponse) return g;
  const viewer = await apiUser();
  if (viewer instanceof Response) return viewer;
  return new NextResponse(JSON.stringify(await exportUser(viewer), null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="hemi-export.json"' },
  });
}

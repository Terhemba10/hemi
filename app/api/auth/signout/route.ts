import { NextResponse } from "next/server";
import { SESSION_COOKIE, appOrigin, destroySession } from "@/lib/auth";
import { guard } from "@/lib/guard";

export async function POST(req: Request) {
  const g = await guard(req, { method: "none", rpm: 20 });
  if (g instanceof NextResponse) return g;
  const token = req.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  if (token) await destroySession(decodeURIComponent(token));
  const res = NextResponse.redirect(new URL("/", appOrigin(req)), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}

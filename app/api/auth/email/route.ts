import { NextResponse } from "next/server";
import { appOrigin, authConfig, createLoginToken, sendLoginEmail, validEmail } from "@/lib/auth";
import { guard } from "@/lib/guard";
import { bump } from "@/lib/limits";

/** Emails a one-time sign-in link. The answer is the same whether or not the address has an account. */
export async function POST(req: Request) {
  const g = await guard(req, { maxBytes: 1_000, rpm: 10 });
  if (g instanceof NextResponse) return g;
  const cfg = authConfig();
  if (!cfg.email && !cfg.emailDevLink) return NextResponse.json({ error: "Email sign-in is not set up on this deployment. Use Google or the sandbox." }, { status: 503 });
  if (!validEmail(g.body.email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  const email = g.body.email.trim().toLowerCase();
  if (!(await bump("login-email", email, 5))) return NextResponse.json({ error: "Too many sign-in emails for that address today." }, { status: 429 });
  const link = `${appOrigin(req)}/signin/verify?token=${await createLoginToken(email)}`;
  if (cfg.email) {
    await sendLoginEmail(email, link).catch(() => false); // do not reveal delivery problems or whether the address is known
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ ok: true, devLink: link }); // local development only
}

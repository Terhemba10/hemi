/** Basic abuse protection for API routes: same-origin check, body size limit, JSON only, and a per-IP request rate limit. */
import { NextResponse } from "next/server";
import { bump, ipKey as hashIp } from "./limits";

/** On Vercel x-forwarded-for is set by the platform (client-supplied values are overwritten). */
export function clientIp(h: Headers): string {
  const xff = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return xff || h.get("x-real-ip")?.trim() || "local";
}

const KEY_RE = /^[A-Za-z0-9_-]{20,100}$/;
/** The visitor's own Gemini key, if they sent one in the request header. Only its shape is checked here. */
export function ownGeminiKey(h: Headers): string | null {
  const k = h.get("x-hemi-gemini-key")?.trim();
  return k && KEY_RE.test(k) ? k : null;
}

export interface Guarded {
  ip: string;
  ipKey: string;
  body: any;
  geminiKey: string | null;
}

const fail = (error: string, status: number, extra: Record<string, unknown> = {}) => NextResponse.json({ error, ...extra }, { status });

export async function guard(req: Request, opts: { maxBytes?: number; rpm?: number; method?: "json" | "none" } = {}): Promise<Guarded | NextResponse> {
  const { maxBytes = 20_000, rpm = 40, method = "json" } = opts;
  const h = req.headers;

  // 1. Same-origin only (blocks other sites from posting to our API with a visitor's cookies).
  const origin = h.get("origin");
  const host = h.get("host");
  if (origin) {
    let ok = false;
    try {
      ok = new URL(origin).host === host;
    } catch {}
    if (!ok) return fail("Cross-site requests are not allowed.", 403);
  } else if (!["same-origin", "none"].includes(h.get("sec-fetch-site") ?? "")) {
    return fail("Cross-site requests are not allowed.", 403);
  }

  // 2. Per-IP request rate (per minute).
  const ip = clientIp(h);
  const key = hashIp(ip);
  const minute = Math.floor(Date.now() / 60_000);
  // Counted per route, so ordinary browsing cannot use up the small limits on delete and export. A wider cap covers all routes together.
  const route = new URL(req.url).pathname.replace(/^(\/api\/emails)\/.+/, "$1/:id");
  if (!(await bump("rpm", `${key}:${minute}`, 240)) || !(await bump("rpm", `${key}:${req.method}${route}:${minute}`, rpm))) return fail("Too many requests. Please wait a minute and try again.", 429);

  // 3. Size limit and JSON.
  let body: any = {};
  if (method === "json") {
    const declared = Number(h.get("content-length") ?? 0);
    if (declared > maxBytes) return fail(`Request too large (limit ${Math.round(maxBytes / 1000)} KB).`, 413);
    if (!(h.get("content-type") ?? "").includes("application/json")) return fail("Send JSON.", 415);
    const text = await req.text();
    if (text.length > maxBytes) return fail(`Request too large (limit ${Math.round(maxBytes / 1000)} KB).`, 413);
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      return fail("That was not valid JSON.", 400);
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) return fail("Send a JSON object.", 400);
  }
  return { ip, ipKey: key, body, geminiKey: ownGeminiKey(h) };
}

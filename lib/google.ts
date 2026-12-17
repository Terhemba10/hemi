/** Google sign-in (OpenID Connect, authorization-code flow with PKCE, state and nonce). */
import { createHash, randomBytes } from "node:crypto";

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const b64 = (b: Buffer) => b.toString("base64url");

export function newTransaction() {
  const verifier = b64(randomBytes(32));
  return { state: b64(randomBytes(16)), nonce: b64(randomBytes(16)), verifier, challenge: b64(createHash("sha256").update(verifier).digest()) };
}

export function authUrl(o: { clientId: string; redirectUri: string; state: string; nonce: string; challenge: string }) {
  const p = new URLSearchParams({
    client_id: o.clientId, redirect_uri: o.redirectUri, response_type: "code", scope: "openid email",
    state: o.state, nonce: o.nonce, code_challenge: o.challenge, code_challenge_method: "S256", prompt: "select_account",
  });
  return `${AUTH}?${p}`;
}

export interface IdClaims { sub: string; email: string; email_verified: boolean; aud: string; iss: string; exp: number; nonce?: string }

export function decodeIdToken(idToken: string): IdClaims {
  const part = idToken.split(".")[1];
  if (!part) throw new Error("bad id_token");
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
}

/** Checks the claims Google documents as required: issuer, audience, expiry, nonce and a verified email. */
export function checkClaims(c: IdClaims, clientId: string, nonce: string, nowSec = Math.floor(Date.now() / 1000)) {
  if (!["https://accounts.google.com", "accounts.google.com"].includes(c.iss)) throw new Error("wrong issuer");
  if (c.aud !== clientId) throw new Error("wrong audience");
  if (c.exp <= nowSec) throw new Error("expired");
  if (c.nonce !== nonce) throw new Error("wrong nonce");
  if (!c.email || c.email_verified !== true) throw new Error("email not verified");
  return { sub: c.sub, email: c.email.toLowerCase() };
}

/** Exchanges the code over TLS directly with Google (so the ID token comes straight from Google, as the docs allow). */
export async function exchangeCode(o: { code: string; verifier: string; clientId: string; clientSecret: string; redirectUri: string }): Promise<IdClaims> {
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code: o.code, client_id: o.clientId, client_secret: o.clientSecret, redirect_uri: o.redirectUri, grant_type: "authorization_code", code_verifier: o.verifier }),
  });
  if (!res.ok) throw new Error(`Google sign-in failed (${res.status})`);
  const j = (await res.json()) as { id_token?: string };
  if (!j.id_token) throw new Error("no id_token");
  return decodeIdToken(j.id_token);
}

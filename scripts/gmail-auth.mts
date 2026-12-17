/**
 * One-time, owner only: gets a read-only Gmail refresh token and writes it straight into .env.local
 * (GMAIL_REFRESH_TOKEN). The token is NEVER printed. Uses a loopback redirect: add
 * http://127.0.0.1:53682/cb as an authorised redirect URI on your Google OAuth client first.
 * While the OAuth consent screen is in "Testing", Google expires this token after 7 days: run this again.
 */
import fs from "node:fs";
import http from "node:http";
import { createHash, randomBytes } from "node:crypto";

const load = () => {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
};
load();
const id = process.env.GOOGLE_CLIENT_ID, secret = process.env.GOOGLE_CLIENT_SECRET;
if (!id || !secret) throw new Error("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local first.");
const redirect = "http://127.0.0.1:53682/cb";
const verifier = randomBytes(32).toString("base64url");
const state = randomBytes(16).toString("base64url");
const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
  client_id: id, redirect_uri: redirect, response_type: "code", scope: "https://www.googleapis.com/auth/gmail.readonly",
  access_type: "offline", prompt: "consent", state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
});
console.log("Open this URL in your browser and approve read-only access:\n" + url);
const srv = http.createServer(async (req, res) => {
  const u = new URL(req.url!, redirect);
  if (u.pathname !== "/cb") return void res.end();
  if (u.searchParams.get("state") !== state || !u.searchParams.get("code")) { res.end("Failed."); srv.close(); return; }
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code: u.searchParams.get("code")!, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code", code_verifier: verifier }) });
  const j = (await r.json()) as { refresh_token?: string };
  if (!j.refresh_token) { res.end("No refresh token returned."); console.error("No refresh token returned."); srv.close(); return; }
  let env = fs.readFileSync(".env.local", "utf8").replace(/^GMAIL_REFRESH_TOKEN=.*\r?\n?/m, "");
  env = env.replace(/\s*$/, "\n") + `GMAIL_REFRESH_TOKEN=${j.refresh_token}\n`;
  fs.writeFileSync(".env.local", env);
  res.end("Done. You can close this tab.");
  console.log("Saved GMAIL_REFRESH_TOKEN to .env.local (not shown).");
  srv.close();
});
srv.listen(53682, "127.0.0.1");

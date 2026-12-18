/** Saves one email for a user (encrypted, theirs only) and analyses it. Shared by "paste" and "upload". */
import { analyzeEmail } from "./analysis-service";
import { getPasted, savePasted } from "./store";
import type { Email } from "./types";
import type { UserViewer } from "./viewer";

export const MAX_EMAILS = 100;

export async function ingestEmail(viewer: UserViewer, email: Email, ipKey: string, geminiKey: string | null) {
  await savePasted(viewer, email);
  const r = await analyzeEmail({ viewer, email, persist: "owner", ipKey, geminiKey });
  // The email stays saved either way. If AI was not used, the page shows the offline safety checks and says why.
  if (!r.ok) return { id: email.id, aiUsed: false, consent: r.consent ?? false, notice: r.error, capped: r.capped ?? null };
  return { id: email.id, aiUsed: true };
}
export async function atEmailCap(viewer: UserViewer) {
  return (await getPasted(viewer)).filter((e) => !e.sample).length >= MAX_EMAILS;
}

import { NextResponse } from "next/server";
import { getBrands, getCreator, getEmails, getNow } from "@/lib/data";
import { analyzeLive, hasApiKey } from "@/lib/pipeline";
import { getLiveAnalyses, getSettings, saveLiveAnalysis } from "@/lib/store";

export const maxDuration = 300;

/** Runs Claude on the server. The API key never leaves the server. */
export async function POST(req: Request) {
  if (!hasApiKey()) return NextResponse.json({ error: "No ANTHROPIC_API_KEY set. Hemi is in demo mode." }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const done = getLiveAnalyses();
  const todo = body?.emailId ? getEmails().filter((e) => e.id === body.emailId) : getEmails().filter((e) => !done[e.id]);
  if (!todo.length) return NextResponse.json({ analysed: 0 });
  const settings = getSettings();
  const brands = getBrands();
  const now = getNow();
  let analysed = 0;
  for (let i = 0; i < todo.length; i += 3) {
    await Promise.all(
      todo.slice(i, i + 3).map(async (email) => {
        const a = await analyzeLive(email, getCreator(email.creatorId)!, brands, settings, now);
        saveLiveAnalysis(a);
        analysed++;
      }),
    );
  }
  return NextResponse.json({ analysed });
}

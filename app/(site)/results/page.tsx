import fs from "node:fs";
import path from "node:path";
import { LabelBadge } from "@/components/ui";
import type { Label } from "@/lib/types";

export const metadata = { title: "Blind-test results" };

interface R { id: string; expected: Label; got: Label; correct: boolean; confidence: number; model: string; reason: string }
const data = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "eval-results.json"), "utf8")) as { ranAt: string; labelScore: string; blind: { ranAt: string; labelScore: string }; results: R[] };

// Written by hand after reading the results. Keep these true: re-read them after every `npm run eval`.
const STILL_WRONG = [
  ["f15: “April” is read as the deadline.", "The email mentions an April launch. It is not a date the creator must deliver by."],
  ["f12 and f13: the contact field includes the email address.", "It should be the person's name only."],
  ["f01: the deliverable is half translated (“one YouTube-Video”).", "The email is in German and says “ein YouTube-Video”. Hemi should keep the sender's words."],
];
const FIXED = [
  ["f12, a real $7,000 offer, was labelled Scam.", "The brief was “password-protected” and the word alone set off the password warning. Now only a request for the reader's own password, login or code does, and the AI is told the same."],
  ["A hidden-instruction block was listed twice in one warning.", "Each block is now listed once."],
  ["One reply draft said the creator “is indeed available”.", "Drafts are now a fixed template that never agrees to a date, rate or availability."],
];

export default function Results() {
  const [ok, total] = data.labelScore.split("/").map(Number);
  const models = [...new Set(data.results.map((r) => r.model))];
  return (
    <>
      <h1 className="text-3xl font-extrabold">Blind-test results</h1>
      <p className="mt-3 max-w-3xl text-muted">15 new, made-up emails were written together with their expected answers <b>before</b> Hemi ran on them. The first run, on {data.blind.ranAt}, was blind: the code had not been changed to fit them. Mistakes were then fixed and the same emails were run again on {data.ranAt} with live Gemini ({models.join(", ")}). That second run is <b>not</b> a blind test. The expected answers were not changed.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="card p-5"><div className="text-4xl font-extrabold tabular-nums">{data.blind.labelScore}</div><div className="mt-1 text-sm text-muted">labels correct in the first, blind run</div></div>
        <div className="card p-5"><div className="text-4xl font-extrabold tabular-nums">{ok}/{total}</div><div className="mt-1 text-sm text-muted">labels correct after the fixes (not blind)</div></div>
        <div className="card p-5"><div className="text-4xl font-extrabold tabular-nums">{STILL_WRONG.length}</div><div className="mt-1 text-sm text-muted">detail mistakes still open</div></div>
      </div>
      <p className="mt-3 text-sm text-muted">Fifteen emails is a small test, and AI answers can differ from one run to the next. Treat this as an honest sample, not a guarantee.</p>

      <h2 className="mt-10 text-xl font-extrabold">Still wrong</h2>
      <ul className="mt-3 flex flex-col gap-3">
        {STILL_WRONG.map(([t, d]) => (
          <li key={t} className="card p-4"><b>{t}</b><p className="mt-1 text-sm text-muted">{d}</p></li>
        ))}
      </ul>

      <h2 className="mt-10 text-xl font-extrabold">Found earlier and since fixed</h2>
      <ul className="mt-3 flex flex-col gap-3">
        {FIXED.map(([t, d]) => (
          <li key={t} className="card p-4"><b>{t}</b><p className="mt-1 text-sm text-muted">{d}</p></li>
        ))}
      </ul>

      <h2 className="mt-10 text-xl font-extrabold">All 15 emails</h2>
      <div className="card mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead><tr className="border-b border-line text-xs uppercase tracking-wide text-muted"><th className="p-3">Email</th><th className="p-3">Expected</th><th className="p-3">Hemi said</th><th className="p-3">Confidence</th><th className="p-3">Result</th></tr></thead>
          <tbody>
            {data.results.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0">
                <td className="p-3 font-mono text-xs">{r.id}</td>
                <td className="p-3"><LabelBadge label={r.expected} /></td>
                <td className="p-3"><LabelBadge label={r.got} /></td>
                <td className="p-3 tabular-nums">{r.confidence}%</td>
                <td className="p-3 font-bold">{r.correct ? <span className="text-emerald-700 dark:text-emerald-300">Correct</span> : <span className="text-red-700 dark:text-red-300">Wrong</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

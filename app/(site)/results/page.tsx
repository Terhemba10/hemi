import fs from "node:fs";
import path from "node:path";
import { LabelBadge } from "@/components/ui";
import type { Label } from "@/lib/types";

export const metadata = { title: "Blind-test results" };

interface R { id: string; expected: Label; got: Label; correct: boolean; confidence: number; model: string; reason: string }
const data = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "eval-results.json"), "utf8")) as { ranAt: string; labelScore: string; results: R[] };

// Written by hand after reading the results. These were found, reported and deliberately NOT fixed so the score stays honest.
const MISTAKES = [
  ["f12 was labelled Scam, but it is a real $7,000 offer.", "The email said the PDF brief was “password-protected”, and Hemi's own safety check treats that word as a warning sign."],
  ["A hidden-instruction block was listed twice in one warning.", "Cosmetic, but wrong."],
  ["One reply draft said the creator “is indeed available”.", "Hemi should not promise availability for the creator. Managers must catch this when they review the draft."],
  ["“April launch” was read as a deadline.", "It is the campaign launch, not a date the creator must deliver by."],
];

export default function Results() {
  const [ok, total] = data.labelScore.split("/").map(Number);
  const models = [...new Set(data.results.map((r) => r.model))];
  return (
    <>
      <h1 className="text-3xl font-extrabold">Blind-test results</h1>
      <p className="mt-3 max-w-3xl text-muted">15 new, made-up emails were written together with their expected answers <b>before</b> Hemi ran on them, and the code was not changed to fit them. Run on {data.ranAt} with live Gemini ({models.join(", ")}; the stronger model had hit its free daily limit, so the fallback answered).</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="card p-5"><div className="text-4xl font-extrabold tabular-nums">{ok}/{total}</div><div className="mt-1 text-sm text-muted">labels correct</div></div>
        <div className="card p-5"><div className="text-4xl font-extrabold tabular-nums">{total - ok}</div><div className="mt-1 text-sm text-muted">label wrong</div></div>
        <div className="card p-5"><div className="text-4xl font-extrabold tabular-nums">{MISTAKES.length}</div><div className="mt-1 text-sm text-muted">mistakes found in total</div></div>
      </div>
      <p className="mt-3 text-sm text-muted">Fifteen emails is a small test. Treat this as an honest sample, not a guarantee.</p>

      <h2 className="mt-10 text-xl font-extrabold">Every mistake</h2>
      <ul className="mt-3 flex flex-col gap-3">
        {MISTAKES.map(([t, d]) => (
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

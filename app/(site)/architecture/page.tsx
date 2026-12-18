export const metadata = { title: "Architecture" };

const Box = ({ x, y, w = 150, h = 54, t, s, tone = "line" }: { x: number; y: number; w?: number; h?: number; t: string; s?: string; tone?: "line" | "brand" | "warn" }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx={10} fill={tone === "brand" ? "var(--brand-soft, #6D5EF61f)" : tone === "warn" ? "#FFC24726" : "var(--sunken)"} stroke={tone === "brand" ? "#6D5EF6" : tone === "warn" ? "#E0A020" : "var(--line)"} strokeWidth={1.5} />
    <text x={x + w / 2} y={y + (s ? h / 2 - 4 : h / 2 + 5)} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--fg)">{t}</text>
    {s && <text x={x + w / 2} y={y + h / 2 + 13} textAnchor="middle" fontSize={11} fill="var(--muted)">{s}</text>}
  </g>
);
const Arrow = ({ d }: { d: string }) => <path d={d} fill="none" stroke="var(--muted)" strokeWidth={1.5} markerEnd="url(#a)" />;

export default function Architecture() {
  return (
    <>
      <h1 className="text-3xl font-extrabold">Architecture</h1>
      <p className="mt-3 max-w-3xl text-muted">Hemi is a Next.js app on Vercel with a Neon Postgres database. The key design choice: <b>the AI never has the last word</b>. Deterministic code looks at every email first and checks the AI&apos;s answer afterwards.</p>

      <div className="card mt-6 overflow-x-auto p-4">
        <svg viewBox="0 0 900 330" role="img" aria-label="Diagram: an email goes through signal detection, then the AI classifier or offline rules, then the safety rules, then to the page and database" className="min-w-[760px] w-full">
          <defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--muted)" /></marker></defs>
          <Box x={10} y={20} t="Email" s="sample, pasted, Gmail" />
          <Box x={200} y={20} t="1. Signal detection" s="always runs, no AI" tone="brand" />
          <Box x={410} y={0} t="2a. AI classifier" s="Gemini · Groq · Claude" />
          <Box x={410} y={70} t="2b. Offline rules" s="no key / AI down" />
          <Box x={620} y={20} t="3. Safety rules" s="can only make it safer" tone="warn" />
          <Box x={760} y={150} w={130} t="Reply draft" s="you approve it" />
          <Arrow d="M160 47H198" /><Arrow d="M350 40L408 27" /><Arrow d="M350 55L408 97" /><Arrow d="M560 27L618 40" /><Arrow d="M560 97L618 55" />
          <Arrow d="M695 74V110H825V148" />
          <Box x={10} y={210} w={170} t="Browser" s="Next.js pages · own key in tab" />
          <Box x={230} y={210} w={170} t="API routes" s="guard · limits · size caps" tone="brand" />
          <Box x={450} y={210} w={170} t="Neon Postgres" s="drafts · cache · counters" />
          <Box x={450} y={280} w={170} h={40} t="Gmail (beta, optional)" s="read-only" />
          <Arrow d="M180 237H228" /><Arrow d="M400 237H448" /><Arrow d="M535 280V266" />
          <text x={640} y={240} fontSize={12} fill="var(--muted)">Every API call: same-origin check →</text>
          <text x={640} y={258} fontSize={12} fill="var(--muted)">per-IP rate → daily budgets → AI</text>
        </svg>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {[
          ["Detect first, judge second", "Signal detection finds scam patterns (fees, gift cards, lookalike domains, bank requests, hidden instructions to an AI) with plain code. The AI classifier then reads the email, and the safety rules combine both. If the AI says “Real deal” but the code sees a high-risk sign, the label becomes Scam or Needs checking. The AI can never lower a risk."],
          ["Hidden instructions", "Text that tries to give orders to an AI is detected, shown to the user as a warning, and cut out before the drafting step. No value inside it is used."],
          ["Provider layer", "Gemini is the default; Groq and Claude are optional. A queue with retry, cooldown and fallback model handles free-tier limits. Results are cached in Postgres so a repeat view costs nothing."],
          ["Cost protection", "Atomic daily counters in Postgres: per visitor, per network (salted hash) and one global cap. When a cap is hit the app says so, keeps showing saved results, and offers “use my own key”."],
          ["Accounts, privacy and the demo", "Google sign-in (OpenID Connect with PKCE) or a one-time emailed link. Sessions are random ids stored only as hashes. Every row belongs to a user_id and email text, results and drafts are encrypted at rest. The demo needs no account and stores nothing."],
          ["Connect Gmail (beta)", "Optional and read-only. Hemi only reads messages, never sends, deletes or changes anything, stores what it reads encrypted, and runs the AI on a message only when the user asks."],
        ].map(([t, d]) => (
          <section key={t} className="card p-5"><h2 className="font-extrabold">{t}</h2><p className="mt-2 text-sm text-muted">{d}</p></section>
        ))}
      </div>

      <h2 className="mt-10 text-xl font-extrabold">Honest limits</h2>
      <ul className="mt-3 list-disc pl-6 text-sm text-muted">
        <li>The 25 sample emails, creators and brands are bundled files. The database holds results, caches, drafts, approvals, users and usage.</li>
        <li>The free Gemini tier has small daily limits, so the global cap is low on purpose.</li>
        <li>Hemi is a demo, not a product for real mail. On 15 unseen made-up emails it first got 14 labels right; after fixing that mistake the same emails scored 15, which is no longer a blind result. Read the <a className="underline" href="/results">test results</a> for what is still wrong.</li>
      </ul>
    </>
  );
}

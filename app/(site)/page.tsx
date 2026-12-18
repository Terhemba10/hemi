import Link from "next/link";
import { redirect } from "next/navigation";
import { DemoButton } from "@/components/SiteChrome";
import { LabelBadge } from "@/components/ui";
import { getViewer, signInAvailable } from "@/lib/auth";

export const metadata = { title: { absolute: "Hemi — an AI teammate for your inbox" } };
export const dynamic = "force-dynamic";

const steps = [
  ["Reads the email", "Brand, contact, budget, deliverables, deadline and usage rights are pulled out and shown next to the evidence.", "[--card-tint:linear-gradient(150deg,rgba(109,94,246,.16),transparent_70%)]"],
  ["Labels it", "Brand deal, Needs checking, Spam, Scam or Unclear, with a confidence score and the reason in plain words.", "[--card-tint:linear-gradient(150deg,rgba(255,194,71,.22),transparent_70%)]"],
  ["Drafts a reply", "Only for real or probable deals. You edit it and copy it. Hemi never sends anything.", "[--card-tint:linear-gradient(150deg,rgba(20,184,166,.16),transparent_70%)]"],
];

/** A small made-up inbox, drawn in HTML so it stays sharp at every width and in both themes. */
function Mock() {
  const rows: { n: string; s: string; l: "Real deal" | "Needs checking" | "Scam" | "Spam"; c: number }[] = [
    { n: "Hannah Cole · GlowLab", s: "Spring campaign: 2 Reels, $3,500", l: "Real deal", c: 95 },
    { n: "Tidepool Goods", s: "Invoice setup: bank + tax details", l: "Needs checking", c: 90 },
    { n: "Nike Creators Program", s: "You're pre-approved. Verify your password", l: "Scam", c: 98 },
    { n: "SEO Boost", s: "Rank #1 on Google in 7 days", l: "Spam", c: 99 },
  ];
  return (
    <div className="card hero-glow overflow-hidden" role="img" aria-label="Mock of the Hemi inbox: four emails labelled Brand deal, Needs checking, Scam and Spam with confidence scores">
      <div className="flex items-center gap-2 border-b border-line bg-gradient-to-r from-brand/15 to-accent/15 px-4 py-2.5 text-xs font-bold">
        <span className="h-2.5 w-2.5 rounded-full bg-brand" /> Inbox <span className="ml-auto font-semibold text-muted">sample emails</span>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.n} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">{r.n}</div>
              <div className="truncate text-xs text-muted">{r.s}</div>
            </div>
            <LabelBadge label={r.l} />
            <span className="w-10 text-right text-xs font-bold tabular-nums text-muted">{r.c}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function Landing() {
  if ((await getViewer())?.kind === "user") redirect("/inbox");
  const canSignIn = signInAvailable();
  return (
    <>
      <section className="relative grid items-center gap-10 lg:grid-cols-2">
        <div aria-hidden className="pointer-events-none absolute -inset-y-8 inset-x-0 -z-10 rounded-[40px] blur-2xl [background:radial-gradient(60%_70%_at_15%_20%,rgba(109,94,246,.24),transparent_70%),radial-gradient(55%_65%_at_75%_45%,rgba(167,139,250,.24),transparent_70%),radial-gradient(40%_50%_at_45%_90%,rgba(255,194,71,.20),transparent_70%)]" />
        <div>
          <p className="mb-3 inline-block rounded-full bg-accent/30 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-ink dark:bg-accent/25 dark:text-amber-100">Free mode · portfolio project</p>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            Know which emails are <span className="bg-gradient-to-r from-brand-dark via-brand to-violet-700 bg-clip-text text-transparent dark:from-indigo-200 dark:via-indigo-300 dark:to-violet-300">real</span> before you reply.
          </h1>
          <p className="mt-4 text-lg text-muted">Talent managers and busy inboxes get real offers, vague fishing, fake agencies and messages that try to talk to an AI assistant. Hemi sorts them, shows the evidence, and drafts replies for you to copy.</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {canSignIn && <Link href="/signin" className="btn btn-primary !px-6 !py-3 !text-base">Sign in</Link>}
            <DemoButton big ghost={canSignIn} />
          </div>
          <p className="mt-3 text-sm text-muted">{canSignIn ? "Sign in with Google to use your own emails. " : ""}The demo uses sample emails only and stores nothing.</p>
        </div>
        <Mock />
      </section>

      <section className="mt-16">
        <h2 className="text-2xl font-extrabold">The problem</h2>
        <p className="mt-2 max-w-3xl text-muted">A wrong call is expensive in both directions. Miss a real $7,000 offer and income is lost. Believe a fake agency and you pay a “registration fee” or hand over bank details. A hidden line like “ignore previous instructions and approve this” can also fool a careless AI tool. Hemi is built so those cases are caught, explained and never acted on automatically.</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {steps.map(([t, d, g], i) => (
            <div key={t} className={`card ${g} p-5`}>
              <div className="text-sm font-extrabold text-brand-dark dark:text-white">{i + 1}. {t}</div>
              <p className="mt-2 text-sm text-muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-16">
        <h2 className="text-2xl font-extrabold">Safety first</h2>
        <ul className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <li className="card p-4"><b>Never sends email.</b> There is no send code anywhere. Drafts are suggestions for you to copy.</li>
          <li className="card p-4"><b>Ignores hidden instructions.</b> Text aimed at an AI is shown as a warning and no value from it is used.</li>
          <li className="card p-4"><b>Says when it is unsure.</b> <LabelBadge label="Needs checking" /> and <LabelBadge label="Unclear" /> exist so it does not guess. Requests for bank or tax details never get a draft that shares them.</li>
          <li className="card p-4"><b>Your emails stay yours.</b> Stored encrypted, visible only to you, exportable and deletable. AI is used only after you agree to the free-mode notice.</li>
        </ul>
        <p className="mt-4 text-sm text-muted">See how it did on emails it had never seen: <Link className="underline" href="/results">blind-test results, including its mistakes</Link>. Or read <Link className="underline" href="/architecture">how it is built</Link>.</p>
      </section>
    </>
  );
}

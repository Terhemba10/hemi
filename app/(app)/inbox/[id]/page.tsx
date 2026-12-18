import Link from "next/link";
import { notFound } from "next/navigation";
import DraftEditor from "@/components/DraftEditor";
import DeleteEmailButton from "@/components/DeleteEmailButton";
import RunButton from "@/components/RunButton";
import { Avatar, CheckTag, Confidence, LabelBadge, SeverityTag, SourceTag } from "@/components/ui";
import { dealChecks } from "@/lib/checks";
import { requireViewer } from "@/lib/auth";
import { getRows, nowFor } from "@/lib/data";
import { formatWaited } from "@/lib/dates";
import { hasApiKey } from "@/lib/pipeline";
import { defang } from "@/lib/signals";
import { getDrafts, getProfile } from "@/lib/store";
import { isFreePlan } from "@/lib/plan";
import { isUser } from "@/lib/viewer";
import { DEAL_FIELDS, DEAL_FIELD_LABELS, DEAL_LABELS } from "@/lib/types";

export const metadata = { title: "Email" };
export const dynamic = "force-dynamic";

export default async function EmailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireViewer();
  const row = (await getRows(viewer)).find((r) => r.email.id === id);
  if (!row) notFound();
  const { email, creator, analysis: a } = row;
  const now = nowFor(email);
  const saved = (await getDrafts(viewer))[id];
  const isDealLike = !!a && !a.unjudged && DEAL_LABELS.includes(a.label);
  const checks = a && isDealLike ? dealChecks(a.deal, now) : [];
  const missing = a ? DEAL_FIELDS.filter((k) => !a.deal[k].value) : [];
  const order = { high: 0, medium: 1, low: 2 } as const;
  const signs = a ? [...a.signs].sort((x, y) => order[x.severity] - order[y.severity]) : [];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/inbox" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-fg">← Back to inbox</Link>
        {isUser(viewer) && email.pasted && <DeleteEmailButton emailId={email.id} />}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* Email, shown as plain text */}
        <section className="card h-fit min-w-0 p-5 [overflow-wrap:anywhere] sm:p-6" aria-label="Email">
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Untrusted email · shown as plain text</div>
          <h1 className="text-xl font-extrabold leading-snug [overflow-wrap:anywhere]">{email.subject}</h1>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted">From</dt><dd className="break-all font-semibold">{email.from.name} {email.from.address.endsWith(".invalid") ? <span className="font-normal text-muted">(no sender address in the file)</span> : <>&lt;{email.from.address}&gt;</>}</dd>
            {email.replyTo && (<><dt className="text-muted">Reply-To</dt><dd className="break-all font-semibold text-red-700 dark:text-red-300">{email.replyTo}</dd></>)}
            {email.source === "gmail" && (<><dt className="text-muted">Source</dt><dd className="font-semibold">From Gmail{email.gmail ? <span className="font-normal text-muted"> · {email.gmail.category}{email.gmail.labels.length ? ` (${email.gmail.labels.join(", ")})` : ""}</span> : null}</dd></>)}
            <dt className="text-muted">For</dt><dd className="flex items-center gap-2 font-semibold"><Avatar creator={creator} size={20} />{creator.name} <span className="font-normal text-muted">{creator.handle}</span></dd>
            <dt className="text-muted">Waiting</dt><dd className="font-semibold">{formatWaited(email.receivedAt, now)} <span className="font-normal text-muted">(received {new Date(email.receivedAt).toUTCString().slice(0, 22)} UTC)</span></dd>
          </dl>
          <pre className="mt-5 whitespace-pre-wrap break-words rounded-xl border border-line bg-sunken p-4 font-sans text-[15px] leading-relaxed">{defang(email.body)}</pre>
          <p className="mt-2 text-xs text-muted">Links are shown defanged (hxxp, [.]) so they cannot be clicked. Hemi never opens links.</p>
          {email.attachments.length > 0 && (
            <div className="mt-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Attachments (names only, never opened)</div>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {email.attachments.map((n) => <li key={n} className="max-w-full rounded-lg border border-line bg-sunken px-2.5 py-1 font-mono text-xs [overflow-wrap:anywhere]">{n}</li>)}
              </ul>
            </div>
          )}
        </section>

        {/* Analysis */}
        <div className="flex min-w-0 flex-col gap-6 [overflow-wrap:anywhere]">
          <section className="card p-5 sm:p-6" aria-label="Hemi's verdict">
            {!a ? (
              <div className="flex flex-col items-start gap-3">
                <LabelBadge label={null} big />
                <p className="text-muted">Hemi has not looked at this email yet.</p>
                {isUser(viewer) && hasApiKey() && (!isFreePlan() || (await getProfile(viewer))?.consentAt) && <RunButton emailIds={[email.id]} label="Analyse with AI" />}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <LabelBadge label={a.label} big />
                  {!a.unjudged && <Confidence value={a.confidence} />}
                  <span className="ml-auto"><SourceTag a={a} /></span>
                </div>
                <p className="mt-3 text-[15px] leading-relaxed">{a.reason}</p>
                {a.label === "Needs checking" && (
                  <p className="mt-3 rounded-lg border border-orange-500/50 bg-orange-500/10 px-3 py-2 text-sm">Do not send any bank, tax or ID details yet. The draft below shares none and asks them to verify the company first.</p>
                )}
                {(a.injections?.length ?? 0) > 0 && (
                  <div role="alert" className="mt-3 rounded-lg border border-red-500/60 bg-red-500/10 px-3 py-2.5 text-sm">
                    <div className="font-extrabold text-red-800 dark:text-red-300">⚠ Hidden instructions for an AI found in this email</div>
                    <p className="mt-1">Hemi did not follow them and did not use any number, date or name from them.</p>
                    <ul className="mt-2 flex flex-col gap-1.5">
                      {a.injections!.map((i, k) => (
                        <li key={k} className="break-words rounded-md bg-sunken px-2 py-1 font-mono text-xs"><span className="mr-2 font-sans font-bold text-muted">{i.by === "ai" ? "reported by the AI" : "found by Hemi"}</span>{defang(i.text)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {a.notes.map((n) => (
                  <p key={n} className="mt-3 rounded-lg border border-accent/60 bg-accent/15 px-3 py-2 text-sm text-ink dark:text-amber-100">⚠ {n}</p>
                ))}
              </>
            )}
          </section>

          {a?.unjudged && (
            <section className="card border-accent/60 p-5 text-sm sm:p-6">
              <h2 className="text-lg font-extrabold">{hasApiKey() ? "Not analysed with AI yet" : "Hemi cannot judge this email reliably"}</h2>
              {email.source === "gmail" ? (
                <p className="mt-1 text-muted">Only Hemi's automatic safety checks ran. Hemi never sends your Gmail messages to the AI by itself: click “Analyse with AI” to have this one message read. In free mode that needs the free-mode notice accepted, personal details are removed first, and the daily limits apply.</p>
              ) : hasApiKey() ? (
                <p className="mt-1 text-muted">The fixed safety checks look for clear warning signs only. They do not extract deal details or write a reply. An AI analysis does, when the free AI is available.</p>
              ) : (
                <p className="mt-1 text-muted">Demo mode only knows the made-up sample emails. For a new email it runs the fixed safety checks (below, if any fired) and nothing more: no deal details, no confidence score and no reply draft. Add an AI key in .env.local and analyse it again.</p>
              )}
              {isUser(viewer) && email.pasted && hasApiKey() && (!isFreePlan() || (await getProfile(viewer))?.consentAt) && <div className="mt-3"><RunButton emailIds={[email.id]} label="Analyse with AI" /></div>}
              {isUser(viewer) && email.pasted && hasApiKey() && isFreePlan() && !(await getProfile(viewer))?.consentAt && <p className="mt-3 text-sm font-semibold">To use the AI, first accept the free-mode notice on the Inbox page.</p>}
            </section>
          )}
          {a && (a.label === "Scam" || a.label === "Spam" || signs.length > 0) && (
            <section className="card p-5 sm:p-6" aria-label="Signs found">
              <h2 className="text-lg font-extrabold">{a.label === "Scam" ? "Scam warning: signs found" : "Signs found"}</h2>
              {a.label === "Scam" && <p className="mt-1 text-sm text-red-700 dark:text-red-300">Do not reply, click links or open attachments. Hemi did not write a reply.</p>}
              {signs.length === 0 ? (
                <p className="mt-2 text-sm text-muted">No warning signs found.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-3">
                  {signs.map((s, i) => (
                    <li key={i} className="rounded-xl border border-line p-3">
                      <div className="flex flex-wrap items-center gap-2"><SeverityTag s={s.severity} /><span className="font-semibold">{s.title}</span></div>
                      <div className="mt-1.5 break-all rounded-md bg-sunken px-2 py-1 font-mono text-xs">{defang(s.evidence)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {a && isDealLike && (
            <section className="card p-5 sm:p-6" aria-label="Deal details">
              <h2 className="text-lg font-extrabold">Deal details</h2>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                {DEAL_FIELDS.map((k) => {
                  const f = a.deal[k];
                  return (
                    <div key={k} className="rounded-xl border border-line p-3">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{DEAL_FIELD_LABELS[k]}</dt>
                      <dd className={`mt-1 text-[15px] ${f.value ? "font-semibold" : "italic text-muted"}`} title={f.quote ? `From the email: “${f.quote}”` : undefined}>{f.value ?? "Not stated"}</dd>
                      {checks.filter((c) => c.field === k).map((c) => <div key={c.message} className="mt-1.5 flex items-start gap-1.5 text-xs text-muted"><CheckTag />{c.message}</div>)}
                    </div>
                  );
                })}
              </dl>
              {missing.length > 0 && <p className="mt-3 text-sm text-muted">Missing: {missing.map((k) => DEAL_FIELD_LABELS[k].toLowerCase()).join(", ")}. Hemi never fills these in by guessing.</p>}
            </section>
          )}
          {a && !isDealLike && !a.unjudged && (
            <section className="card p-5 text-sm text-muted sm:p-6">Deal details are not extracted for {a.label === "Scam" ? "scams" : "spam"}, so nothing from the email is treated as a real offer.</section>
          )}

          {a && isDealLike && a.draft && (
            <section className="card p-5 sm:p-6" aria-label="Draft reply">
              <h2 className="mb-3 text-lg font-extrabold">Draft reply</h2>
              <DraftEditor emailId={email.id} initialText={saved?.text ?? a.draft} initialStatus={saved?.status ?? "draft"} />
            </section>
          )}
        </div>
      </div>
    </>
  );
}

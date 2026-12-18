/**
 * A made-up webmail window in Hemi's own style, with an original envelope illustration. All HTML, CSS and SVG.
 * Every sender and email is invented. The picture is hidden from screen readers and described in text instead.
 * The markup is the finished state; the CSS animation only replays how it got there (none with reduced motion).
 */
import { LabelBadge } from "@/components/ui";

type Row = { initials: string; color: string; from: string; subject: string; preview: string; time: string; label: "Real deal" | "Scam" | "Spam"; warn?: string };
const ROWS: Row[] = [
  { initials: "ML", color: "#4F46E5", from: "Mira Lantz", subject: "Spring campaign: 2 reels", preview: "Budget is $2,400, live by 14 March.", time: "09:41", label: "Real deal" },
  { initials: "PD", color: "#BE123C", from: "Prize Desk", subject: "Your $5,000 is waiting", preview: "Send a $150 processing fee today to release it.", time: "09:12", label: "Scam", warn: "Asks for a fee before paying you" },
  { initials: "GR", color: "#475569", from: "Growth Rocket", subject: "10,000 followers this week", preview: "Limited time offer. Unsubscribe any time.", time: "08:55", label: "Spam" },
  { initials: "TB", color: "#0F766E", from: "Tobi at Fernline", subject: "Paid review of our desk lamp", preview: "We pay $600 and cover shipping.", time: "Yesterday", label: "Real deal" },
  { initials: "AR", color: "#B45309", from: "Account Review", subject: "Verify your password now", preview: "Your page will be deleted in 12 hours.", time: "Yesterday", label: "Scam" },
  { initials: "DN", color: "#6D28D9", from: "Deals Newsletter", subject: "This week's creator deals", preview: "Seats are limited for our masterclass.", time: "Mon", label: "Spam" },
];
const FOLDERS = [["Inbox", "6"], ["Promotions", "12"], ["Spam", "3"], ["Sent", ""]];
const at = (i: number) => ({ "--d": `${i * 0.35}s` }) as React.CSSProperties;

function Envelope() {
  return (
    <svg className="lp-envelope" viewBox="0 0 120 100" width="120" height="100" aria-hidden="true">
      <defs>
        <linearGradient id="lp-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6D5EF6" /><stop offset="1" stopColor="#3B2BC4" /></linearGradient>
      </defs>
      <rect x="28" y="8" width="64" height="56" rx="7" fill="#fff" stroke="#C7C2F5" />
      <path d="M38 22h44M38 32h44M38 42h26" stroke="#8B7BFF" strokeWidth="4" strokeLinecap="round" />
      <path d="M10 40 L60 68 L110 40 V86 a8 8 0 0 1-8 8 H18 a8 8 0 0 1-8-8 Z" fill="url(#lp-body)" />
      <path d="M12 92 L60 62 L108 92" fill="none" stroke="#A99BFF" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="60" cy="72" r="10" fill="#FFC247" />
      <path d="M55.5 72l3.2 3.2 6-6.4" fill="none" stroke="#17132E" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M104 14l2.6 6.4L113 23l-6.4 2.6L104 32l-2.6-6.4L95 23l6.4-2.6Z" fill="#FFC247" />
      <circle cx="14" cy="26" r="3.5" fill="#A99BFF" />
    </svg>
  );
}

export default function InboxMock() {
  return (
    <div className="relative min-w-0">
      <p className="sr-only">
        Illustration of an email inbox sorted by Hemi. Sample emails are labelled Brand deal, Scam and Spam. A brand deal from Mira Lantz opens into a summary with the brand, a $2,400 budget, a 14 March deadline and a draft reply ready. A scam asking for a processing fee is marked: asks for a fee before paying you. Hemi never sends; you decide.
      </p>
      <div aria-hidden="true">
        <div className="lp-top">
          <span className="lp-connected"><span className="lp-dot" />Connected to your inbox (read-only)</span>
          <Envelope />
        </div>
        <div className="lp-window card">
          <div className="lp-titlebar">
            <span className="lp-light" /><span className="lp-light" /><span className="lp-light" />
            <span className="lp-address">mail · your inbox</span>
          </div>
          <div className="flex">
            <ul className="lp-folders">
              {FOLDERS.map(([name, n], i) => (
                <li key={name} className={i === 0 ? "nav-active" : ""}><span>{name}</span><span>{n}</span></li>
              ))}
            </ul>
            <div className="min-w-0 flex-1">
              <ul>
                {ROWS.map((r, i) => (
                  <li key={r.from} className={`lp-row ${i === 0 ? "lp-open" : ""}`} style={at(i)}>
                    <span className="lp-avatar" style={{ background: r.color }}>{r.initials}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <b className="truncate text-[13px]">{r.from}</b>
                        <span className="ml-auto shrink-0 text-[11px] text-muted">{r.time}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-semibold">{r.subject}</span>
                          <span className="block truncate text-[12px] text-muted">{r.preview}</span>
                        </span>
                        <span className="lp-badge"><LabelBadge label={r.label} /></span>
                      </span>
                      {r.warn && <span className="lp-warn">⚠ {r.warn}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="lp-detail" style={at(0)}>
                <div className="flex items-center justify-between gap-2">
                  <b className="text-[13px]">Mira Lantz · Spring campaign</b>
                  <span className="lp-draft">Draft ready</span>
                </div>
                <dl className="mt-1 grid grid-cols-3 gap-2 text-[12px]">
                  <div><dt className="text-muted">Brand</dt><dd className="truncate font-bold">Northpeak</dd></div>
                  <div><dt className="text-muted">Budget</dt><dd className="font-bold">$2,400</dd></div>
                  <div><dt className="text-muted">Deadline</dt><dd className="font-bold">14 March</dd></div>
                </dl>
                <p className="mt-1 text-[12px] font-semibold">Hemi never sends. You decide.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

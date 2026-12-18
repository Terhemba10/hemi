import { geminiPlan } from "@/lib/plan";

export const metadata = { title: "Privacy" };
export const dynamic = "force-dynamic";

export default function Privacy() {
  const free = geminiPlan() === "free";
  return (
    <article className="max-w-3xl [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-extrabold [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
      <h1 className="text-3xl font-extrabold">Privacy</h1>
      <p className="text-muted">Plain English: what Hemi stores, who processes your text, and what you control.</p>

      <h2>What is stored</h2>
      <ul>
        <li><b>Account:</b> your email address, name, the kind of emails you get, when you accepted the free-mode notice, and a hashed sign-in session.</li>
        <li><b>Your emails and results:</b> the emails you add, Hemi&apos;s analysis of them and your drafts. Email text, results and drafts are <b>encrypted at rest</b> with an app-level key. They are visible only to you.</li>
        <li><b>Usage counters:</b> how many analyses you ran today, to enforce daily limits. Network addresses are only stored as a salted hash, and counters are deleted after a couple of days.</li>
        <li>Hemi does not write email content to logs. It uses no advertising or analytics trackers.</li>
      </ul>

      <h2>Uploaded files</h2>
      <ul>
        <li>You can upload <b>.txt, .eml, .pdf and .docx</b> files (5 MB each, 10 at a time). Hemi checks the real file type, reads the text on its server (for PDFs, only the text layer; scanned images are not read) and <b>does not keep the original file</b>. Only the extracted text is stored, as an email in your inbox, encrypted like pasted emails and visible only to you.</li>
        <li>Files are treated as untrusted. Nothing in them is run: no macros, no scripts, no links are opened and no outside requests are made. Hidden instructions aimed at an AI are flagged and ignored.</li>
        <li>Uploaded text follows the same rules as pasted text for AI use: it goes to Gemini only after the consent step (free mode), and only when you analyse it.</li>
        <li>Only the first 8,000 characters of a long file are used.</li>
      </ul>

      <h2>Which AI provider processes your text</h2>
      {free ? (
        <>
          <p><b>Hemi is in free mode.</b> When you choose to analyse an email, its text is sent to Google&apos;s Gemini API on the <b>free tier. Google may use that text to improve its products, and people may review it.</b> Do not add private, financial or sensitive emails.</p>
          <ul>
            <li>Before your first analysis you must tick a box to accept this. Until you do, only Hemi&apos;s offline checks run, and nothing leaves Hemi.</li>
            <li>Obvious personal details (the name part of email addresses, phone numbers, long digit strings) are removed before sending and put back in the result. This is best effort, not a guarantee.</li>
          </ul>
        </>
      ) : (
        <p>Hemi uses Google&apos;s <b>paid</b> Gemini API. Under Google&apos;s paid terms, text sent to it is not used to improve Google&apos;s products. Obvious personal details are not stripped in this mode.</p>
      )}
      <p>If you provide your own Gemini key, it stays in your browser tab&apos;s session storage, is sent with each request over HTTPS, and is not stored or logged by Hemi.</p>

      <h2>Nothing is sent without you</h2>
      <ul>
        <li>Hemi never sends email or messages. Drafts are suggestions for you to copy.</li>
        <li>Hemi does not connect to your mailbox. You paste emails in or upload files. (An off-by-default read-only Gmail connection exists for the site owner&apos;s own test account only.)</li>
        <li>Hemi never opens links or attachments.</li>
      </ul>

      <h2>The demo</h2>
      <p>“Try the demo” shows sample emails with saved results. It stores nothing about you, runs no AI and sets one plain cookie so the pages know you are in the demo.</p>

      <h2>Your controls</h2>
      <ul>
        <li><b>Export my data:</b> Settings has a button that downloads everything stored about you as a JSON file.</li>
        <li><b>Delete my account:</b> Settings removes your account and all your emails, results and drafts, after a confirmation step.</li>
        <li><b>Delete one email:</b> every email you added has a Delete button.</li>
      </ul>

      <h2>Cookies and providers</h2>
      <ul>
        <li>Cookies: a secure, httpOnly sign-in session; a short-lived sign-in check; the demo flag; and your light or dark choice (stored on your device).</li>
        <li>Providers: Vercel (hosting), Neon (database), Google (sign-in and the Gemini API).</li>
      </ul>
    </article>
  );
}

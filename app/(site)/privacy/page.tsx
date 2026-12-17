export const metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <article className="prose-hemi max-w-3xl [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-extrabold [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
      <h1 className="text-3xl font-extrabold">Privacy</h1>
      <p className="text-muted">Short version: use made-up emails. Hemi is a portfolio demo, not a service for real mail.</p>

      <h2>The sandbox</h2>
      <ul>
        <li>No sign-in. You get a random anonymous id in a cookie (7 days). Only made-up sample data is shown.</li>
        <li><b>Emails you paste in the sandbox are not stored.</b> They are sent to the AI, the result is returned to your page, and nothing is written to the database. Reload and it is gone.</li>
        <li>Your edited drafts and settings in the sandbox are saved against that anonymous id and deleted after about 7 days.</li>
      </ul>

      <h2>Signed-in accounts</h2>
      <ul>
        <li>We store your email address, a hashed session token, and what you create: settings, drafts, and emails you paste while signed in (plus their AI results).</li>
        <li>Sign-in is by Google (we only ask for your email address) or by an emailed one-time link.</li>
      </ul>

      <h2>What the AI provider sees</h2>
      <ul>
        <li>To analyse an email, its text is sent to Google&apos;s Gemini API. <b>On the free Gemini tier, Google may use that content to improve its products, and people may review it.</b> Google says not to submit sensitive or personal information on the free tier.</li>
        <li>So please do not paste real private, confidential or personal emails. Use made-up ones.</li>
        <li>If you use your own Gemini key, your own plan&apos;s terms apply to that content instead.</li>
      </ul>

      <h2>Your own Gemini key</h2>
      <ul>
        <li>It is kept in your browser tab&apos;s session storage only, and sent with each analysis request over HTTPS.</li>
        <li>The server uses it for that request, does not store it and does not log it. It is removed from any error text. Closing the tab clears it.</li>
      </ul>

      <h2>Limits and technical data</h2>
      <ul>
        <li>To stop abuse and cap cost, Hemi counts daily analyses per visitor, per network and overall. The network address is stored only as a salted hash, and counters are deleted after a couple of days.</li>
        <li>Hemi sets only cookies needed to work: the sandbox id, the sign-in session, and a short-lived sign-in check. It uses no advertising or analytics trackers.</li>
        <li>The hosting provider (Vercel) and database provider (Neon) process requests and data on Hemi&apos;s behalf.</li>
      </ul>

      <h2>Owner mode</h2>
      <p>The site owner can switch on a read-only Gmail connection for their own account, limited to a label called “Hemi test”. It is off unless the owner turns it on, and it is not available to any other user.</p>
    </article>
  );
}

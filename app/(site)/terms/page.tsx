export const metadata = { title: "Terms" };

export default function Terms() {
  return (
    <article className="max-w-3xl [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-extrabold [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
      <h1 className="text-3xl font-extrabold">Terms of use</h1>
      <p className="text-muted">Plain English. Hemi is a portfolio project run by one person, offered as it is.</p>

      <h2>What Hemi is</h2>
      <p>Hemi helps you read and sort emails: it labels them, shows its evidence and suggests a reply. It is a helper, not an advisor. <b>It can be wrong.</b> A blind test of 15 emails found 14 labels right (see Results). Always check an email yourself before you act on it, pay anyone, or share details.</p>

      <h2>Nothing is sent for you</h2>
      <ul>
        <li>Hemi never sends email or messages. Drafts are suggestions for you to copy and send yourself.</li>
        <li>Hemi never opens links or attachments in your emails.</li>
      </ul>

      <h2>Your responsibilities</h2>
      <ul>
        <li>Only add emails you are allowed to share with Hemi and with its AI provider (see Privacy).</li>
        <li>In free mode, do not add private, financial or sensitive emails.</li>
        <li>Do not misuse Hemi: no attacks, scraping, or trying to get around its limits or to reach other people&apos;s data.</li>
      </ul>

      <h2>Limits</h2>
      <p>Hemi runs on free services, so the number of AI analyses per person and per day is small. When a limit is reached you can still see your saved results and use the offline checks. Limits can change.</p>

      <h2>Your data</h2>
      <p>You can export everything Hemi stores about you, or delete your account and all your data, from Settings at any time. See the Privacy page for details.</p>

      <h2>No warranty</h2>
      <p>Hemi is provided “as is”, without promises of accuracy, availability or fitness for any purpose. To the extent the law allows, the owner is not liable for losses from using Hemi or relying on its results. The service may change or stop at any time.</p>

      <h2>Contact</h2>
      <p>Questions or requests about your data: use the contact details on the owner&apos;s portfolio page where you found this project.</p>
    </article>
  );
}

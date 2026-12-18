import { redirect } from "next/navigation";
import SignInForm from "@/components/SignInForm";
import { DemoButton } from "@/components/SiteChrome";
import { authConfig, getViewer, signInAvailable } from "@/lib/auth";

export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  "google-not-configured": "Google sign-in is not set up on this deployment.",
  "sign-in-failed": "Sign-in did not complete. Please try again.",
  "link-expired": "That sign-in link has expired or was already used. Request a new one.",
  "slow-down": "Too many attempts. Wait a minute and try again.",
};

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if ((await getViewer())?.kind === "user") redirect("/inbox");
  const { error } = await searchParams;
  const cfg = authConfig();
  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-3xl font-extrabold">Sign in to Hemi</h1>
      <p className="mt-2 text-muted">New here? Signing in with Google creates your account. We only ask for your email address.</p>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-500/50 bg-red-500/10 px-3 py-2 text-sm">{ERRORS[error] ?? "Something went wrong."}</p>}
      {signInAvailable() ? (
        <div className="card mt-6 p-5"><SignInForm google={cfg.google} email={cfg.email} devLink={cfg.emailDevLink} /></div>
      ) : (
        <p className="card mt-6 p-5 text-sm text-muted">Sign-in is switched off on this deployment. You can still try the demo with sample emails.</p>
      )}
      <div className="mt-6 text-center text-sm text-muted">
        <p className="mb-3">Just looking? No account needed. The demo uses sample emails only and stores nothing.</p>
        <div className="flex justify-center"><DemoButton ghost /></div>
      </div>
    </div>
  );
}

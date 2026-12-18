"use client";
import Link from "next/link";

/** Shown instead of a blank page or a raw error when something fails while loading a page. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="text-3xl font-extrabold">Something went wrong</h1>
      <p role="alert" className="mt-3 text-muted">Hemi could not load this page. Your saved emails are safe. Please try again in a moment.</p>
      <div className="mt-6 flex justify-center gap-3">
        <button type="button" className="btn btn-primary" onClick={reset}>Try again</button>
        <Link href="/" className="btn btn-ghost">Home</Link>
      </div>
    </main>
  );
}

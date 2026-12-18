import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="text-3xl font-extrabold">Page not found</h1>
      <p className="mt-3 text-muted">That page or email does not exist. It may have been deleted.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Link href="/inbox" className="btn btn-primary">Go to the inbox</Link>
        <Link href="/" className="btn btn-ghost">Home</Link>
      </div>
    </main>
  );
}

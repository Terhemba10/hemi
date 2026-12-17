export const metadata = { title: "Confirm sign-in" };

/** The emailed link lands here. Signing in needs one more click (a POST), so mail scanners that open links cannot use the link up. */
export default async function Verify({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <div className="mx-auto max-w-md text-center">
      <h1 className="text-3xl font-extrabold">Confirm sign-in</h1>
      {token ? (
        <form action="/api/auth/verify" method="post" className="mt-6">
          <input type="hidden" name="token" value={token} />
          <button className="btn btn-primary !px-6 !py-3 !text-base" type="submit">Continue to Hemi</button>
        </form>
      ) : (
        <p className="mt-4 text-muted">This link is missing its token. Request a new one from the sign-in page.</p>
      )}
    </div>
  );
}

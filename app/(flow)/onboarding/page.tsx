import { redirect } from "next/navigation";
import OnboardingForm from "@/components/OnboardingForm";
import { requireUser } from "@/lib/auth";
import { getProfile } from "@/lib/store";

export const metadata = { title: "Welcome" };
export const dynamic = "force-dynamic";

export default async function Onboarding() {
  const v = await requireUser();
  const p = await getProfile(v);
  if (p?.onboarded) redirect("/inbox");
  return (
    <>
      <h1 className="text-3xl font-extrabold">Welcome to Hemi</h1>
      <p className="mt-2 text-muted">Two quick questions so Hemi can address your replies properly. You can change them later in Settings.</p>
      <OnboardingForm defaultName={p?.name ?? ""} />
    </>
  );
}

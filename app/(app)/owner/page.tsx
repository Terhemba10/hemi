import { notFound } from "next/navigation";
import OwnerList from "@/components/OwnerList";
import { PageHeader } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { getCreators } from "@/lib/data";
import { LABEL_NAME, isOwner, listLabeled } from "@/lib/gmail";

export const metadata = { title: "Owner mode" };
export const dynamic = "force-dynamic";

export default async function OwnerPage() {
  if (!isOwner(await getViewer())) notFound();
  let items: Awaited<ReturnType<typeof listLabeled>> = [];
  let error = "";
  try {
    items = await listLabeled();
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <>
      <PageHeader title="Owner mode" subtitle={`Read-only view of Gmail messages labelled “${LABEL_NAME}”. Hemi never sends, labels, moves or deletes anything, and stores nothing from these emails.`} />
      {error ? <div role="alert" className="card p-5 text-sm text-red-700 dark:text-red-300">{error}</div> : <OwnerList items={items} creators={getCreators().map((c) => ({ id: c.id, name: c.name }))} />}
    </>
  );
}

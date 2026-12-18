"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function DeleteEmailButton({ emailId }: { emailId: string }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  async function del() {
    const r = await fetch(`/api/emails/${encodeURIComponent(emailId)}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) {
      router.push("/inbox");
      router.refresh();
    }
  }
  return ask ? (
    <span className="inline-flex items-center gap-2 text-sm">Delete this email and its draft? <button type="button" className="btn !bg-red-700 !text-white" onClick={del}>Yes, delete</button><button type="button" className="btn btn-ghost" onClick={() => setAsk(false)}>Keep</button></span>
  ) : (
    <button type="button" className="btn btn-ghost" onClick={() => setAsk(true)}>Delete email</button>
  );
}

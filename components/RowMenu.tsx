"use client";
import { useEffect, useRef, useState } from "react";
import DeleteEmailButton from "./DeleteEmailButton";

/** The "⋯" menu on an inbox row. Today it holds Delete; it stays out of the way of the row link. */
export default function RowMenu({ emailId, subject }: { emailId: string; subject: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={ref} className="absolute right-2 top-2 z-10">
      <button type="button" aria-label={`More actions for ${subject}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-8 w-8 items-center justify-center rounded-lg text-lg font-bold text-muted hover:bg-sunken hover:text-fg">
        <span aria-hidden>⋯</span>
      </button>
      {open && (
        <div role="menu" className="card absolute right-0 mt-1 w-64 p-1 shadow-lg">
          <DeleteEmailButton emailId={emailId} goHome={false} variant="menu" />
        </div>
      )}
    </div>
  );
}

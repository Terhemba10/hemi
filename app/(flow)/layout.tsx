import { SiteFooter, SiteHeader } from "@/components/SiteChrome";

export default function FlowLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">{children}</main>
      <SiteFooter />
    </div>
  );
}

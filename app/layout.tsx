import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import AppShell from "@/components/AppShell";
import ModeBanner from "@/components/ModeBanner";
import { getRows } from "@/lib/data";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Hemi — reply to brand emails in 5 minutes", template: "%s · Hemi" },
  description: "Hemi is an AI teammate that helps talent managers triage and answer brand emails sent to creators.",
  icons: { icon: "/hemi-logo.svg", shortcut: "/hemi-logo.svg", apple: "/hemi-logo.svg" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export const dynamic = "force-dynamic";

// Runs before paint. Light by default, even when the computer is set to dark; only a saved choice switches to dark.
const themeScript = `try{if(localStorage.getItem("hemi-theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const rows = getRows();
  const counts = {
    inbox: rows.length,
    deals: rows.filter((r) => r.analysis?.label === "Real deal").length,
    drafts: rows.filter((r) => r.analysis?.draft).length,
  };
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AppShell counts={counts}>
          <ModeBanner />
          {children}
        </AppShell>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Hemi — an AI teammate for your inbox", template: "%s · Hemi" },
  description: "Hemi labels the emails you receive (brand deal, needs checking, scam, spam), shows its evidence and drafts replies you copy. It never sends email.",
  icons: { icon: "/hemi-logo.svg", shortcut: "/hemi-logo.svg", apple: "/hemi-logo.svg" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Runs before paint. Light by default, even when the computer is set to dark; only a saved choice switches to dark.
const themeScript = `try{if(localStorage.getItem("hemi-theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: fixed theme-bootstrap string, no user input */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

import fs from "node:fs";
import { describe, expect, it } from "vitest";

const mock = fs.readFileSync("components/landing/InboxMock.tsx", "utf8");
const page = fs.readFileSync("app/(site)/page.tsx", "utf8");
const css = fs.readFileSync("app/(site)/landing.css", "utf8");

describe("landing hero", () => {
  it("uses no image files: the picture is HTML, CSS and inline SVG", () => {
    for (const src of [mock, page]) expect(src).not.toMatch(/<img|next\/image|\.(png|jpe?g|webp|gif)\b/i);
    expect(css).not.toContain("url(");
  });
  it("hides the mock from screen readers and describes it in text", () => {
    expect(mock).toContain('<div aria-hidden="true">');
    expect(mock).toMatch(/className="sr-only"/);
  });
  it("shows the three labels, the fee warning and that Hemi never sends", () => {
    for (const s of ['"Real deal"', '"Scam"', '"Spam"', "Asks for a fee before paying you", "Draft ready", "Hemi never sends. You decide.", "Connected to your inbox (read-only)"]) expect(mock).toContain(s);
  });
  it("turns every animation off for people who prefer reduced motion", () => {
    const reduced = css.slice(css.indexOf("prefers-reduced-motion"));
    for (const c of [".lp-row", ".lp-row::after", ".lp-badge", ".lp-warn", ".lp-detail", ".lp-envelope"]) expect(reduced).toContain(c);
    expect(reduced).toContain("animation: none !important");
  });
  it("makes Try the demo the primary button, with the Google button as the outlined one", () => {
    expect(page).toContain("<DemoButton big />");
    expect(css).toMatch(/\.google-btn \{[^}]*border: 1px solid #747775; background: #fff/);
  });
  it("keeps Google's colours to the official sign-in button, and names Gmail only as text", () => {
    for (const src of [mock, css.replace(/\.google-btn[^\n]*/g, "")]) expect(src).not.toMatch(/#(EA4335|4285F4|FBBC05|34A853)/i);
    expect(mock).not.toMatch(/gmail|google/i);
    expect(fs.readFileSync("components/landing/GoogleButton.tsx", "utf8")).toContain("Continue with Google");
  });
});

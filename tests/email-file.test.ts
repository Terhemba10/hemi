import { describe, expect, it } from "vitest";
import { parseEmailFile } from "@/lib/email-file";

describe("uploaded email files", () => {
  it("reads headers and body from an .eml", () => {
    const r = parseEmailFile("From: \"Jane Doe\" <jane@brand.example>\r\nReply-To: Sales <sales@brand.example>\r\nSubject: Sponsorship\r\n offer\r\n\r\nHi there,\r\nBudget $2,000.");
    expect(r).toMatchObject({ fromName: "Jane Doe", fromAddress: "jane@brand.example", replyTo: "sales@brand.example", subject: "Sponsorship offer" });
    expect(r.body).toBe("Hi there,\nBudget $2,000.");
  });
  it("treats plain text as just the body", () => {
    expect(parseEmailFile("Hello, can we talk?\n\nThanks")).toEqual({ body: "Hello, can we talk?\n\nThanks" });
  });
  it("caps very long files", () => {
    expect(parseEmailFile("x".repeat(50_000)).body.length).toBeLessThanOrEqual(8000);
  });
});

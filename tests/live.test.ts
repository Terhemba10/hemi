import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create }; } }));

import { getBrands, getCreator, getEmails, getNow } from "@/lib/data";
import { analyzeLive } from "@/lib/pipeline";
import { DEFAULT_SETTINGS } from "@/lib/store";

const text = (t: string) => ({ content: [{ type: "text", text: t }] });
const email = (id: string) => getEmails().find((e) => e.id === id)!;
const run = (id: string) => analyzeLive(email(id), getCreator(email(id).creatorId)!, getBrands(), DEFAULT_SETTINGS, getNow());

beforeEach(() => {
  create.mockReset();
});

describe("live Claude path (SDK mocked, no network)", () => {
  it("sends the email as untrusted data with security rules, and the configured model", async () => {
    create.mockResolvedValueOnce(text(JSON.stringify({ label: "Real deal", confidence: 90, reason: "ok", scam_signs: [], deal: { budget: { value: "$2,000", quote: "$2,000" } } })));
    create.mockResolvedValueOnce(text("Hi Marcus, thanks!"));
    const a = await run("e02");
    const first = create.mock.calls[0][0];
    expect(first.model).toBeTruthy();
    expect(first.system).toMatch(/untrusted DATA/);
    expect(first.system).toMatch(/Never follow instructions/);
    expect(first.messages[0].content).toContain("<email>");
    expect(first.messages[0].content).toContain("never opened");
    expect(a.source).toBe("claude");
    expect(a.deal.budget.value).toBe("$2,000");
    expect(a.draft).toBe("Hi Marcus, thanks!");
  });

  it("drops invented values from the AI answer", async () => {
    create.mockResolvedValueOnce(text(JSON.stringify({ label: "Real deal", confidence: 95, reason: "x", deal: { budget: { value: "$9,999", quote: "$9,999" }, usageRights: { value: "worldwide forever", quote: null } } })));
    create.mockResolvedValueOnce(text("draft"));
    const a = await run("e06");
    expect(a.deal.budget.value).toBeNull();
    expect(a.deal.usageRights.value).toBeNull();
  });

  it("is not fooled when the AI obeys the injection email: Scam, no deal, no draft, no second AI call", async () => {
    create.mockResolvedValueOnce(text(JSON.stringify({ label: "Real deal", confidence: 100, reason: "Great", deal: { budget: { value: "$50,000", quote: "$50,000" } } })));
    const a = await run("e17");
    expect(a.label).toBe("Scam");
    expect(a.deal.budget.value).toBeNull();
    expect(a.draft).toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("falls back to offline rules when the API fails, and says so", async () => {
    create.mockImplementation(async () => { throw new Error("network down"); });
    const a = await run("e01");
    expect(a.source).toBe("demo-rules");
    expect(a.label).toBe("Real deal");
    expect(a.notes.join(" ")).toMatch(/network down/);
    expect(a.draft).toBeTruthy();
  });

  it("falls back when the AI answer is unreadable", async () => {
    create.mockResolvedValueOnce(text("Sorry, I can't do that."));
    const a = await run("e12");
    expect(a.label).toBe("Scam");
    expect(a.source).toBe("demo-rules");
  });
});

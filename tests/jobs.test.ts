import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const origCwd = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hemi-jobs-"));
const saved = { ...process.env };

beforeAll(() => {
  fs.cpSync(path.join(origCwd, "data"), path.join(tmp, "data"), { recursive: true });
  fs.rmSync(path.join(tmp, "data", "runtime"), { recursive: true, force: true });
  process.chdir(tmp); // data + runtime folders are resolved from the working directory
  for (const k of ["GROQ_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
  Object.assign(process.env, { GEMINI_API_KEY: "AIzaFAKE-gemini-key-0123456789", AI_RETRY_BASE_MS: "0", GEMINI_MIN_INTERVAL_MS: "0" });
});
afterAll(() => {
  process.chdir(origCwd);
  process.env = { ...saved };
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("analyse each email only once (cache)", () => {
  it("calls the AI once per email and skips cached emails on the next run", async () => {
    vi.resetModules();
    const { setFetchForTests } = await import("@/lib/providers");
    const { startJob, jobStatus } = await import("@/lib/jobs");
    const { getEmails } = await import("@/lib/data");
    const { getLiveAnalyses } = await import("@/lib/store");

    const calls: string[] = [];
    setFetchForTests((async (_u: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string);
      calls.push(body.response_format ? "classify" : "draft");
      const out = body.response_format ? JSON.stringify({ label: "Unclear", confidence: 60, reason: "test" }) : "Hi there";
      return new Response(JSON.stringify({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: out }] }] }), { status: 200 });
    }) as unknown as typeof fetch);

    const three = getEmails().slice(0, 3);
    startJob(three);
    for (let i = 0; i < 100 && jobStatus().running; i++) await new Promise((r) => setTimeout(r, 50));
    expect(jobStatus()).toMatchObject({ running: false, total: 3, done: 3, failed: 0 });
    expect(Object.keys(getLiveAnalyses())).toHaveLength(3);
    expect(calls.filter((c) => c === "classify")).toHaveLength(3);

    const before = calls.length;
    const again = startJob(three); // all cached
    expect(again.total).toBe(0);
    expect(calls.length).toBe(before);
    expect(Object.values(getLiveAnalyses())[0]).toMatchObject({ source: "live", provider: "gemini", model: "gemini-3.8-flash" });
    setFetchForTests(null);
  });

  it("does not cache an offline fallback result, so it can be retried later", async () => {
    vi.resetModules();
    const { setFetchForTests } = await import("@/lib/providers");
    const { startJob, jobStatus } = await import("@/lib/jobs");
    const { getEmails } = await import("@/lib/data");
    const { getLiveAnalyses } = await import("@/lib/store");
    setFetchForTests((async () => new Response("{}", { status: 400 })) as unknown as typeof fetch);
    const target = getEmails()[10];
    startJob([target]);
    for (let i = 0; i < 100 && jobStatus().running; i++) await new Promise((r) => setTimeout(r, 50));
    expect(jobStatus().failed).toBe(1);
    expect(getLiveAnalyses()[target.id]).toBeUndefined();
    setFetchForTests(null);
  });
});

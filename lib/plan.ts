/** Which Gemini plan this deployment runs on. "free" (default) needs the user's consent and strips personal data. */
export type GeminiPlan = "free" | "paid";
export const geminiPlan = (): GeminiPlan => ((process.env.GEMINI_PLAN ?? "").trim().toLowerCase() === "paid" ? "paid" : "free");
export const isFreePlan = () => geminiPlan() === "free";

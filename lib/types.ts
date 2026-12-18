export type Label = "Real deal" | "Needs checking" | "Spam" | "Scam" | "Unclear";
export const LABELS: Label[] = ["Real deal", "Needs checking", "Spam", "Scam", "Unclear"];
/** Labels that get a reply draft and deal details. */
export const DEAL_LABELS: Label[] = ["Real deal", "Needs checking", "Unclear"];

export interface Creator {
  id: string;
  name: string;
  handle: string;
  niche: string;
  platforms: string[];
  followers: number;
  minRate: number;
  email: string;
  bio: string;
  color: string;
}

export interface Brand {
  name: string;
  domain: string;
  kind: "brand" | "agency";
  category: string;
}

export interface Email {
  id: string;
  creatorId: string;
  from: { name: string; address: string };
  replyTo: string | null;
  subject: string;
  receivedAt: string; // ISO
  attachments: string[]; // file NAMES only. Hemi never opens them.
  body: string;
  /** True for emails the user pasted in (not part of the sample data). */
  pasted?: boolean;
  /** True for a made-up sample email the user chose to load into their inbox (id starts with "s-"). */
  sample?: boolean;
  /** Where the email came from. Older emails have none (shown as "My email"). */
  source?: "paste" | "upload" | "gmail" | "sample";
  /** Only for source "gmail": the Gmail system labels and the folder-like group used by the inbox filters. */
  gmail?: { labels: string[]; category: "primary" | "promotions" | "updates" | "social" | "forums" | "spam" | "other" };
}

export const DEAL_FIELDS = ["brand", "contact", "budget", "deliverables", "deadline", "usageRights"] as const;
export type DealFieldKey = (typeof DEAL_FIELDS)[number];

export const DEAL_FIELD_LABELS: Record<DealFieldKey, string> = {
  brand: "Brand",
  contact: "Contact",
  budget: "Budget",
  deliverables: "Deliverables",
  deadline: "Deadline",
  usageRights: "Usage rights",
};

/** One extracted value. `value` is null when the email does not say. `quote` is the exact email text it came from. */
export interface DealField {
  value: string | null;
  quote: string | null;
}
export type Deal = Record<DealFieldKey, DealField>;

export type Severity = "high" | "medium" | "low";
export interface ScamSign {
  code: string;
  severity: Severity;
  title: string;
  /** The exact text, address or file name that triggered the sign. */
  evidence: string;
}

/** live = a real AI provider answered. demo-* = offline, no AI involved. */
export type AnalysisSource = "live" | "demo-saved" | "demo-rules";

export interface Analysis {
  emailId: string;
  label: Label;
  confidence: number; // 0-100
  reason: string;
  signs: ScamSign[];
  deal: Deal;
  /** Suggested reply. Always null for Scam and Spam. */
  draft: string | null;
  source: AnalysisSource;
  /** Which provider and model produced a live result, e.g. gemini / gemini-3.8-flash. */
  provider?: string;
  model?: string;
  analyzedAt: string;
  /** Text aimed at an AI that was found in the email. Shown as a warning; values inside it are never used. */
  injections?: { text: string; by: "hemi" | "ai" }[];
  /** True when Hemi could not judge this email reliably (demo mode on a new email). */
  unjudged?: boolean;
  notes: string[]; // e.g. "Ignored instructions found inside the email"
}

export interface DraftState {
  emailId: string;
  text: string;
  status: "draft" | "approved";
  updatedAt: string;
}

export interface Settings {
  managerName: string;
  agencyName: string;
  signature: string;
}

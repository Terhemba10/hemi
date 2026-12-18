/**
 * Turns an uploaded file into plain text, on the server, in memory. The original file is never stored.
 * Files are untrusted: nothing is executed, no macro is run, no link is followed, no external request is made.
 * The file's real type is decided from its bytes; the extension only has to agree with it.
 */
import { unzipSync } from "fflate";
import { parseEmailFile } from "./email-file";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_FILES = 10;
export const MAX_TEXT_CHARS = 8000; // same cap as a pasted email, so cost per analysis is bounded
const MAX_PDF_PAGES = 30;
const MAX_UNZIPPED = 25 * 1024 * 1024; // zip-bomb guard for .docx

export type FileKind = "txt" | "eml" | "pdf" | "docx";
export class UploadError extends Error {
  constructor(public code: "type" | "size" | "empty" | "scanned" | "unreadable" | "macro", message: string) {
    super(message);
  }
}

export const ACCEPTED = "Accepted file types: .txt, .eml, .pdf and .docx (up to 5 MB each, 10 files at a time).";

const startsWith = (b: Uint8Array, s: string) => s.split("").every((c, i) => b[i] === c.charCodeAt(0));

/** Decides the real type from the bytes, then checks the extension agrees. Throws a friendly UploadError otherwise. */
export function detectKind(bytes: Uint8Array, filename: string): FileKind {
  const ext = /\.([A-Za-z0-9]+)$/.exec(filename)?.[1]?.toLowerCase() ?? "";
  if (!["txt", "eml", "pdf", "docx"].includes(ext)) throw new UploadError("type", `"${filename}" is not a supported file type. ${ACCEPTED}`);
  const head = bytes.subarray(0, 1024);
  const isPdf = pdfAt(head) >= 0;
  const isZip = startsWith(bytes, "PK\u0003\u0004");
  if (ext === "pdf") {
    if (!isPdf) throw new UploadError("type", `"${filename}" is named .pdf but is not a real PDF file.`);
    return "pdf";
  }
  if (ext === "docx") {
    if (!isZip) throw new UploadError("type", `"${filename}" is named .docx but is not a real Word document.`);
    return "docx";
  }
  // .txt / .eml must be text, not a renamed PDF, zip, executable or other binary.
  if (isPdf || isZip || startsWith(bytes, "MZ") || startsWith(bytes, "\u007fELF") || startsWith(bytes, "\u0089PNG") || startsWith(bytes, "\u00ff\u00d8\u00ff") || startsWith(bytes, "GIF8"))
    throw new UploadError("type", `"${filename}" has the wrong content for a .${ext} file (it looks like a different kind of file).`);
  const sample = bytes.subarray(0, 8192);
  if (sample.includes(0)) throw new UploadError("type", `"${filename}" is not a plain-text file.`);
  return ext as FileKind;
}
const pdfAt = (b: Uint8Array) => {
  for (let i = 0; i < Math.min(b.length - 4, 1024); i++) if (b[i] === 0x25 && b[i + 1] === 0x50 && b[i + 2] === 0x44 && b[i + 3] === 0x46 && b[i + 4] === 0x2d) return i;
  return -1;
};

function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const unescapeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return entities[e.toLowerCase()] ?? m;
  });

function docxText(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" || f.name === "[Content_Types].xml" || f.name.endsWith("vbaProject.bin") ? f.originalSize <= MAX_UNZIPPED : false });
  } catch {
    throw new UploadError("unreadable", "This Word file could not be opened. It may be damaged or password-protected. Paste the text instead.");
  }
  if (Object.keys(files).some((n) => n.endsWith("vbaProject.bin")) || /macroEnabled/i.test(decodeText(files["[Content_Types].xml"] ?? new Uint8Array())))
    throw new UploadError("macro", "Macro-enabled Word files are not accepted. Save a copy as a normal .docx, or paste the text instead.");
  const doc = files["word/document.xml"];
  if (!doc) throw new UploadError("unreadable", "This does not look like a Word document (no text found in it). Paste the text instead.");
  const xml = decodeText(doc);
  return unescapeXml(
    xml
      .replace(/<w:tab\s*\/>/g, "\t")
      .replace(/<w:(br|cr)\b[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  );
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  const { getDocumentProxy, extractText } = await import("unpdf");
  try {
    // Copy: pdf.js takes ownership of the buffer. Eval, fonts and external fetching are off; only the text layer is read.
    const pdf = await getDocumentProxy(new Uint8Array(bytes), { isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 } as never);
    const pages = Math.min(pdf.numPages, MAX_PDF_PAGES);
    const { text } = await extractText(pdf, { mergePages: true, pages: Array.from({ length: pages }, (_, i) => i + 1) } as never);
    return String(text);
  } catch (e) {
    if (/password/i.test(String((e as Error)?.message ?? e))) throw new UploadError("unreadable", "This PDF is password-protected. Remove the password or paste the text instead.");
    throw new UploadError("unreadable", "This PDF could not be read. It may be damaged. Paste the text instead.");
  }
}

// ---- .eml: a small, safe MIME reader (headers + first text part). Never opens attachments. ----
function decodeQP(s: string) {
  return s.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(Number.parseInt(h, 16)));
}
function decodePart(body: string, enc: string) {
  const e = enc.toLowerCase();
  if (e === "base64") {
    try {
      return decodeText(Uint8Array.from(atob(body.replace(/\s+/g, "")), (c) => c.charCodeAt(0)));
    } catch {
      return "";
    }
  }
  if (e === "quoted-printable") return decodeText(Uint8Array.from(decodeQP(body), (c) => c.charCodeAt(0) & 255));
  return body;
}
const stripHtml = (h: string) => unescapeXml(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n").replace(/<[^>]+>/g, ""));
function header(block: string, name: string) {
  return new RegExp(`^${name}:\\s*([^\\n]*(?:\\n[ \\t][^\\n]*)*)`, "im").exec(block)?.[1]?.replace(/\n[ \t]+/g, " ").trim() ?? "";
}
function emlBody(raw: string): string {
  const text = raw.replace(/\r\n/g, "\n");
  const split = text.indexOf("\n\n");
  if (split < 0) return text;
  const head = text.slice(0, split);
  const body = text.slice(split + 2);
  const ct = header(head, "content-type");
  const boundary = /boundary="?([^";\s]+)"?/i.exec(ct)?.[1];
  if (/multipart\//i.test(ct) && boundary) {
    const parts = body.split(`--${boundary}`).slice(1).filter((p) => !p.startsWith("--"));
    let html = "";
    for (const part of parts) {
      const t = part.replace(/^\n/, "");
      const i = t.indexOf("\n\n");
      if (i < 0) continue;
      const ph = t.slice(0, i);
      const pct = header(ph, "content-type") || "text/plain";
      if (/attachment/i.test(header(ph, "content-disposition"))) continue; // attachments are never opened
      const decoded = decodePart(t.slice(i + 2), header(ph, "content-transfer-encoding"));
      if (/text\/plain/i.test(pct)) return decoded;
      if (/text\/html/i.test(pct) && !html) html = stripHtml(decoded);
      if (/multipart\//i.test(pct)) {
        const inner = emlBody(t);
        if (inner.trim()) return inner;
      }
    }
    return html;
  }
  const decoded = decodePart(body, header(head, "content-transfer-encoding"));
  return /text\/html/i.test(ct) ? stripHtml(decoded) : decoded;
}

export interface Extracted {
  kind: FileKind;
  text: string;
  truncated: boolean;
  from?: { name?: string; address?: string };
  replyTo?: string;
  subject?: string;
}

/** Checks size and type, extracts the text, and returns it. Throws UploadError with a user-safe message. */
export async function extractFile(bytes: Uint8Array, filename: string): Promise<Extracted> {
  if (bytes.length === 0) throw new UploadError("empty", `"${filename}" is empty.`);
  if (bytes.length > MAX_FILE_BYTES) throw new UploadError("size", `"${filename}" is too big (5 MB maximum per file).`);
  const kind = detectKind(bytes, filename);
  let text = "";
  let meta: Partial<Extracted> = {};
  if (kind === "pdf") text = await pdfText(bytes);
  else if (kind === "docx") text = docxText(bytes);
  else {
    const raw = decodeText(bytes);
    if (kind === "eml") {
      const h = parseEmailFile(raw);
      meta = { from: { name: h.fromName, address: h.fromAddress }, replyTo: h.replyTo, subject: h.subject };
      text = emlBody(raw.replace(/\r\n/g, "\n"));
      if (!text.trim()) text = h.body;
    } else text = raw;
  }
  text = text.replaceAll("\0", "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length < 20 && kind === "pdf") throw new UploadError("scanned", `"${filename}" looks like a scanned image with no text layer. Paste the text instead.`);
  if (text.length < 3) throw new UploadError("empty", `No readable text was found in "${filename}".`);
  const truncated = text.length > MAX_TEXT_CHARS;
  return { kind, text: text.slice(0, MAX_TEXT_CHARS), truncated, ...meta };
}

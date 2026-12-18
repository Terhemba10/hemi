/** Decodes RFC 2047 words such as "=?UTF-8?B?...?=", which mail apps use for non-English names and subjects. */
export function decodeWords(value: string): string {
  return value.replace(/(\?=)\s+(=\?)/g, "$1$2").replace(/=\?([^?\s]+)\?([bq])\?([^?]*)\?=/gi, (word, charset: string, enc: string, data: string) => {
    try {
      const bin = enc.toLowerCase() === "b" ? atob(data) : data.replace(/_/g, " ").replace(/=([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(Number.parseInt(h, 16)));
      return new TextDecoder(charset.split("*")[0]).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    } catch {
      return word;
    }
  });
}

/** Reads a plain-text email (.txt or .eml) into the add-email form. Text only: nothing is executed, opened or sent. */
export function parseEmailFile(raw: string): { fromName?: string; fromAddress?: string; replyTo?: string; subject?: string; body: string } {
  const text = raw.replace(/\r\n/g, "\n").slice(0, 20_000);
  const split = text.indexOf("\n\n");
  const head = split > 0 ? text.slice(0, split) : "";
  const looksLikeHeaders = /^(from|subject|to|date|reply-to):/im.test(head);
  if (!looksLikeHeaders) return { body: text.trim().slice(0, 8000) };
  const unfolded = head.replace(/\n[ \t]+/g, " ");
  const h = (name: string) => new RegExp(`^${name}:\\s*(.*)$`, "im").exec(unfolded)?.[1]?.trim();
  const from = decodeWords(h("from") ?? "");
  const m = /^(.*?)<([^>]+)>\s*$/.exec(from);
  const out: ReturnType<typeof parseEmailFile> = { body: text.slice(split + 2).trim().slice(0, 8000) };
  if (m) { out.fromName = m[1].replace(/^["'\s]+|["'\s]+$/g, ""); out.fromAddress = m[2].trim(); }
  else if (/@/.test(from)) out.fromAddress = from;
  const rt = h("reply-to");
  if (rt) out.replyTo = (/<([^>]+)>/.exec(rt)?.[1] ?? rt).trim();
  const subj = h("subject");
  if (subj) out.subject = decodeWords(subj);
  return out;
}

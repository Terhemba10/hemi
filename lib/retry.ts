export class HttpError extends Error {
  constructor(message: string, public status: number, public retryAfterMs?: number) {
    super(message);
    this.name = "HttpError";
  }
}

export const isRetryable = (e: unknown) =>
  e instanceof HttpError ? e.status === 429 || e.status === 408 || e.status >= 500 : e instanceof TypeError; // TypeError = network failure from fetch

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface RetryOptions {
  retries: number;
  baseMs: number;
  maxMs?: number;
  /** Do not wait past this time (ms since epoch): throw the error instead. */
  giveUpAt?: number;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, err: unknown, waitMs: number) => void;
}

/** Retries on 429 / 5xx / network errors. Honours the server's retry hint when it gives one. */
export async function withRetry<T>(fn: () => Promise<T>, o: RetryOptions): Promise<T> {
  const sleep = o.sleep ?? realSleep;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= o.retries || !isRetryable(err)) throw err;
      const hint = err instanceof HttpError ? err.retryAfterMs : undefined;
      const wait = Math.min(hint ?? o.baseMs * 2 ** attempt, o.maxMs ?? 60_000) + (o.baseMs ? Math.floor(Math.random() * 250) : 0);
      if (o.giveUpAt && Date.now() + wait >= o.giveUpAt) throw err;
      o.onRetry?.(attempt + 1, err, wait);
      await sleep(wait);
    }
  }
}

/** Reads "Retry-After: 2" or text like "retry in 12.5s" / "retryDelay":"12s". */
export function parseRetryAfterMs(headers: { get(n: string): string | null } | undefined, body: string): number | undefined {
  const h = headers?.get("retry-after");
  if (h && /^\d+(\.\d+)?$/.test(h.trim())) return Math.ceil(parseFloat(h) * 1000);
  const m = body.match(/retry(?:Delay)?"?\s*(?:in|:)?\s*"?(\d+(?:\.\d+)?)\s*(ms|s)\b/i);
  if (m) return Math.ceil(parseFloat(m[1]) * (m[2].toLowerCase() === "ms" ? 1 : 1000));
  return undefined;
}

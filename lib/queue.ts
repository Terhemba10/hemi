/**
 * One queue per provider. At most N requests run at once and starts are spaced out by a minimum
 * gap, so free-tier rate limits are respected. Retries happen inside the slot (see providers.ts).
 */
interface State {
  active: number;
  waiters: (() => void)[];
  startChain: Promise<void>;
  last: number;
}
const states = new Map<string, State>();

const DEFAULT_GAP: Record<string, number> = { gemini: 1500, groq: 7000, claude: 300 };
const DEFAULT_CONCURRENCY: Record<string, number> = { gemini: 2, groq: 1, claude: 2 };

const envNum = (k: string, d: number) => {
  const v = process.env[k];
  return v !== undefined && v.trim() !== "" && !Number.isNaN(+v) ? +v : d;
};
export const gapMs = (id: string) => envNum(`${id.toUpperCase()}_MIN_INTERVAL_MS`, DEFAULT_GAP[id] ?? 1000);
export const maxConcurrent = (id: string) => Math.max(1, envNum(`${id.toUpperCase()}_CONCURRENCY`, DEFAULT_CONCURRENCY[id] ?? 1));

export async function schedule<T>(id: string, fn: () => Promise<T>): Promise<T> {
  let s = states.get(id);
  if (!s) states.set(id, (s = { active: 0, waiters: [], startChain: Promise.resolve(), last: 0 }));
  const st = s;
  while (st.active >= maxConcurrent(id)) await new Promise<void>((r) => st.waiters.push(r));
  st.active++;
  try {
    const turn = st.startChain.then(async () => {
      const wait = st.last + gapMs(id) - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      st.last = Date.now();
    });
    st.startChain = turn;
    await turn;
    return await fn();
  } finally {
    st.active--;
    st.waiters.shift()?.();
  }
}

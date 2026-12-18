/** fetch for buttons and forms: never throws, and always gives a sentence a person can read on failure. */
export interface ApiResult { ok: boolean; status: number; data: any; error: string }

export async function api(url: string, init?: RequestInit): Promise<ApiResult> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    return { ok: false, status: 0, data: {}, error: "Could not reach Hemi. Check your connection and try again." };
  }
  const data = await res.json().catch(() => null);
  if (res.ok && data) return { ok: true, status: res.status, data, error: "" };
  const error = typeof data?.error === "string" ? data.error : res.status === 401 ? "Please sign in again, then try once more." : "Something went wrong on our side. Please try again in a moment.";
  return { ok: false, status: res.status, data: data ?? {}, error };
}

export const jsonBody = (body: unknown, method = "POST"): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

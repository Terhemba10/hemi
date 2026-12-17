/** The visitor's own Gemini key: kept in sessionStorage only (gone when the tab closes), sent as a header per request. */
const K = "hemi-own-gemini-key";
export const getOwnKey = (): string => (typeof window === "undefined" ? "" : window.sessionStorage.getItem(K) ?? "");
export const setOwnKey = (k: string) => (k ? window.sessionStorage.setItem(K, k) : window.sessionStorage.removeItem(K));
export const aiHeaders = (): Record<string, string> => {
  const k = getOwnKey();
  return { "Content-Type": "application/json", ...(k ? { "x-hemi-gemini-key": k } : {}) };
};

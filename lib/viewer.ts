/** Who is looking: a signed-in user, or an anonymous sandbox visitor (made-up data only). */
export interface Viewer {
  kind: "user" | "sandbox";
  id: string;
  /** Key for per-viewer rows: "user:<uuid>" or "visitor:<random>". */
  owner: string;
  email?: string;
}
export const sandboxViewer = (id: string): Viewer => ({ kind: "sandbox", id, owner: `visitor:${id}` });
export const userViewer = (id: string, email: string): Viewer => ({ kind: "user", id, owner: `user:${id}`, email });

/** Who is looking: a signed-in user, or a demo visitor (sample emails only, nothing stored). */
export type EmailKind = "brand" | "clients" | "general";
export interface UserViewer { kind: "user"; id: string; email: string }
export interface DemoViewer { kind: "demo"; id: "demo" }
export type Viewer = UserViewer | DemoViewer;
export const demoViewer = (): DemoViewer => ({ kind: "demo", id: "demo" });
export const userViewer = (id: string, email: string): UserViewer => ({ kind: "user", id, email });
export const isUser = (v: Viewer | null | undefined): v is UserViewer => !!v && v.kind === "user";

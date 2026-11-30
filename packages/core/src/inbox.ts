import { DB, all } from "./db.js";

export type InboxKind = "approval" | "gate" | "plan" | "review";
export interface InboxItem {
  /** Identifiant stable de la source (approbation, porte, orchestration ou worktree). */
  id: string; kind: InboxKind; title: string; detail: string; at: string;
  /** Contexte lisible : projet, mode. */
  context?: string;
  /** Action possible directement depuis la boîte (oui/non) ou simple ouverture de la page concernée. */
  decide: boolean; href: string;
}
export const INBOX_KIND_LABEL: Record<InboxKind, string> = { approval: "Approbation d'agent", gate: "Étape à autoriser", plan: "Plan à valider", review: "Changements à relire" };
const clip = (s: unknown, n: number) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

/** Tout ce qui attend une décision humaine, du plus ancien au plus récent (ce qui attend depuis le plus longtemps passe en premier). */
export function inboxItems(db: DB, limit = 100): InboxItem[] {
  const out: InboxItem[] = [];
  for (const a of all<any>(db, `SELECT a.id, a.kind, a.summary, a.created_at, e.mode, e.conversation_id, p.name project FROM approvals a JOIN agent_executions e ON e.id=a.execution_id LEFT JOIN projects p ON p.id=e.project_id WHERE a.status='pending' AND e.status IN ('waiting_approval','running','preparing')`))
    out.push({ id: a.id, kind: "approval", title: clip(a.summary || "Un agent demande l'autorisation d'agir", 140), detail: a.kind ? `Type : ${a.kind}` : "", at: a.created_at, context: [a.project, a.mode].filter(Boolean).join(" · "), decide: true, href: a.mode === "chat" || a.mode === "work" || a.mode === "code" ? (a.conversation_id ? `/${a.mode}?open=${a.conversation_id}` : "/sessions") : "/sessions" });
  for (const g of all<any>(db, `SELECT g.id, g.summary, g.created_at, t.title task_title, o.goal, p.name project, o.id orch FROM orch_gates g JOIN tasks t ON t.id=g.task_id JOIN orchestrations o ON o.id=g.orchestration_id LEFT JOIN projects p ON p.id=o.project_id WHERE g.status='pending' AND o.status NOT IN ('cancelled','completed','failed')`))
    out.push({ id: g.id, kind: "gate", title: clip(g.summary || g.task_title, 140), detail: `Objectif de l'orchestration : ${clip(g.goal, 120)}`, at: g.created_at, context: g.project ?? undefined, decide: true, href: "/orchestrator" });
  for (const o of all<any>(db, `SELECT o.id, o.goal, o.created_at, p.name project FROM orchestrations o LEFT JOIN projects p ON p.id=o.project_id WHERE o.status='awaiting_approval'`))
    out.push({ id: o.id, kind: "plan", title: `Plan prêt : ${clip(o.goal, 110)}`, detail: "Relisez le plan, modifiez-le si besoin, puis approuvez.", at: o.created_at, context: o.project ?? undefined, decide: false, href: "/orchestrator" });
  for (const w of all<any>(db, `SELECT w.id, w.branch, w.created_at, p.name project FROM git_worktrees w LEFT JOIN projects p ON p.id=w.project_id LEFT JOIN agent_executions e ON e.id=w.execution_id WHERE w.status='active' AND (e.id IS NULL OR e.status IN ('completed','failed','cancelled'))`))
    out.push({ id: w.id, kind: "review", title: `Changements prêts à relire : ${clip(w.branch, 80)}`, detail: "Un agent a travaillé sur une copie isolée. Rien n'est fusionné sans votre accord.", at: w.created_at, context: w.project ?? undefined, decide: false, href: "/git" });
  return out.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)).slice(0, limit);
}
export const inboxCount = (db: DB) => inboxItems(db, 1000).length;

import { DB, all, one } from "./db.js";

export type MissionStatus = "needs_you" | "running" | "failed" | "done" | "idle";
export interface Mission {
  /** Préfixé par le type pour rester unique entre conversations et orchestrations. */
  key: string; id: string; kind: "conversation" | "orchestration";
  mode: "chat" | "work" | "code" | "multi_agent"; title: string; status: MissionStatus; statusLabel: string;
  project?: string; projectId?: string; provider?: string; progress?: { done: number; total: number };
  tokens: number; updatedAt: string; href: string; canEscalate: boolean;
}
const LIVE = "('queued','preparing','running','waiting_approval')";
const ORCH_STATUS: Record<string, [MissionStatus, string]> = {
  draft: ["idle", "Brouillon"], planning: ["running", "Planification"], awaiting_approval: ["needs_you", "Plan à valider"], running: ["running", "En cours"], paused: ["needs_you", "En pause"],
  completed: ["done", "Terminé"], failed: ["failed", "Échec"], cancelled: ["idle", "Annulé"],
};
const clip = (s: unknown, n: number) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

/** Vue unifiée : les conversations (Chat, Work, Code) et les orchestrations multi-agents, avec un état commun. Aucune table n'est fusionnée. */
export function listMissions(db: DB, o: { limit?: number; status?: MissionStatus } = {}): Mission[] {
  const out: Mission[] = [];
  for (const c of all<any>(db, `SELECT c.*, p.name project_name,
      (SELECT COUNT(*) FROM approvals a JOIN agent_executions e ON e.id=a.execution_id WHERE e.conversation_id=c.id AND a.status='pending') pending,
      (SELECT COUNT(*) FROM agent_executions e WHERE e.conversation_id=c.id AND e.status IN ${LIVE}) live,
      (SELECT status FROM agent_executions e WHERE e.conversation_id=c.id ORDER BY e.created_at DESC LIMIT 1) last_status,
      (SELECT COALESCE(SUM(u.total),0) FROM usage_events u JOIN agent_executions e ON e.id=u.execution_id WHERE e.conversation_id=c.id) tokens
    FROM conversations c LEFT JOIN projects p ON p.id=c.project_id WHERE c.archived=0 AND COALESCE(c.submode,'')<>'multi_agent'`)) {
    const status: MissionStatus = c.pending ? "needs_you" : c.live ? "running" : c.last_status === "failed" ? "failed" : c.last_status === "completed" ? "done" : "idle";
    const label = { needs_you: "Attend votre accord", running: "En cours", failed: "Dernier essai en échec", done: "Terminé", idle: "Pas encore lancé" }[status];
    const mode = c.mode === "work" || c.mode === "code" ? c.mode : "chat";
    out.push({ key: "c:" + c.id, id: c.id, kind: "conversation", mode, title: clip(c.title, 120), status, statusLabel: label, project: c.project_name ?? undefined, projectId: c.project_id ?? undefined, provider: c.provider, tokens: c.tokens ?? 0, updatedAt: c.updated_at,
      href: mode === "work" && c.work_id ? `/work?open=${c.work_id}` : `/${mode}?open=${c.id}`, canEscalate: mode === "code" && !!c.project_id });
  }
  for (const g of all<any>(db, `SELECT o.*, p.name project_name,
      (SELECT COUNT(*) FROM tasks WHERE orchestration_id=o.id) total, (SELECT COUNT(*) FROM tasks WHERE orchestration_id=o.id AND status='done') done,
      (SELECT COUNT(*) FROM orch_gates WHERE orchestration_id=o.id AND status='pending') gates,
      (SELECT COALESCE(SUM(u.total),0) FROM usage_events u JOIN tasks t ON t.id=u.task_id WHERE t.orchestration_id=o.id) tokens
    FROM orchestrations o LEFT JOIN projects p ON p.id=o.project_id`)) {
    const [base, baseLabel] = ORCH_STATUS[g.status] ?? ["idle", String(g.status)];
    const gated = g.gates > 0 && !["completed", "failed", "cancelled"].includes(g.status);
    out.push({ key: "o:" + g.id, id: g.id, kind: "orchestration", mode: "multi_agent", title: clip(g.goal, 120), status: gated ? "needs_you" : base, statusLabel: gated ? "Étape à autoriser" : baseLabel, project: g.project_name ?? undefined, projectId: g.project_id, provider: g.planner_provider ?? undefined,
      progress: { done: g.done, total: g.total }, tokens: g.tokens ?? 0, updatedAt: g.finished_at ?? g.started_at ?? g.created_at, href: `/orchestrator?open=${g.id}`, canEscalate: false });
  }
  const rank: Record<MissionStatus, number> = { needs_you: 0, running: 1, failed: 2, idle: 3, done: 3 };
  const rows = (o.status ? out.filter((m) => m.status === o.status) : out).sort((a, b) => rank[a.status] - rank[b.status] || b.updatedAt.localeCompare(a.updatedAt));
  return rows.slice(0, o.limit ?? 200);
}

export const ESCALATION_MAX_CHARS = 3000;
/** Objectif d'une orchestration construit depuis une conversation Code : le fil est résumé, jamais rejoué tel quel. */
export function escalationGoal(db: DB, conversationId: string): { projectId: string; provider: string; goal: string } {
  const c = one<any>(db, "SELECT * FROM conversations WHERE id=?", conversationId);
  if (!c) throw new Error("Conversation introuvable.");
  if (c.mode !== "code" || !c.project_id) throw new Error("Seule une conversation Code liée à un projet peut devenir un plan multi-agents.");
  const msgs = all<any>(db, "SELECT role, content FROM conversation_messages WHERE conversation_id=? AND role IN ('user','assistant') ORDER BY created_at, rowid", conversationId);
  const users = msgs.filter((m) => m.role === "user"); if (!users.length) throw new Error("La conversation est vide : écrivez d'abord ce que vous voulez obtenir.");
  const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");
  const first = clip(users[0].content, 1200); const latest = users.length > 1 ? clip(users[users.length - 1].content, 1200) : "";
  const parts = [`Objectif (demande initiale) : ${first}`];
  if (latest) parts.push(`Dernière précision de l'utilisateur : ${latest}`);
  if (lastAssistant) parts.push(`Où en est la conversation (dernière réponse de l'assistant) : ${clip(lastAssistant.content, 900)}`);
  parts.push("Découpe ce travail en étapes confiées à plusieurs agents, en tenant compte de ce qui a déjà été fait dans la conversation.");
  return { projectId: c.project_id, provider: c.provider, goal: parts.join("\n\n").slice(0, ESCALATION_MAX_CHARS) };
}

import { DB, all, one } from "./db.js";

export type SummaryOutcome = "done" | "partial" | "failed" | "running" | "empty";
export interface SummaryAction { id: "open" | "resume" | "retry" | "stop"; label: string; hint?: string; href?: string; orchestrationId?: string; taskId?: string; danger?: boolean }
export interface MissionSummary {
  kind: "conversation" | "orchestration"; id: string; title: string; outcome: SummaryOutcome; headline: string;
  done: string[]; remaining: string[]; files: string[];
  stats: { executions: number; tokens: number; usd: number | null; durationMs: number | null };
  actions: SummaryAction[];
  /** Ce que le résumé ne sait pas faire : dit clairement plutôt que promis. */
  notes: string[];
}
const FILES_MAX = 30; const LIST_MAX = 12;
const clip = (s: unknown, n: number) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
const LIVE = ["queued", "preparing", "running", "waiting_approval"];

function changedFiles(db: DB, execIds: string[]): string[] {
  if (!execIds.length) return []; const set = new Set<string>();
  for (const r of all<any>(db, `SELECT content FROM exec_logs WHERE kind='file_change' AND execution_id IN (${execIds.map(() => "?").join(",")}) ORDER BY id`, ...execIds)) { try { for (const p of JSON.parse(r.content)) if (typeof p === "string") set.add(p); } catch { /* journal illisible : ignoré */ } }
  return [...set].slice(0, FILES_MAX);
}
function stats(db: DB, execs: any[]): MissionSummary["stats"] {
  const ids = execs.map((e) => e.id); let tokens = 0; let usd: number | null = null;
  if (ids.length) { const q = ids.map(() => "?").join(","); const r = one<any>(db, `SELECT COALESCE(SUM(u.total),0) t, SUM(c.calculated_usd) u, SUM(c.calculated_usd IS NOT NULL) n FROM usage_events u LEFT JOIN cost_estimates c ON c.usage_event_id=u.id WHERE u.execution_id IN (${q})`, ...ids); tokens = r?.t ?? 0; usd = r?.n ? Math.round(r.u * 10000) / 10000 : null; }
  const ds = execs.map((e) => e.duration_ms).filter((d) => typeof d === "number"); return { executions: execs.length, tokens, usd, durationMs: ds.length ? ds.reduce((a, b) => a + b, 0) : null };
}

/** Résumé de fin de mission : ce qui est fait, ce qui reste, les fichiers touchés, le coût mesuré, et les prochaines actions possibles. */
export function missionSummary(db: DB, kind: "conversation" | "orchestration", id: string): MissionSummary {
  return kind === "conversation" ? conversationSummary(db, id) : orchestrationSummary(db, id);
}

function conversationSummary(db: DB, id: string): MissionSummary {
  const c = one<any>(db, "SELECT * FROM conversations WHERE id=?", id); if (!c) throw new Error("Conversation introuvable.");
  const execs = all<any>(db, "SELECT * FROM agent_executions WHERE conversation_id=? ORDER BY created_at", id); const last = execs[execs.length - 1];
  const reply = one<any>(db, "SELECT content, status FROM conversation_messages WHERE conversation_id=? AND role='assistant' ORDER BY created_at DESC, rowid DESC LIMIT 1", id);
  const pending = one<any>(db, "SELECT COUNT(*) n FROM approvals a JOIN agent_executions e ON e.id=a.execution_id WHERE e.conversation_id=? AND a.status='pending'", id)?.n ?? 0;
  const live = execs.some((e) => LIVE.includes(e.status)); const href = `/${c.mode}?open=${c.mode === "work" && c.work_id ? c.work_id : id}`;
  const outcome: SummaryOutcome = !execs.length ? "empty" : live ? "running" : last.status === "failed" ? "failed" : last.status === "completed" ? "done" : "partial";
  const done: string[] = []; const remaining: string[] = [];
  if (reply && reply.status === "completed") done.push(clip(reply.content, 400));
  if (pending) remaining.push(`${pending} autorisation${pending > 1 ? "s" : ""} en attente`);
  if (live) remaining.push("Une réponse est en cours");
  if (last?.status === "failed") remaining.push(`Dernier essai en échec : ${clip(last.error || reply?.content, 200)}`);
  if (last?.status === "cancelled") remaining.push("Dernière réponse interrompue");
  const headline = { empty: "Rien n'a encore été lancé.", running: "En cours de traitement.", failed: "Le dernier essai a échoué.", done: "Dernière réponse terminée.", partial: "Interrompu avant la fin." }[outcome];
  return { kind: "conversation", id, title: clip(c.title, 120), outcome, headline, done, remaining, files: changedFiles(db, execs.map((e) => e.id)), stats: stats(db, execs), actions: [{ id: "open", label: outcome === "failed" || outcome === "partial" ? "Reprendre la conversation" : "Ouvrir la conversation", href }], notes: c.mode === "code" ? ["Les modifications faites dans le projet ne sont pas annulées par l'application : utilisez Git pour revenir en arrière."] : [] };
}

function orchestrationSummary(db: DB, id: string): MissionSummary {
  const o = one<any>(db, "SELECT * FROM orchestrations WHERE id=?", id); if (!o) throw new Error("Orchestration introuvable.");
  const tasks = all<any>(db, "SELECT * FROM tasks WHERE orchestration_id=? ORDER BY created_at, rowid", id);
  const execs = all<any>(db, "SELECT e.* FROM agent_executions e JOIN tasks t ON t.id=e.task_id WHERE t.orchestration_id=? ORDER BY e.created_at", id);
  const gates = all<any>(db, "SELECT g.summary FROM orch_gates g WHERE g.orchestration_id=? AND g.status='pending'", id);
  const doneT = tasks.filter((t) => t.status === "done"); const failed = tasks.filter((t) => t.status === "failed" || t.status === "blocked"); const rest = tasks.filter((t) => t.status !== "done");
  const terminal = ["completed", "failed", "cancelled"].includes(o.status);
  const outcome: SummaryOutcome = o.status === "completed" ? "done" : !tasks.length && o.status !== "failed" ? "empty" : o.status === "failed" ? "failed" : terminal ? (doneT.length ? "partial" : "failed") : failed.length || o.status === "paused" ? "partial" : "running";
  const remaining = [...gates.map((g) => `À autoriser : ${clip(g.summary, 120)}`), ...rest.map((t) => `${clip(t.title, 90)} — ${({ failed: "échec", blocked: "bloquée", todo: "à faire", running: "en cours", queued: "en attente" } as Record<string, string>)[t.status] ?? t.status}`)].slice(0, LIST_MAX);
  if (o.error) remaining.unshift(clip(o.error, 200));
  const actions: SummaryAction[] = [];
  if (o.status === "paused") actions.push({ id: "resume", label: "Reprendre", hint: "Relance les étapes interrompues (consomme votre abonnement).", orchestrationId: id });
  if (!terminal) for (const t of failed.slice(0, 3)) actions.push({ id: "retry", label: `Relancer « ${clip(t.title, 40)} »`, taskId: t.id });
  if (!terminal && o.status !== "awaiting_approval" && o.status !== "draft") actions.push({ id: "stop", label: "Arrêter la mission", hint: "Annule les étapes en cours ; ce qui est déjà fait reste en place.", orchestrationId: id, danger: true });
  actions.push({ id: "open", label: o.status === "completed" ? "Voir le rapport / enregistrer comme workflow" : "Ouvrir l'orchestration", href: `/orchestrator?open=${id}` });
  const notes = ["Arrêter une mission n'annule pas les fichiers déjà modifiés."]; if (o.use_worktrees) notes.push("Les étapes travaillent sur des copies isolées : rien n'est fusionné dans votre projet sans votre accord (page Git).");
  const headline = { done: `Terminée : ${doneT.length} étape${doneT.length > 1 ? "s" : ""} sur ${tasks.length}.`, partial: `${doneT.length} étape${doneT.length > 1 ? "s" : ""} sur ${tasks.length} faite${doneT.length > 1 ? "s" : ""}, le reste demande votre attention.`, failed: "La mission a échoué.", running: `En cours : ${doneT.length}/${tasks.length} étapes.`, empty: "Le plan n'est pas encore prêt." }[outcome];
  return { kind: "orchestration", id, title: clip(o.goal, 120), outcome, headline, done: doneT.map((t) => clip(t.title, 120)).slice(0, LIST_MAX), remaining, files: changedFiles(db, execs.map((e) => e.id)), stats: stats(db, execs), actions, notes };
}

import { describe, it, expect, beforeEach } from "vitest";
import { openDb, run, uid, DB } from "../src/db.js";
import { missionSummary } from "../src/summary.js";

let db: DB; let pid: string; let t = 0;
const at = () => new Date(Date.UTC(2026, 0, 1, 0, 0, t++)).toISOString();
const conv = (mode = "code", work?: string) => { const id = uid(); const ts = at(); run(db, "INSERT INTO conversations (id,mode,title,provider,project_id,work_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)", id, mode, "Ajouter l'export", "claude", mode === "code" ? pid : null, work ?? null, ts, ts); return id; };
const exec = (o: { conv?: string; task?: string; status: string; ms?: number; error?: string }) => { const id = uid(); run(db, "INSERT INTO agent_executions (id,project_id,provider,prompt,status,created_at,conversation_id,task_id,duration_ms,error) VALUES (?,?,?,?,?,?,?,?,?,?)", id, pid, "claude", "x", o.status, at(), o.conv ?? null, o.task ?? null, o.ms ?? null, o.error ?? null); return id; };
const reply = (c: string, content: string, status = "completed") => run(db, "INSERT INTO conversation_messages (id,conversation_id,role,content,status,created_at) VALUES (?,?,?,?,?,?)", uid(), c, "assistant", content, status, at());
const files = (e: string, paths: string[]) => run(db, "INSERT INTO exec_logs (execution_id,kind,content,at) VALUES (?,?,?,?)", e, "file_change", JSON.stringify(paths), at());
const usage = (e: string, total: number, usd?: number) => { const u = uid(); run(db, "INSERT INTO usage_events (id,idem_key,execution_id,provider,total,confidence,source,created_at) VALUES (?,?,?,?,?,?,?,?)", u, u, e, "claude", total, "exact", "t", at()); if (usd != null) run(db, "INSERT INTO cost_estimates (usage_event_id,calculated_usd,status,calculated_at) VALUES (?,?,?,?)", u, usd, "calculated", at()); };
const orch = (status: string, o: { error?: string; wt?: number } = {}) => { const id = uid(); run(db, "INSERT INTO orchestrations (id,project_id,goal,mode,status,error,use_worktrees,created_at) VALUES (?,?,?,?,?,?,?,?)", id, pid, "Ajouter la facturation", "assisted", status, o.error ?? null, o.wt ?? 0, at()); return id; };
const task = (orchId: string, title: string, status: string) => { const id = uid(); run(db, "INSERT INTO tasks (id,project_id,title,status,created_at,orchestration_id) VALUES (?,?,?,?,?,?)", id, pid, title, status, at(), orchId); return id; };
beforeEach(() => { db = openDb(":memory:"); t = 0; pid = uid(); run(db, "INSERT INTO projects (id,name,path,created_at) VALUES (?,?,?,?)", pid, "P", "/tmp", at()); });

describe("résumé d'une conversation", () => {
  it("introuvable → erreur", () => expect(() => missionSummary(db, "conversation", "nope")).toThrow("introuvable"));
  it("jamais lancée", () => { const s = missionSummary(db, "conversation", conv("chat")); expect(s.outcome).toBe("empty"); expect(s.actions[0].id).toBe("open"); expect(s.stats).toEqual({ executions: 0, tokens: 0, usd: null, durationMs: null }); });
  it("terminée : réponse, fichiers dédoublonnés, jetons, coût et durée mesurés", () => {
    const c = conv(); const e1 = exec({ conv: c, status: "completed", ms: 4000 }); const e2 = exec({ conv: c, status: "completed", ms: 1000 }); files(e1, ["a.ts", "b.ts"]); files(e2, ["b.ts", "c.ts"]); usage(e1, 100, 0.01); usage(e2, 50, 0.02); reply(c, "Export CSV ajouté.");
    const s = missionSummary(db, "conversation", c); expect(s).toMatchObject({ outcome: "done", done: ["Export CSV ajouté."], files: ["a.ts", "b.ts", "c.ts"], stats: { executions: 2, tokens: 150, usd: 0.03, durationMs: 5000 } }); expect(s.remaining).toEqual([]); expect(s.notes[0]).toContain("Git");
  });
  it("échec : reste à faire explicite, action de reprise", () => { const c = conv("chat"); exec({ conv: c, status: "failed", error: "limite atteinte" }); const s = missionSummary(db, "conversation", c); expect(s.outcome).toBe("failed"); expect(s.remaining[0]).toContain("limite atteinte"); expect(s.actions[0].label).toBe("Reprendre la conversation"); expect(s.notes).toEqual([]); });
  it("en cours et approbation en attente", () => { const c = conv(); const e = exec({ conv: c, status: "waiting_approval" }); run(db, "INSERT INTO approvals VALUES (?,?,?,?,?,?,?)", uid(), e, "command", "s", "pending", at(), null); const s = missionSummary(db, "conversation", c); expect(s.outcome).toBe("running"); expect(s.remaining.join(" ")).toContain("1 autorisation en attente"); });
  it("Work : lien vers le travail", () => expect(missionSummary(db, "conversation", conv("work", "w9")).actions[0].href).toBe("/work?open=w9"));
  it("journal de fichiers illisible ignoré", () => { const c = conv(); const e = exec({ conv: c, status: "completed" }); run(db, "INSERT INTO exec_logs (execution_id,kind,content,at) VALUES (?,?,?,?)", e, "file_change", "pas du json", at()); expect(missionSummary(db, "conversation", c).files).toEqual([]); });
});

describe("résumé d'une orchestration", () => {
  it("terminée : tout est fait, pas d'action d'arrêt, enregistrement en workflow proposé", () => {
    const o = orch("completed"); task(o, "Écrire", "done"); task(o, "Tester", "done"); const s = missionSummary(db, "orchestration", o);
    expect(s).toMatchObject({ outcome: "done", headline: "Terminée : 2 étapes sur 2.", remaining: [] }); expect(s.actions.map((a) => a.id)).toEqual(["open"]); expect(s.actions[0].label).toContain("workflow");
  });
  it("en pause avec une étape bloquée : partiel, reprise, relance de l'étape, arrêt", () => {
    const o = orch("paused", { error: "Étape bloquée" }); task(o, "Écrire", "done"); const bad = task(o, "Tester", "blocked"); task(o, "Livrer", "todo"); const s = missionSummary(db, "orchestration", o);
    expect(s.outcome).toBe("partial"); expect(s.done).toEqual(["Écrire"]); expect(s.remaining[0]).toBe("Étape bloquée"); expect(s.remaining.join("|")).toContain("Tester — bloquée"); expect(s.remaining.join("|")).toContain("Livrer — à faire");
    expect(s.actions.map((a) => a.id)).toEqual(["resume", "retry", "stop", "open"]); expect(s.actions.find((a) => a.id === "retry")!.taskId).toBe(bad); expect(s.actions.find((a) => a.id === "stop")!.danger).toBe(true);
  });
  it("porte en attente listée ; plan à valider : ni arrêt ni relance", () => {
    const o = orch("running"); const tk = task(o, "Écrire", "todo"); run(db, "INSERT INTO orch_gates VALUES (?,?,?,?,?,?,?,?)", uid(), o, tk, "gate", "pending", "Autoriser le démarrage", at(), null); expect(missionSummary(db, "orchestration", o).remaining[0]).toBe("À autoriser : Autoriser le démarrage");
    const p = orch("awaiting_approval"); task(p, "Plan", "todo"); expect(missionSummary(db, "orchestration", p).actions.map((a) => a.id)).toEqual(["open"]);
  });
  it("annulée après une étape faite : partiel ; sans rien fait : échec ; sans tâche : vide", () => {
    const a = orch("cancelled"); task(a, "X", "done"); task(a, "Y", "todo"); expect(missionSummary(db, "orchestration", a).outcome).toBe("partial");
    const b = orch("cancelled"); task(b, "X", "todo"); expect(missionSummary(db, "orchestration", b).outcome).toBe("failed"); expect(missionSummary(db, "orchestration", orch("draft")).outcome).toBe("empty");
  });
  it("fichiers et coût agrégés sur les exécutions des tâches ; note sur les copies isolées", () => {
    const o = orch("completed", { wt: 1 }); const tk = task(o, "Écrire", "done"); const e = exec({ task: tk, status: "completed", ms: 2000 }); files(e, ["x.ts"]); usage(e, 500, 0.5);
    const s = missionSummary(db, "orchestration", o); expect(s.files).toEqual(["x.ts"]); expect(s.stats).toMatchObject({ tokens: 500, usd: 0.5, durationMs: 2000 }); expect(s.notes.join(" ")).toContain("copies isolées");
  });
  it("introuvable → erreur ; longues listes plafonnées", () => { expect(() => missionSummary(db, "orchestration", "nope")).toThrow("introuvable"); const o = orch("running"); for (let i = 0; i < 30; i++) task(o, "T" + i, "todo"); expect(missionSummary(db, "orchestration", o).remaining).toHaveLength(12); });
});

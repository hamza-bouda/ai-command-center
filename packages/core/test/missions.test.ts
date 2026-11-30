import { describe, it, expect, beforeEach } from "vitest";
import { openDb, run, uid, DB } from "../src/db.js";
import { listMissions, escalationGoal, ESCALATION_MAX_CHARS } from "../src/missions.js";

let db: DB; let pid: string; let t = 0;
const at = () => new Date(Date.UTC(2026, 0, 1, 0, 0, t++)).toISOString();
const conv = (o: { mode?: string; title?: string; project?: boolean; work?: string; submode?: string; archived?: number } = {}) => { const id = uid(); const ts = at(); run(db, "INSERT INTO conversations (id,mode,submode,title,provider,project_id,work_id,archived,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)", id, o.mode ?? "chat", o.submode ?? null, o.title ?? "Une conversation", "claude", o.project ? pid : null, o.work ?? null, o.archived ?? 0, ts, ts); return id; };
const exec = (convId: string, status: string) => { const id = uid(); run(db, "INSERT INTO agent_executions (id,project_id,provider,prompt,status,created_at,conversation_id) VALUES (?,?,?,?,?,?,?)", id, pid, "claude", "x", status, at(), convId); return id; };
const usage = (execId: string, total: number) => { const u = uid(); run(db, "INSERT INTO usage_events (id,idem_key,execution_id,provider,total,confidence,source,created_at) VALUES (?,?,?,?,?,?,?,?)", u, u, execId, "claude", total, "exact", "t", at()); };
const msg = (convId: string, role: string, content: string) => run(db, "INSERT INTO conversation_messages (id,conversation_id,role,content,created_at) VALUES (?,?,?,?,?)", uid(), convId, role, content, at());
const orch = (status: string, goal = "Ajouter la facturation") => { const id = uid(); run(db, "INSERT INTO orchestrations (id,project_id,goal,mode,status,created_at) VALUES (?,?,?,?,?,?)", id, pid, goal, "assisted", status, at()); return id; };
const task = (orchId: string, status: string) => { const id = uid(); run(db, "INSERT INTO tasks (id,project_id,title,status,created_at,orchestration_id) VALUES (?,?,?,?,?,?)", id, pid, "t", status, at(), orchId); return id; };
beforeEach(() => { db = openDb(":memory:"); t = 0; pid = uid(); run(db, "INSERT INTO projects (id,name,path,created_at) VALUES (?,?,?,?)", pid, "Mon projet", "/tmp", at()); });

describe("listMissions", () => {
  it("vide au départ", () => expect(listMissions(db)).toEqual([]));
  it("états des conversations : en cours, échec, terminé, pas lancé ; archivées et multi-agents exclues", () => {
    const a = conv({ title: "A" }); exec(a, "running"); const b = conv({ title: "B" }); exec(b, "failed"); const c = conv({ title: "C" }); exec(c, "completed"); conv({ title: "D" }); conv({ title: "Z", archived: 1 }); conv({ title: "M", mode: "code", submode: "multi_agent", project: true });
    const by = Object.fromEntries(listMissions(db).map((m) => [m.title, m.status])); expect(by).toEqual({ A: "running", B: "failed", C: "done", D: "idle" });
  });
  it("approbation en attente → « il faut vous »", () => { const c = conv({ title: "A" }); const e = exec(c, "waiting_approval"); run(db, "INSERT INTO approvals VALUES (?,?,?,?,?,?,?)", uid(), e, "command", "s", "pending", at(), null); expect(listMissions(db)[0]).toMatchObject({ status: "needs_you", statusLabel: "Attend votre accord" }); });
  it("orchestrations : statuts, progression, étape à autoriser", () => {
    const o1 = orch("running"); task(o1, "done"); task(o1, "todo"); const o2 = orch("awaiting_approval"); const o3 = orch("completed"); const o4 = orch("running"); const tk = task(o4, "todo"); run(db, "INSERT INTO orch_gates VALUES (?,?,?,?,?,?,?,?)", uid(), o4, tk, "gate", "pending", "s", at(), null);
    const by = Object.fromEntries(listMissions(db).map((m) => [m.id, m])); expect(by[o1]).toMatchObject({ status: "running", progress: { done: 1, total: 2 }, kind: "orchestration", mode: "multi_agent", href: `/orchestrator?open=${o1}` }); expect(by[o2].status).toBe("needs_you"); expect(by[o3].status).toBe("done"); expect(by[o4]).toMatchObject({ status: "needs_you", statusLabel: "Étape à autoriser" });
  });
  it("tri : il faut vous, en cours, échec, puis le plus récent ; filtre par état", () => {
    conv({ title: "vieux" }); const c = conv({ title: "run" }); exec(c, "running"); orch("awaiting_approval", "plan"); conv({ title: "récent" });
    expect(listMissions(db).map((m) => m.title)).toEqual(["plan", "run", "récent", "vieux"]); expect(listMissions(db, { status: "running" }).map((m) => m.title)).toEqual(["run"]); expect(listMissions(db, { limit: 2 })).toHaveLength(2);
  });
  it("jetons additionnés, lien Work vers le travail, escalade seulement pour Code avec projet", () => {
    const c = conv({ mode: "code", project: true }); const e = exec(c, "completed"); usage(e, 100); usage(e, 50); conv({ mode: "work", work: "w1" }); conv({ mode: "code" }); conv({ mode: "chat" });
    const ms = listMissions(db); expect(ms.find((m) => m.id === c)).toMatchObject({ tokens: 150, canEscalate: true, project: "Mon projet", href: `/code?open=${c}` }); expect(ms.find((m) => m.mode === "work")!.href).toBe("/work?open=w1"); expect(ms.filter((m) => m.canEscalate)).toHaveLength(1);
  });
});

describe("escalationGoal", () => {
  it("résume la conversation : demande initiale, dernière précision, dernière réponse", () => {
    const c = conv({ mode: "code", project: true }); msg(c, "user", "Ajoute un export CSV"); msg(c, "assistant", "J'ai créé la fonction."); msg(c, "user", "Ajoute aussi un bouton"); msg(c, "assistant", "Bouton ajouté, tests à écrire.");
    const g = escalationGoal(db, c); expect(g.projectId).toBe(pid); expect(g.provider).toBe("claude"); expect(g.goal).toContain("Ajoute un export CSV"); expect(g.goal).toContain("Ajoute aussi un bouton"); expect(g.goal).toContain("tests à écrire"); expect(g.goal).not.toContain("J'ai créé la fonction");
  });
  it("une seule demande : pas de « dernière précision »", () => { const c = conv({ mode: "code", project: true }); msg(c, "user", "Corrige le bug"); expect(escalationGoal(db, c).goal).not.toContain("Dernière précision"); });
  it("refus clairs : introuvable, pas Code, sans projet, vide", () => {
    expect(() => escalationGoal(db, "nope")).toThrow("introuvable"); expect(() => escalationGoal(db, conv({ mode: "chat" }))).toThrow("Code"); expect(() => escalationGoal(db, conv({ mode: "code" }))).toThrow("projet"); expect(() => escalationGoal(db, conv({ mode: "code", project: true }))).toThrow("vide");
  });
  it("plafonné", () => { const c = conv({ mode: "code", project: true }); msg(c, "user", "a".repeat(5000)); msg(c, "user", "b".repeat(5000)); msg(c, "assistant", "c".repeat(5000)); expect(escalationGoal(db, c).goal.length).toBeLessThanOrEqual(ESCALATION_MAX_CHARS); });
});

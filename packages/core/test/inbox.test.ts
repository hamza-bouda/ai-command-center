import { describe, it, expect, beforeEach } from "vitest";
import { openDb, run, uid, DB } from "../src/db.js";
import { inboxItems, inboxCount } from "../src/inbox.js";

let db: DB; let pid: string; let t = 0;
const at = () => new Date(Date.UTC(2026, 0, 1, 0, 0, t++)).toISOString();
const exec = (status: string, o: { mode?: string; conv?: string } = {}) => { const id = uid(); run(db, "INSERT INTO agent_executions (id,project_id,provider,prompt,status,created_at,mode,conversation_id) VALUES (?,?,?,?,?,?,?,?)", id, pid, "codex", "x", status, at(), o.mode ?? "code", o.conv ?? null); return id; };
const approval = (execId: string, status = "pending") => { const id = uid(); run(db, "INSERT INTO approvals VALUES (?,?,?,?,?,?,?)", id, execId, "command", "Exécuter npm install", status, at(), null); return id; };
const orch = (status: string) => { const id = uid(); run(db, "INSERT INTO orchestrations (id,project_id,goal,mode,status,created_at) VALUES (?,?,?,?,?,?)", id, pid, "Ajouter la facturation", "assisted", status, at()); return id; };
const gate = (orchId: string, status = "pending") => { const task = uid(); run(db, "INSERT INTO tasks (id,project_id,title,status,created_at) VALUES (?,?,?,?,?)", task, pid, "Écrire le module", "todo", at()); const id = uid(); run(db, "INSERT INTO orch_gates VALUES (?,?,?,?,?,?,?,?)", id, orchId, task, "gate", status, "Autoriser le démarrage", at(), null); return id; };
const worktree = (status: string, execId?: string) => { const id = uid(); run(db, "INSERT INTO git_worktrees (id,project_id,execution_id,branch,path,status,created_at) VALUES (?,?,?,?,?,?,?)", id, pid, execId ?? null, "acc/feature-x", "/tmp/w", status, at()); return id; };
beforeEach(() => { db = openDb(":memory:"); t = 0; pid = uid(); run(db, "INSERT INTO projects (id,name,path,created_at) VALUES (?,?,?,?)", pid, "Mon projet", "/tmp", at()); });

describe("inboxItems", () => {
  it("vide quand rien n'attend", () => { expect(inboxItems(db)).toEqual([]); expect(inboxCount(db)).toBe(0); });
  it("approbation en attente d'une exécution vivante, avec lien vers la conversation", () => {
    const a = approval(exec("waiting_approval", { mode: "chat", conv: "c1" })); const [i] = inboxItems(db);
    expect(i).toMatchObject({ id: a, kind: "approval", decide: true, href: "/chat?open=c1", context: "Mon projet · chat" }); expect(i.title).toContain("npm install");
  });
  it("approbation déjà traitée ou d'une exécution terminée : ignorée", () => { approval(exec("waiting_approval"), "approved"); approval(exec("completed")); expect(inboxItems(db)).toEqual([]); });
  it("porte d'orchestration en attente ; ignorée si l'orchestration est annulée", () => {
    const g = gate(orch("running")); gate(orch("cancelled")); gate(orch("running"), "approved");
    const items = inboxItems(db); expect(items.map((x) => x.id)).toEqual([g]); expect(items[0]).toMatchObject({ kind: "gate", decide: true, href: "/orchestrator" }); expect(items[0].detail).toContain("facturation");
  });
  it("plan en attente d'approbation : à ouvrir, pas à décider d'un clic", () => { const o = orch("awaiting_approval"); orch("running"); const items = inboxItems(db); expect(items).toHaveLength(1); expect(items[0]).toMatchObject({ id: o, kind: "plan", decide: false }); });
  it("worktree actif d'une exécution terminée à relire ; pas pendant que l'agent travaille ni une fois fusionné", () => {
    const w = worktree("active", exec("completed")); worktree("active", exec("running")); worktree("merged", exec("completed"));
    const items = inboxItems(db); expect(items.map((x) => x.id)).toEqual([w]); expect(items[0]).toMatchObject({ kind: "review", href: "/git", decide: false });
  });
  it("trié du plus ancien au plus récent, plafonné", () => {
    const g = gate(orch("running")); const w = worktree("active"); const a = approval(exec("running"));
    expect(inboxItems(db).map((x) => x.id)).toEqual([a, g, w].sort((x, y) => (inboxItems(db).find((i) => i.id === x)!.at).localeCompare(inboxItems(db).find((i) => i.id === y)!.at)));
    expect(inboxItems(db, 2)).toHaveLength(2); expect(inboxCount(db)).toBe(3);
  });
  it("texte long tronqué", () => { const e = exec("running"); run(db, "INSERT INTO approvals VALUES (?,?,?,?,?,?,?)", uid(), e, "command", "x".repeat(500), "pending", at(), null); expect(inboxItems(db)[0].title.length).toBeLessThanOrEqual(140); });
});

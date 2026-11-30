import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCore } from "../src/service.js";
import { now, all } from "../src/db.js";
import type { RunRequest, RunHandle, ProviderStatus, ProviderId } from "../src/types.js";
import type { RunSink } from "../src/providers/common.js";

const T = { input: 10, output: 5, cacheRead: 0, cacheWrite: 0, reasoning: 0, total: 15 };
/** Faux fournisseurs : `limited[id]` fait échouer chaque exécution avec une limite d'abonnement. */
function mk() {
  const limited: Record<ProviderId, boolean> = { claude: true, codex: false }; const reqs: (RunRequest & { provider: ProviderId })[] = [];
  const adapter = (id: ProviderId): any => ({ id, detectInstallation: async () => ({ installed: true }), getVersion: async () => "0", getSupportedModels: async () => [{ id: "", displayName: "Défaut", isDefault: true, source: "cli-alias" }], getCapabilities: () => ({}), getQuotaStatus: async () => ({ provider: id, state: "unknown", windows: [], checkedAt: now() }),
    getAuthStatus: async (): Promise<ProviderStatus> => ({ provider: id, installed: true, authenticated: true, authMode: "subscription", warnings: [], checkedAt: now() }),
    startSession(req: RunRequest, sink: RunSink): RunHandle {
      reqs.push({ ...req, provider: id });
      const done = new Promise<void>((res) => { setTimeout(() => {
        sink.event({ type: "session", providerSessionId: "s-" + id });
        if (limited[id]) { sink.event({ type: "error", message: `${id} usage limit reached`, quota: true }); sink.event({ type: "done", ok: false, message: `${id} usage limit reached` }); res(); return; }
        sink.event({ type: "usage", report: { model: id + "-default", mode: "final", counterKey: "k" + req.executionId, eventKey: "final", confidence: "reported", tokens: T } as any });
        sink.event({ type: "text", text: `OK de ${id}`, final: true }); sink.event({ type: "done", ok: true, message: `OK de ${id}` }); res(); }, 20); });
      return { done, cancel: async () => {} }; },
    resumeSession(q: any, s: any) { return (this as any).startSession(q, s); }, cancelExecution: async (h: RunHandle) => h.cancel(), dispose: async () => {} });
  const c = createCore({ dataDir: mkdtempSync(join(tmpdir(), "fo-")), dbFile: ":memory:", adapters: { claude: adapter("claude"), codex: adapter("codex") } });
  c.settings.set("concurrency.global", 6); c.settings.set("concurrency.provider", 6); return { c, limited, reqs };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(f: () => boolean, ms = 6000) { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error("timeout"); await wait(15); } }
const assistants = (c: any, id: string) => c.conversations.messages(id).filter((m: any) => m.role === "assistant");

describe("bascule automatique en cas de limite d'abonnement", () => {
  it("réglage désactivé (défaut) : aucun renvoi, le message de limite reste", async () => {
    const { c, reqs } = mk(); const id = await c.conversations.create({ mode: "chat", provider: "claude" }); await c.conversations.send(id, "Bonjour");
    await until(() => assistants(c, id).length === 1); await wait(300);
    expect(reqs.map((r) => r.provider)).toEqual(["claude"]); expect(assistants(c, id)[0].status).toBe("failed");
  });
  it("réglage activé : le dernier message est renvoyé une fois à l'autre fournisseur, avec contexte et trace", async () => {
    const { c, reqs } = mk(); c.settings.set("failover.auto", true); const id = await c.conversations.create({ mode: "chat", provider: "claude" }); await c.conversations.send(id, "Explique la photosynthèse");
    await until(() => assistants(c, id).length === 2); const a = assistants(c, id);
    expect(a[0].status).toBe("failed"); expect(a[1]).toMatchObject({ status: "completed", provider: "codex" }); expect(reqs.map((r) => r.provider)).toEqual(["claude", "codex"]);
    expect(reqs[1].prompt).toContain("Explique la photosynthèse"); expect(reqs[1].prompt).toContain("Reprise automatique");
    expect(c.conversations.get(id).provider).toBe("codex"); expect(c.conversations.history(id).some((h: any) => h.kind === "auto_failover")).toBe(true);
    expect(all<any>(c.db, "SELECT * FROM notifications WHERE title='Bascule automatique'").length).toBe(1);
  });
  it("jamais de boucle : si l'autre fournisseur est aussi limité, un seul renvoi puis arrêt", async () => {
    const { c, limited, reqs } = mk(); limited.codex = true; c.settings.set("failover.auto", true); const id = await c.conversations.create({ mode: "chat", provider: "claude" }); await c.conversations.send(id, "Bonjour");
    await until(() => assistants(c, id).length >= 2); await wait(500); expect(reqs.map((r) => r.provider)).toEqual(["claude", "codex"]); expect(assistants(c, id)).toHaveLength(2);
  });
  it("Code : jamais de bascule automatique (des fichiers ont pu être modifiés)", async () => {
    const { c, reqs } = mk(); c.settings.set("failover.auto", true); const dir = mkdtempSync(join(tmpdir(), "fo-p-")); const p = c.projects.create({ name: "P", path: dir });
    const id = await c.conversations.create({ mode: "code", submode: "direct", provider: "claude", projectId: p }); await c.conversations.send(id, "Corrige");
    await until(() => assistants(c, id).length === 1); await wait(400); expect(reqs.map((r) => r.provider)).toEqual(["claude"]);
  });
  it("pièce jointe : pas de bascule (son contenu n'est pas conservé)", async () => {
    const { c, reqs } = mk(); c.settings.set("failover.auto", true); const id = await c.conversations.create({ mode: "chat", provider: "claude" }); await c.conversations.send(id, "Résume", undefined, [{ name: "a.txt", content: "contenu" }]);
    await until(() => assistants(c, id).length === 1); await wait(400); expect(reqs.map((r) => r.provider)).toEqual(["claude"]);
  });
});

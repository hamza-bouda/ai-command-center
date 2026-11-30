import { describe, it, expect, beforeEach } from "vitest";
import { openDb, run, uid, DB } from "../src/db.js";
import { estimateRun, adviseEstimate, weightOf } from "../src/estimate.js";

let db: DB; let n = 0;
function addRun(o: { mode?: string; provider?: string; status?: string; tokens: number[]; usd?: (number | null)[] }) {
  const id = uid(); const at = new Date(Date.UTC(2026, 0, 1, 0, 0, n++)).toISOString();
  run(db, "INSERT INTO agent_executions (id,provider,prompt,status,created_at,mode) VALUES (?,?,?,?,?,?)", id, o.provider ?? "claude", "x", o.status ?? "completed", at, o.mode ?? "chat");
  o.tokens.forEach((t, i) => { const u = uid(); run(db, "INSERT INTO usage_events (id,idem_key,execution_id,provider,total,confidence,source,created_at) VALUES (?,?,?,?,?,?,?,?)", u, u, id, o.provider ?? "claude", t, "exact", "test", at); const usd = o.usd?.[i]; if (usd != null) run(db, "INSERT INTO cost_estimates (usage_event_id,calculated_usd,status,calculated_at) VALUES (?,?,?,?)", u, usd, "calculated", at); });
}
beforeEach(() => { db = openDb(":memory:"); n = 0; });

describe("estimateRun", () => {
  it("aucun historique → aucun chiffre inventé", () => expect(estimateRun(db, { mode: "chat", provider: "claude" })).toEqual({ runs: 0, tokens: null, usd: null, confidence: "none", weight: "unknown" }));
  it("médiane et quartiles sur les exécutions terminées du même mode et fournisseur", () => {
    for (const t of [1000, 2000, 3000, 4000, 5000]) addRun({ tokens: [t] });
    addRun({ mode: "code", tokens: [999999] }); addRun({ provider: "codex", tokens: [999999] }); addRun({ status: "failed", tokens: [999999] });
    const e = estimateRun(db, { mode: "chat", provider: "claude" }); expect(e.runs).toBe(5); expect(e.tokens).toEqual({ low: 2000, typical: 3000, high: 4000 }); expect(e.confidence).toBe("ok"); expect(e.weight).toBe("light");
  });
  it("les événements d'une même exécution sont additionnés ; moins de 5 exécutions → confiance faible", () => {
    addRun({ tokens: [100, 200, 300] }); addRun({ tokens: [1000] }); const e = estimateRun(db, { mode: "chat", provider: "claude" });
    expect(e.runs).toBe(2); expect(e.tokens!.low).toBe(Math.round(600 + 0.25 * 400)); expect(e.confidence).toBe("low");
  });
  it("seules les 30 dernières exécutions comptent", () => { for (let i = 0; i < 40; i++) addRun({ tokens: [i < 10 ? 1_000_000 : 1000] }); const e = estimateRun(db, { mode: "chat", provider: "claude" }); expect(e.runs).toBe(30); expect(e.tokens!.high).toBe(1000); });
  it("USD : médiane si la moitié au moins est chiffrée, sinon null", () => {
    for (const u of [0.01, 0.02, 0.03, 0.04, 0.05]) addRun({ tokens: [1000], usd: [u] }); expect(estimateRun(db, { mode: "chat", provider: "claude" }).usd).toBe(0.03);
    const d2 = openDb(":memory:"); db = d2; n = 0; for (let i = 0; i < 5; i++) addRun({ tokens: [1000], usd: [i === 0 ? 0.5 : null] }); expect(estimateRun(db, { mode: "chat", provider: "claude" }).usd).toBeNull();
  });
  it("exécution sans aucun token ignorée", () => { addRun({ tokens: [0] }); expect(estimateRun(db, { mode: "chat", provider: "claude" }).runs).toBe(0); });
  it("poids", () => { expect(weightOf(5000)).toBe("light"); expect(weightOf(50_000)).toBe("medium"); expect(weightOf(500_000)).toBe("heavy"); });
});

describe("adviseEstimate", () => {
  const ok = { runs: 12, tokens: { low: 8000, typical: 12000, high: 20000 }, usd: 0.05, confidence: "ok" as const, weight: "light" as const };
  it("limite atteinte → bloqué", () => expect(adviseEstimate(ok, { usedPercent: 100, limited: true }, "Claude").level).toBe("blocked"));
  it("sans historique → message honnête", () => { const m = adviseEstimate({ runs: 0, tokens: null, usd: null, confidence: "none", weight: "unknown" }, { usedPercent: 40, limited: false }, "Claude"); expect(m.level).toBe("info"); expect(m.message).toContain("Pas encore d'historique"); expect(m.message).not.toMatch(/≈ \d/); });
  it("estimation normale", () => { const m = adviseEstimate(ok, { usedPercent: 30, limited: false }, "Claude"); expect(m.level).toBe("info"); expect(m.message).toContain("12 k tokens"); expect(m.message).toContain("$0.05"); expect(m.message).toContain("30 %"); });
  it("quota ≥ 85 % → avertissement ; lourd dès 60 %", () => {
    expect(adviseEstimate(ok, { usedPercent: 90, limited: false }, "Claude").level).toBe("warning");
    expect(adviseEstimate({ ...ok, weight: "heavy" }, { usedPercent: 65, limited: false }, "Claude").level).toBe("warning");
    expect(adviseEstimate(ok, { usedPercent: 65, limited: false }, "Claude").level).toBe("info");
  });
  it("faible confiance annoncée", () => expect(adviseEstimate({ ...ok, runs: 2, confidence: "low" }, { usedPercent: null, limited: false }, "Codex").message).toContain("seulement 2 exécutions"));
});

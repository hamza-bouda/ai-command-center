import { DB, all } from "./db.js";

export interface RunEstimate {
  /** Nombre d'exécutions terminées servant de base (les 30 dernières du même mode et fournisseur). */
  runs: number;
  tokens: { low: number; typical: number; high: number } | null;
  /** Équivalent au tarif API public (non facturé), médiane ; null si aucun prix connu. */
  usd: number | null;
  confidence: "none" | "low" | "ok";
  weight: "light" | "medium" | "heavy" | "unknown";
}
export const ESTIMATE_WINDOW = 30; export const ESTIMATE_MIN_RUNS = 5;

const quantile = (sorted: number[], q: number) => { if (!sorted.length) return 0; const i = (sorted.length - 1) * q; const lo = Math.floor(i); const hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); };
export const weightOf = (typicalTokens: number): RunEstimate["weight"] => (typicalTokens < 30_000 ? "light" : typicalTokens < 150_000 ? "medium" : "heavy");

/** Estimation d'une exécution à venir d'après VOTRE historique mesuré : jamais de chiffre inventé quand il n'y a pas de données. */
export function estimateRun(db: DB, o: { mode: string; provider: string }): RunEstimate {
  const rows = all<{ tokens: number; usd: number | null; priced: number }>(db,
    `SELECT SUM(u.total) tokens, SUM(c.calculated_usd) usd, SUM(c.calculated_usd IS NOT NULL) priced
     FROM agent_executions e JOIN usage_events u ON u.execution_id=e.id LEFT JOIN cost_estimates c ON c.usage_event_id=u.id
     WHERE e.status='completed' AND e.mode=? AND e.provider=? AND e.id IN (SELECT id FROM agent_executions WHERE status='completed' AND mode=? AND provider=? ORDER BY created_at DESC LIMIT ${ESTIMATE_WINDOW})
     GROUP BY e.id HAVING SUM(u.total) > 0`, o.mode, o.provider, o.mode, o.provider);
  if (!rows.length) return { runs: 0, tokens: null, usd: null, confidence: "none", weight: "unknown" };
  const t = rows.map((r) => r.tokens).sort((a, b) => a - b); const typical = Math.round(quantile(t, 0.5));
  const priced = rows.filter((r) => r.priced > 0 && r.usd != null).map((r) => r.usd as number).sort((a, b) => a - b);
  return { runs: rows.length, tokens: { low: Math.round(quantile(t, 0.25)), typical, high: Math.round(quantile(t, 0.75)) }, usd: priced.length >= Math.ceil(rows.length / 2) ? Math.round(quantile(priced, 0.5) * 10000) / 10000 : null, confidence: rows.length >= ESTIMATE_MIN_RUNS ? "ok" : "low", weight: weightOf(typical) };
}

export interface EstimateAdvice { level: "info" | "warning" | "blocked"; message: string }
/** Message prêt à afficher : n'invente rien, prévient quand le quota est proche ou quand l'estimation est fragile. */
export function adviseEstimate(e: RunEstimate, quota: { usedPercent: number | null; limited: boolean; resetsAt?: string }, providerLabel: string): EstimateAdvice {
  if (quota.limited) return { level: "blocked", message: `${providerLabel} a atteint sa limite d'abonnement${quota.resetsAt ? ` (réinitialisation ${new Date(quota.resetsAt).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })})` : ""}. Utilisez l'autre fournisseur ou attendez.` };
  const used = quota.usedPercent;
  if (!e.tokens) return { level: "info", message: used != null ? `Pas encore d'historique pour estimer le coût. ${providerLabel} : ${Math.round(used)} % de la fenêtre utilisée.` : "Pas encore d'historique pour estimer le coût." };
  const fmt = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10} k` : String(n)); const base = e.confidence === "low" ? `d'après seulement ${e.runs} exécution${e.runs > 1 ? "s" : ""}` : `d'après vos ${e.runs} dernières exécutions`;
  const range = e.tokens.low === e.tokens.high ? `≈ ${fmt(e.tokens.typical)} tokens` : `≈ ${fmt(e.tokens.typical)} tokens (souvent ${fmt(e.tokens.low)} à ${fmt(e.tokens.high)})`;
  const warn = used != null && (used >= 85 || (e.weight === "heavy" && used >= 60));
  return { level: warn ? "warning" : "info", message: `${range}${e.usd != null ? `, équivalent API ≈ $${e.usd < 0.01 ? e.usd.toFixed(4) : e.usd.toFixed(2)}` : ""} ${base}.${used != null ? ` ${providerLabel} : ${Math.round(used)} % de la fenêtre utilisée${warn ? " — la limite pourrait être atteinte" : ""}.` : ""}` };
}

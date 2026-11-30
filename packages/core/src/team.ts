export interface TeamRole { key: string; name: string; why: string }
export interface TeamSuggestion { suggest: boolean; score: number; reasons: string[]; roles: TeamRole[] }

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Domaines détectés dans la demande → rôle d'agent (clés de templates.ts). */
const DOMAINS: { key: string; name: string; why: string; re: RegExp }[] = [
  { key: "database", name: "Expert base de données", why: "la demande touche aux données", re: /\b(base de donnees|sql|schema|migration de donnees|table|index|postgres|sqlite|mongo|orm)\b/ },
  { key: "backend", name: "Développeur backend", why: "la demande touche au serveur ou à l'API", re: /\b(api|backend|serveur|endpoint|route|service|webhook|authentification|auth)\b/ },
  { key: "frontend", name: "Développeur frontend", why: "la demande touche à l'interface", re: /\b(interface|frontend|ecran|composant|ui|ux|formulaire|bouton|css|page|tableau de bord|dashboard)\b/ },
  { key: "security", name: "Expert sécurité", why: "la sécurité est mentionnée", re: /\b(securite|permissions?|chiffrement|vulnerabilites?|rgpd|mot de passe|jeton|token)\b/ },
  { key: "qa", name: "Testeur QA", why: "des tests sont demandés", re: /\b(tests?|couverture|e2e|non-regression|qualite)\b/ },
  { key: "docs", name: "Rédacteur de documentation", why: "de la documentation est demandée", re: /\b(documentation|readme|doc|guide|changelog)\b/ },
  { key: "devops", name: "Expert DevOps", why: "le déploiement ou la CI est mentionné", re: /\b(deploiement|deployer|ci|cd|docker|pipeline|github actions|production)\b/ },
];
const BIG = /\b(refonte|de bout en bout|end-to-end|application complete|from scratch|de zero|migration|reecri\w+|plusieurs modules|toute l'application|tout le projet|nouvelle application)\b/;
export const TEAM_MIN_SCORE = 3; export const TEAM_MAX_ROLES = 7;

/**
 * Faut-il proposer une équipe d'agents ? Règles locales (aucun token) : une demande large, multi-domaines ou en plusieurs parties.
 * C'est une PROPOSITION : l'utilisateur choisit, puis relit le plan avant toute exécution.
 */
export function suggestTeam(text: string): TeamSuggestion {
  const raw = text ?? ""; const t = norm(raw); const reasons: string[] = []; let score = 0;
  if (raw.length >= 700) { score += 2; reasons.push("demande longue"); } else if (raw.length >= 350) { score += 1; reasons.push("demande détaillée"); }
  const items = raw.split(/\r?\n/).filter((l) => /^\s*(?:[-*•]|\d+[.)])\s+\S/.test(l)).length; if (items >= 3) { score += 2; reasons.push(`${items} points à traiter`); }
  const hit = DOMAINS.filter((d) => d.re.test(t)); const domains = hit.filter((d) => d.key !== "qa" && d.key !== "docs").length;
  if (domains >= 3) { score += 2; reasons.push("plusieurs domaines à la fois"); } else if (domains === 2) { score += 1; reasons.push("deux domaines à la fois"); }
  if (BIG.test(t)) { score += 2; reasons.push("travail de grande ampleur"); }
  if (/\b(et ensuite|puis ensuite|dans un second temps|en parallele|etape par etape|phase\s*\d)\b/.test(t)) { score += 1; reasons.push("plusieurs étapes décrites"); }
  const suggest = score >= TEAM_MIN_SCORE; const roles: TeamRole[] = [];
  if (suggest) {
    if (domains >= 3 || BIG.test(t)) roles.push({ key: "architect", name: "Architecte", why: "cadrer le découpage avant d'écrire" });
    for (const d of hit) if (d.key !== "qa" && d.key !== "docs") roles.push({ key: d.key, name: d.name, why: d.why });
    if (roles.filter((r) => ["backend", "frontend", "database"].includes(r.key)).length === 0) roles.push({ key: "fullstack", name: "Développeur full-stack", why: "réaliser la demande" });
    const qa = hit.find((d) => d.key === "qa"); roles.push({ key: "qa", name: "Testeur QA", why: qa ? qa.why : "vérifier le résultat" });
    const docs = hit.find((d) => d.key === "docs"); if (docs) roles.push({ key: "docs", name: docs.name, why: docs.why });
    roles.push({ key: "reviewer", name: "Reviewer", why: "relire l'ensemble avant de vous le rendre" });
  }
  // Plafond : on retire d'abord des rôles de domaine (milieu de liste) ; architecte, QA, documentation et reviewer restent.
  const KEEP = new Set(["architect", "qa", "docs", "reviewer"]);
  while (roles.length > TEAM_MAX_ROLES) { const i = roles.findIndex((r) => !KEEP.has(r.key)); roles.splice(i === -1 ? roles.length - 2 : i, 1); }
  return { suggest, score, reasons, roles };
}
/** Indication ajoutée à l'objectif donné à l'orchestrateur : un conseil, pas une contrainte. */
export const teamHint = (s: TeamSuggestion) => (s.suggest ? `\n\nÉquipe suggérée (à ajuster librement selon ce qui est utile) : ${s.roles.map((r) => `${r.key} (${r.why})`).join(" ; ")}.` : "");

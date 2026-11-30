import type { ExperienceMode } from "./policies.js";

export interface IntentProject { id: string; name: string; path?: string }
export interface IntentInput {
  text: string; hasDocuments?: boolean; hasImages?: boolean;
  projects: IntentProject[]; lastProjectId?: string | null;
  /** Mode imposé par l'utilisateur (« Auto » = absent). */
  forcedMode?: ExperienceMode | null; forcedProjectId?: string | null;
}
export interface IntentDecision {
  mode: ExperienceMode; projectId?: string; forced: boolean;
  /** Code sans projet utilisable : l'interface doit demander (plusieurs projets) ou proposer d'en ajouter (aucun). */
  needsProject?: "choose" | "add";
  reason: string;
}

const CODE_PATH_DIR = /(?:^|[\s"'`(])(?:[\w.-]+[\\/])+[\w.-]+\.(?:tsx?|jsx?|mjs|cjs|py|rs|go|java|kt|cs|cpp|c|h|hpp|rb|php|swift|vue|svelte|css|scss|html|json|ya?ml|toml|sql|sh|ps1|gradle|csproj)\b/i;
/** Nom de fichier seul : « Node.js », « Next.js » ne sont pas des fichiers, donc .js/.go/.c/.h nus sont ignorés. */
const CODE_PATH_BARE = /(?:^|[\s"'`(])[\w-]+\.(?:tsx?|jsx|py|rs|java|kt|cs|cpp|hpp|rb|php|swift|vue|svelte|css|scss|json|ya?ml|toml|sql|sh|ps1|gradle|csproj)\b/i;
const CODE_PATH = { test: (t: string) => CODE_PATH_DIR.test(t) || CODE_PATH_BARE.test(t) };
const STACK = /\bat\s+[\w.<>$]+\s*\(.*:\d+:\d+\)|Traceback \(most recent call last\)|\b(?:TypeError|ReferenceError|SyntaxError|NullPointerException|Exception in thread)\b|error TS\d{3,5}|panicked at|npm ERR!/;
const CODE_ACTION = /(?<![\p{L}\p{N}])(?:corrige|corriger|répare|réparer|débogue|déboguer|debug|refactor\w*|refactorise\w*|implémente\w*|ajoute (?:une|la|le|un) (?:fonctionnalité|fonction|route|page|test|endpoint|bouton|composant)|commit\w*|pull request|PR|merge\w*|fix (?:the |this )?bug|run (?:the )?tests?|lance (?:les|la) tests?|tests? unitaires?|compile\w*|build (?:échoue|casse)|dépôt git|repo(?:sitory)?|npm (?:run|install)|git (?:status|diff|log|push|pull|checkout|rebase))(?![\p{L}\p{N}])/iu;
const WORK_WORD = /\blivrables?\b/i;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Projet explicitement nommé dans le texte (mot entier, nom de 3 caractères minimum). Le plus long nom gagne. */
export function mentionedProject(text: string, projects: IntentProject[]): IntentProject | undefined {
  const t = norm(text);
  return [...projects].filter((p) => norm(p.name).trim().length >= 3).sort((a, b) => b.name.length - a.name.length)
    .find((p) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${esc(norm(p.name).trim())}(?:$|[^\\p{L}\\p{N}])`, "u").test(t));
}

export const looksLikeCode = (text: string) => CODE_PATH.test(text) || STACK.test(text) || CODE_ACTION.test(text);

export function routeIntent(i: IntentInput): IntentDecision {
  const text = i.text ?? ""; const ps = i.projects ?? [];
  const pickProject = (): { projectId?: string; needsProject?: "choose" | "add"; why: string } => {
    if (i.forcedProjectId && ps.some((p) => p.id === i.forcedProjectId)) return { projectId: i.forcedProjectId, why: "projet choisi" };
    const named = mentionedProject(text, ps); if (named) return { projectId: named.id, why: `projet « ${named.name} » cité` };
    if (i.lastProjectId && ps.some((p) => p.id === i.lastProjectId)) return { projectId: i.lastProjectId, why: "dernier projet utilisé" };
    if (ps.length === 1) return { projectId: ps[0].id, why: "seul projet" };
    return { needsProject: ps.length ? "choose" : "add", why: ps.length ? "plusieurs projets : à choisir" : "aucun projet enregistré" };
  };
  const code = (forced: boolean, reason: string): IntentDecision => { const p = pickProject(); return { mode: "code", forced, projectId: p.projectId, needsProject: p.needsProject, reason: `${reason} · ${p.why}` }; };
  if (i.forcedMode === "code") return code(true, "Code choisi");
  if (i.forcedMode === "work") return { mode: "work", forced: true, reason: "Work choisi" };
  if (i.forcedMode === "chat") return { mode: "chat", forced: true, reason: "Chat choisi" };
  const named = mentionedProject(text, ps);
  if (named) return code(false, "projet cité");
  if (CODE_PATH.test(text) || STACK.test(text)) return code(false, "fichier de code ou erreur détectés");
  if (CODE_ACTION.test(text) && !i.hasDocuments) return code(false, "demande sur du code");
  if (i.hasDocuments) return { mode: "work", forced: false, reason: "document joint" };
  if (WORK_WORD.test(text)) return { mode: "work", forced: false, reason: "livrable demandé" };
  return { mode: "chat", forced: false, reason: "question ou rédaction" };
}

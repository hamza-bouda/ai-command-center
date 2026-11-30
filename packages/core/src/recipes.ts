import type { ExperienceMode } from "./policies.js";

export interface RecipeField { key: string; label: string; placeholder?: string }
export interface Recipe {
  id: string; title: string; description: string; category: string; mode: ExperienceMode;
  /** Consigne ; `{{clé}}` est remplacé par la valeur saisie. */
  prompt: string; fields?: RecipeField[];
  /** Ce qu'il faut avant d'envoyer : un document joint, ou un projet (mode Code). */
  needs?: "document" | "project"; custom?: boolean;
}
export const CUSTOM_CATEGORY = "Mes recettes";
export const RECIPE_MAX_CUSTOM = 30;

export const BUILTIN_RECIPES: Recipe[] = [
  { id: "summarize-doc", title: "Résumer un document", description: "L'essentiel d'un PDF ou d'un Word, avec les points d'action.", category: "Documents", mode: "work", needs: "document", prompt: "Résume le document joint : l'essentiel en 5 points, les décisions à prendre et les actions à mener, avec le nom de la personne ou de l'équipe concernée quand il est cité." },
  { id: "extract-table", title: "Extraire un tableau", description: "Transforme les données d'un document en fichier Excel.", category: "Documents", mode: "work", needs: "document", prompt: "Extrais les données chiffrées du document joint et livre-les dans un fichier Excel propre (un onglet par tableau, en-têtes clairs)." },
  { id: "report", title: "Rapport structuré", description: "Un rapport professionnel prêt à envoyer.", category: "Documents", mode: "work", fields: [{ key: "sujet", label: "Sujet du rapport", placeholder: "ex. bilan du trimestre" }], prompt: "Prépare un rapport structuré (résumé, analyse, recommandations) sur : {{sujet}}. Livre-le en fichier Word." },
  { id: "presentation", title: "Préparer une présentation", description: "Un plan de diapositives et un fichier PowerPoint.", category: "Documents", mode: "work", fields: [{ key: "sujet", label: "Sujet", placeholder: "ex. lancement du produit" }, { key: "public", label: "Public", placeholder: "ex. direction, 10 minutes" }], prompt: "Prépare une présentation sur : {{sujet}}. Public et durée : {{public}}. Livre un fichier PowerPoint clair, une idée par diapositive." },
  { id: "write-mail", title: "Rédiger un e-mail", description: "Un message clair, au bon ton.", category: "Écrire", mode: "chat", fields: [{ key: "objet", label: "De quoi s'agit-il ?", placeholder: "ex. relancer un client sur une facture" }, { key: "ton", label: "Ton", placeholder: "ex. courtois et ferme" }], prompt: "Rédige un e-mail : {{objet}}. Ton : {{ton}}. Propose un objet et un corps de message courts." },
  { id: "rewrite", title: "Améliorer un texte", description: "Plus clair, plus court, sans fautes.", category: "Écrire", mode: "chat", fields: [{ key: "texte", label: "Texte à améliorer" }], prompt: "Corrige et améliore ce texte (clarté, concision, orthographe) sans changer le sens, puis explique en deux lignes ce que tu as modifié :\n\n{{texte}}" },
  { id: "analyze-idea", title: "Analyser une idée", description: "Forces, risques et prochaine étape.", category: "Analyser", mode: "chat", fields: [{ key: "idee", label: "Votre idée", placeholder: "ex. proposer un abonnement mensuel" }], prompt: "Aide-moi à analyser cette idée : {{idee}}. Donne ses forces, ses risques, ce qu'il faut vérifier en premier et une recommandation en une phrase." },
  { id: "learn-quiz", title: "Réviser avec un QCM", description: "Un quiz cliquable avec correction.", category: "Apprendre", mode: "chat", fields: [{ key: "sujet", label: "Sujet à réviser" }], prompt: "Crée un QCM cliquable de 8 questions pour réviser : {{sujet}}. Avec explications pour chaque réponse." },
  { id: "fix-bug", title: "Corriger un bug", description: "Trouve la cause, corrige, vérifie.", category: "Code", mode: "code", needs: "project", fields: [{ key: "bug", label: "Décrivez le bug ou collez l'erreur" }], prompt: "Il y a un bug dans le projet : {{bug}}\nTrouve la cause réelle, corrige-la avec le plus petit changement possible, lance les tests et dis-moi ce qui a changé." },
  { id: "add-feature", title: "Ajouter une fonctionnalité", description: "Plan court, puis implémentation et tests.", category: "Code", mode: "code", needs: "project", fields: [{ key: "feature", label: "Que faut-il ajouter ?" }], prompt: "Ajoute cette fonctionnalité au projet : {{feature}}\nCommence par un plan en 3 à 5 lignes, implémente-la en suivant les conventions du projet, ajoute des tests et lance-les." },
  { id: "security-review", title: "Revue de sécurité", description: "Les failles probables, classées par gravité.", category: "Code", mode: "code", needs: "project", prompt: "Fais une revue de sécurité du projet : secrets en clair, injections, dépendances à risque, droits trop larges. Classe les problèmes par gravité et propose un correctif pour chacun. Ne modifie aucun fichier." },
  { id: "explain-project", title: "Comprendre un projet", description: "Une carte du code pour s'y retrouver.", category: "Code", mode: "code", needs: "project", prompt: "Explique ce projet à quelqu'un qui le découvre : à quoi il sert, comment il est organisé, par où commencer, et les 3 fichiers les plus importants. Ne modifie aucun fichier." },
];

export const fieldKeys = (prompt: string): string[] => [...new Set([...prompt.matchAll(/\{\{\s*([\w-]+)\s*\}\}/g)].map((m) => m[1]))];
/** Remplace les `{{clé}}` par les valeurs saisies ; une valeur vide laisse un repère lisible « [clé] ». */
export function fillRecipe(prompt: string, values: Record<string, string> = {}): string {
  return prompt.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, k: string) => (values[k] ?? "").trim() || `[${k}]`);
}
export const missingFields = (r: Recipe, values: Record<string, string>) => (r.fields ?? []).filter((f) => !(values[f.key] ?? "").trim());

const MODES = ["chat", "work", "code"];
/** Recettes personnelles lues depuis les réglages : tout ce qui est mal formé est ignoré, jamais d'exception. */
export function parseCustomRecipes(raw: unknown): Recipe[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(); const out: Recipe[] = [];
  for (const x of raw) {
    if (!x || typeof x !== "object") continue; const r = x as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id.slice(0, 64) : ""; const title = typeof r.title === "string" ? r.title.trim().slice(0, 80) : ""; const prompt = typeof r.prompt === "string" ? r.prompt.slice(0, 8000) : "";
    if (!id || !title || !prompt.trim() || !MODES.includes(String(r.mode)) || seen.has(id)) continue; seen.add(id);
    out.push({ id, title, description: typeof r.description === "string" ? r.description.slice(0, 200) : "", category: CUSTOM_CATEGORY, mode: r.mode as ExperienceMode, prompt, custom: true, needs: r.mode === "code" ? "project" : undefined });
    if (out.length >= RECIPE_MAX_CUSTOM) break;
  }
  return out;
}
export const recipeCategories = (rs: Recipe[]) => [...new Set(rs.map((r) => r.category))];

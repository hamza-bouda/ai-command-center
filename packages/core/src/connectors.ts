import type { ExperienceMode } from "./policies.js";
import type { McpConfig } from "./extensions.js";

export interface ConnectorInput { key: string; label: string; placeholder?: string; /** Valeur ajoutée aux arguments de la commande. */ asArg: true }
export interface Connector {
  id: string; name: string; description: string; category: "Productivité" | "Développement" | "Web et données";
  /** Nom technique proposé (minuscules, chiffres, - et _). */
  slug: string;
  transport: "stdio" | "http";
  url?: string; command?: string; args?: string[]; inputs?: ConnectorInput[];
  /** Comment l'accès est donné : connexion officielle de l'agent, ou rien. */
  auth: "oauth" | "none";
  /** Modes activés par défaut (le Chat n'est jamais activé d'office : ses outils deviennent disponibles). */
  modes: ExperienceMode[];
  /** Prérequis sur l'ordinateur pour les serveurs locaux. */
  requires?: "Node.js (npx)" | "Python (uv)";
  homepage: string;
}

/** Catalogue de départ. Les adresses distantes viennent de la documentation publique des éditeurs ; le test de connexion confirme qu'elles répondent. */
export const CONNECTORS: Connector[] = [
  { id: "notion", name: "Notion", slug: "notion", description: "Lire et modifier vos pages et bases Notion.", category: "Productivité", transport: "http", url: "https://mcp.notion.com/mcp", auth: "oauth", modes: ["work", "code"], homepage: "https://developers.notion.com/docs/mcp" },
  { id: "linear", name: "Linear", slug: "linear", description: "Consulter et créer des tickets Linear.", category: "Productivité", transport: "http", url: "https://mcp.linear.app/mcp", auth: "oauth", modes: ["work", "code"], homepage: "https://linear.app/docs/mcp" },
  { id: "github", name: "GitHub", slug: "github", description: "Dépôts, issues et pull requests GitHub.", category: "Développement", transport: "http", url: "https://api.githubcopilot.com/mcp/", auth: "oauth", modes: ["code"], homepage: "https://github.com/github/github-mcp-server" },
  { id: "sentry", name: "Sentry", slug: "sentry", description: "Erreurs et traces de production pour les corriger.", category: "Développement", transport: "http", url: "https://mcp.sentry.dev/mcp", auth: "oauth", modes: ["code"], homepage: "https://docs.sentry.io/product/sentry-mcp/" },
  { id: "context7", name: "Context7", slug: "context7", description: "Documentation à jour des bibliothèques, injectée au bon moment.", category: "Développement", transport: "http", url: "https://mcp.context7.com/mcp", auth: "none", modes: ["code"], homepage: "https://github.com/upstash/context7" },
  { id: "playwright", name: "Navigateur (Playwright)", slug: "playwright", description: "Piloter un navigateur : ouvrir des pages, cliquer, vérifier une interface.", category: "Développement", transport: "stdio", command: "npx", args: ["-y", "@playwright/mcp@latest"], auth: "none", modes: ["code"], requires: "Node.js (npx)", homepage: "https://github.com/microsoft/playwright-mcp" },
  { id: "fetch", name: "Lecture de pages web", slug: "fetch", description: "Télécharger une page web et la convertir en texte lisible.", category: "Web et données", transport: "stdio", command: "uvx", args: ["mcp-server-fetch"], auth: "none", modes: ["work", "code"], requires: "Python (uv)", homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/fetch" },
  { id: "memory", name: "Mémoire (graphe)", slug: "memory", description: "Une mémoire persistante sous forme de graphe de connaissances.", category: "Web et données", transport: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-memory"], auth: "none", modes: ["work", "code"], requires: "Node.js (npx)", homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/memory" },
  { id: "filesystem", name: "Dossier partagé", slug: "filesystem", description: "Donner accès à UN dossier de votre choix (lecture et écriture).", category: "Web et données", transport: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem"], inputs: [{ key: "dossier", label: "Dossier à partager", placeholder: "C:\\Users\\vous\\Documents\\Projet", asArg: true }], auth: "none", modes: ["work"], requires: "Node.js (npx)", homepage: "https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem" },
];

export const connectorById = (id: string) => CONNECTORS.find((c) => c.id === id);
export const missingInputs = (c: Connector, values: Record<string, string>) => (c.inputs ?? []).filter((i) => !(values[i.key] ?? "").trim());

/** Configuration MCP prête à être enregistrée ; ne contient jamais de secret (l'accès passe par la connexion officielle de l'agent). */
export function toMcpConfig(c: Connector, values: Record<string, string> = {}): McpConfig {
  const miss = missingInputs(c, values); if (miss.length) throw new Error(`Champ requis : ${miss.map((m) => m.label).join(", ")}.`);
  if (c.transport === "http") return { transport: "http", url: c.url };
  const extra = (c.inputs ?? []).map((i) => values[i.key].trim());
  if (extra.some((v) => v.startsWith("-"))) throw new Error("Une valeur ne peut pas commencer par « - » (elle serait prise pour une option).");
  return { transport: "stdio", command: c.command, args: [...(c.args ?? []), ...extra] };
}
/** Connecteurs non encore ajoutés (comparaison sur le nom technique). */
export const availableConnectors = (existingNames: string[]) => { const have = new Set(existingNames.map((n) => n.toLowerCase())); return CONNECTORS.map((c) => ({ ...c, added: have.has(c.slug) })); };

import { describe, it, expect } from "vitest";
import { suggestTeam, teamHint, TEAM_MAX_ROLES } from "../src/team.js";
import { AGENT_TEMPLATES } from "../src/templates.js";

describe("suggestTeam", () => {
  it.each(["Corrige le bug du bouton", "Ajoute une route /health", "Renomme cette variable", "Explique ce module", "", "Ajoute un champ au formulaire et corrige le css"])("pas d'équipe pour une petite demande : %s", (t) => expect(suggestTeam(t).suggest).toBe(false));
  it("grande refonte multi-domaines : équipe avec architecte, QA et reviewer", () => {
    const s = suggestTeam("Refonte complète de l'application : nouvelle API, schéma de base de données, nouvelle interface, sécurité des tokens, avec des tests."); expect(s.suggest).toBe(true);
    const k = s.roles.map((r) => r.key); expect(k[0]).toBe("architect"); expect(k).toContain("database"); expect(k).toContain("backend"); expect(k).toContain("frontend"); expect(k).toContain("qa"); expect(k[k.length - 1]).toBe("reviewer"); expect(s.roles.length).toBeLessThanOrEqual(TEAM_MAX_ROLES);
  });
  it("liste de points + demande détaillée", () => {
    const t = "Voici ce qu'il faut faire :\n- ajouter l'export CSV\n- ajouter un écran de réglages\n- écrire les tests\n- mettre à jour la documentation\n" + "Détail. ".repeat(50); const s = suggestTeam(t);
    expect(s.suggest).toBe(true); expect(s.reasons.join(" ")).toContain("4 points"); expect(s.roles.map((r) => r.key)).toContain("docs");
  });
  it("sans domaine technique clair : un développeur full-stack est ajouté", () => { const s = suggestTeam("Nouvelle application de bout en bout, de zéro, en plusieurs phases : phase 1 puis ensuite phase 2."); expect(s.suggest).toBe(true); expect(s.roles.map((r) => r.key)).toContain("fullstack"); });
  it("accents et casse indifférents", () => expect(suggestTeam("REFONTE de la BASE DE DONNÉES, de l'API et de l'INTERFACE").suggest).toBe(true));
  it("tous les rôles proposés existent dans les modèles d'agents", () => {
    const keys = new Set(AGENT_TEMPLATES.map((t) => t.key)); const s = suggestTeam("Refonte complète : API, base de données, interface, sécurité, tests, documentation, déploiement docker.");
    for (const r of s.roles) expect(keys.has(r.key), r.key).toBe(true);
    expect(s.roles).toHaveLength(TEAM_MAX_ROLES); expect(s.roles[0].key).toBe("architect"); expect(s.roles[s.roles.length - 1].key).toBe("reviewer"); expect(s.roles.map((r) => r.key)).toContain("qa");
  });
  it("teamHint : vide sans suggestion, sinon liste les rôles", () => { expect(teamHint(suggestTeam("Salut"))).toBe(""); expect(teamHint(suggestTeam("Refonte complète de l'API, de la base de données et de l'interface"))).toContain("architect"); });
});

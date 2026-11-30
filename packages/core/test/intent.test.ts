import { describe, it, expect } from "vitest";
import { routeIntent, mentionedProject } from "../src/intent.js";

const P = [{ id: "a", name: "Jarvis" }, { id: "b", name: "Site Vitrine" }];
const r = (text: string, o: any = {}) => routeIntent({ text, projects: P, ...o });

describe("routeIntent", () => {
  const chat = ["Explique-moi la photosynthèse", "Rédige un mail de relance", "Aide-moi à analyser cette idée", "Explique-moi Node.js simplement", "Quelle est la différence entre Next.js et Vue.js ?", "Traduis ce texte en anglais", "Explique ce code : for (let i=0;i<3;i++) {}"];
  it.each(chat)("Chat : %s", (t) => expect(r(t).mode).toBe("chat"));
  const code = ["Corrige le bug dans src/app/page.tsx", "Il y a une erreur : TypeError: x is undefined", "Que fait package.json ?", "Fais un commit de mes changements", "Refactorise le module de paiement", "at foo (C:/x/a.js:10:5) plante", "Lance les tests unitaires", "run the tests please"];
  it.each(code)("Code : %s", (t) => expect(r(t).mode).toBe("code"));
  it("projet cité → Code avec ce projet", () => { const d = r("Ajoute un bouton dans Site Vitrine"); expect(d.mode).toBe("code"); expect(d.projectId).toBe("b"); });
  it("nom de projet insensible aux accents et à la casse, mot entier", () => { expect(mentionedProject("parle de jarvis", P)?.id).toBe("a"); expect(mentionedProject("jarvisation", P)).toBeUndefined(); });
  it("document joint → Work", () => expect(r("Résume ceci", { hasDocuments: true }).mode).toBe("work"));
  it("images seules → Chat", () => expect(r("Que vois-tu ?", { hasImages: true }).mode).toBe("chat"));
  it("« livrable » → Work", () => expect(r("Prépare un livrable pour le client").mode).toBe("work"));
  it("document + demande de code ambiguë → Work, mais un chemin de code gagne", () => { expect(r("Corrige les fautes", { hasDocuments: true }).mode).toBe("work"); expect(r("Regarde src/a.ts", { hasDocuments: true }).mode).toBe("code"); });
  it("projet : dernier utilisé, sinon seul, sinon choix, sinon ajout", () => {
    expect(r("Corrige le bug", { lastProjectId: "b" }).projectId).toBe("b");
    expect(routeIntent({ text: "Corrige le bug", projects: [P[0]] }).projectId).toBe("a");
    expect(r("Corrige le bug").needsProject).toBe("choose");
    expect(routeIntent({ text: "Corrige le bug", projects: [] }).needsProject).toBe("add");
    expect(r("Corrige le bug", { lastProjectId: "inconnu" }).needsProject).toBe("choose");
  });
  it("mode forcé toujours respecté, projet forcé valide seulement", () => {
    expect(r("Corrige le bug", { forcedMode: "chat" })).toMatchObject({ mode: "chat", forced: true });
    expect(r("Bonjour", { forcedMode: "work" }).mode).toBe("work");
    expect(r("Bonjour", { forcedMode: "code", forcedProjectId: "b" })).toMatchObject({ mode: "code", projectId: "b" });
    expect(r("Bonjour", { forcedMode: "code", forcedProjectId: "zzz" }).needsProject).toBe("choose");
  });
  it("texte vide → Chat", () => expect(r("").mode).toBe("chat"));
});

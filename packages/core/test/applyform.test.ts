import { describe, it, expect } from "vitest";
import { openDb } from "../src/db.js";
import { BANK, pickOption, ApplicantStore, COLLECT_SCRIPT, fillScript, planFill, suggestApplicant, FormField, Applicant } from "../src/applyform.js";

const info: Applicant = { firstName: "Ana", lastName: "Martin", email: "ana@exemple.fr", phone: "0600000000", linkedin: "https://www.linkedin.com/in/ana", github: "", city: "Lille", school: "EILCO" };
let n = 0; const f = (o: Partial<FormField>): FormField => ({ id: "acc" + ++n, tag: "input", type: "text", name: "", label: "", autocomplete: "", required: false, filled: false, options: [], ...o });

describe("remplissage", () => {
  it("reconnaît les champs courants et joint le CV au bon endroit", () => {
    const cv = f({ type: "file", label: "Resume/CV" }); const letter = f({ type: "file", label: "Cover Letter" });
    const p = planFill([f({ label: "First Name *" }), f({ label: "Nom", name: "last" }), f({ label: "Full name" }), f({ type: "email", label: "Courriel" }), f({ label: "Phone" }), f({ label: "LinkedIn Profile" }), f({ label: "Ville" }), letter, cv], info, {});
    expect(p.fill.map((x) => x.value)).toEqual(["Ana", "Martin", "Ana Martin", "ana@exemple.fr", "0600000000", "https://www.linkedin.com/in/ana", "Lille"]);
    expect(p.file!.id).toBe(cv.id); expect(p.ask).toEqual([]);
  });
  it("choisit la zone de dépôt du CV, pas celle de « postuler avec un CV » (composant web sans libellé)", () => {
    const quick = f({ type: "file", label: "Choisissez un fichier ou déposez-le ici", name: "spl-dropzone-file-input-2 apply-with-resume-container" }); const cv = f({ type: "file", label: "Choisissez un fichier ou déposez-le ici", name: "spl-dropzone-file-input-1 resume-upload" });
    expect(planFill([quick, cv], info, {}).file!.id).toBe(cv.id);
  });
  it("réutilise les réponses types données une fois au départ, même pour le salaire ou le visa, mais jamais pour un consentement ou la diversité", () => {
    const bank = { start: "Septembre 2027", salary: "Selon la grille légale", sponsorship: "Non", authorization: "Oui", source: "Site de l'entreprise", motivation: "Je cherche un stage en data." };
    const visa = f({ tag: "select", type: "select", label: "Would you require visa sponsorship?*", required: true, options: ["Yes", "No"] });
    const work = f({ tag: "select", type: "select", label: "Are you legally authorized to work in France?", options: ["Oui", "Non", "Autre"] });
    const p = planFill([f({ label: "When can you start?", required: true }), f({ label: "What are your salary expectations?", required: true }), visa, work, f({ label: "Where did you see or hear about this job?*", required: true }), f({ tag: "textarea", type: "textarea", label: "Why do you want to join us?", required: true }),
      f({ type: "checkbox", label: "I agree to the privacy policy", required: true }), f({ tag: "select", type: "select", label: "Gender", options: ["Female", "Male"] }), f({ label: "Date of birth", required: true })], info, {}, bank);
    expect(p.fill.map((x) => x.value)).toEqual(["Septembre 2027", "Selon la grille légale", "No", "Oui", "Site de l'entreprise", "Je cherche un stage en data."]);
    expect(p.ask.map((q) => q.label)).toEqual(["I agree to the privacy policy", "Gender", "Date of birth"]);
  });
  it("sans réponse type, ou si la liste n'a pas l'option, la question est posée à l'utilisateur", () => {
    const visa = f({ tag: "select", type: "select", label: "Visa sponsorship needed?", required: true, options: ["Maybe later", "Contact me"] });
    expect(planFill([f({ label: "Salary expectations", required: true }), visa], info, {}, { sponsorship: "Non" }).ask.map((q) => q.label)).toEqual(["Salary expectations", "Visa sponsorship needed?"]);
  });
  it("choisit « Lille, France » parmi des villes voisines, mais refuse une correspondance ambiguë", () => {
    const lille = ["Lillestrøm, Norway", "Lille, France", "Lillehammer, Norway", "Lille, Antwerpen, Belgium"]; expect(pickOption(lille, "Lille")).toBeUndefined(); expect(pickOption(lille, "Lille", "France")).toBe("Lille, France");
    expect(pickOption(["Paris, France", "Paris, Texas, United States"], "Paris", "France")).toBe("Paris, France");
    expect(pickOption(["Lille, France", "Lille, Belgium"], "Lille")).toBeUndefined();
  });
  it("enregistre uniquement les réponses types connues", () => {
    const store = new ApplicantStore(openDb(":memory:"), () => ""); const saved = store.saveBank({ salary: "  1200 €\r", gender: "x", start: "", motivation: "ok" });
    expect(saved).toEqual({ salary: "1200 €", motivation: "ok" }); expect(store.bank()).toEqual(saved); expect(BANK.map((b) => b.id)).toContain("salary");
  });
  it("ne remplit jamais le consentement, le salaire ou une question de diversité, même avec une réponse mémorisée", () => {
    const p = planFill([f({ type: "checkbox", label: "J'accepte la politique de confidentialité", required: true }), f({ label: "Prétentions salariales", required: true }), f({ tag: "select", type: "select", label: "Gender", options: ["Female", "Male"] }), f({ label: "Do you require visa sponsorship?", required: true })], info, { "pretentions salariales": "2000", gender: "Male" });
    expect(p.fill).toEqual([]); expect(p.ask).toHaveLength(4); expect(p.ask.every((q) => q.sensitive)).toBe(true); expect(p.ask[0]!.manual).toBe(true);
  });
  it("demande l'inconnu obligatoire, ignore le facultatif, réutilise une réponse retenue", () => {
    const fields = [f({ label: "Comment avez-vous connu ce poste ?", required: true }), f({ label: "Pseudo" }), f({ label: "Déjà rempli", filled: true, required: true })];
    expect(planFill(fields, info, {}).ask.map((q) => q.label)).toEqual(["Comment avez-vous connu ce poste ?"]);
    expect(planFill(fields, info, { "comment avez-vous connu ce poste ?": "Site de l'entreprise" }).fill[0]!.value).toBe("Site de l'entreprise");
  });
  it("laisse les listes personnalisées à l'utilisateur", () => {
    const p = planFill([f({ label: "Location (City)*", combo: true, required: true })], info, {});
    expect(p.fill).toEqual([]); expect(p.ask[0]!.manual).toBe(true);
  });
  it("une liste n'est remplie que si la valeur est une option", () => {
    const sel = f({ tag: "select", type: "select", label: "Ville", options: ["Paris", "Lyon"], required: true });
    expect(planFill([sel], info, {}).fill).toEqual([]); expect(planFill([sel], { ...info, city: "lyon" }, {}).fill).toHaveLength(1);
  });
  it("les scripts de page ne cliquent ni n'envoient rien", () => {
    for (const s of [COLLECT_SCRIPT, fillScript([{ id: "acc1", value: "x" }])]) { expect(() => new Function("return " + s)).not.toThrow(); expect(s).not.toMatch(/\.click\s*\(|\.submit\s*\(|requestSubmit|KeyboardEvent/); }
  });
  it("propose les informations du CV et ne mémorise pas une réponse sensible", () => {
    const cv = "Ana MARTIN\nTél. +33 6 12 34 56 78\nana@exemple.fr\nlinkedin.com/in/ana-martin\ngithub.com/ana";
    expect(suggestApplicant(cv)).toEqual({ firstName: "Ana", lastName: "MARTIN", email: "ana@exemple.fr", phone: "+33 6 12 34 56 78", linkedin: "https://www.linkedin.com/in/ana-martin", github: "https://github.com/ana" });
    const store = new ApplicantStore(openDb(":memory:"), () => cv);
    expect(store.confirmed()).toBe(false); store.save({ city: "Lille" }); expect(store.info()).toMatchObject({ city: "Lille", email: "ana@exemple.fr" });
    expect(store.remember("Prétentions salariales", "2000")).toBe(false); expect(store.remember("Source", "Site")).toBe(true); expect(Object.keys(store.answers())).toEqual(["source"]);
  });
});

import { describe, it, expect, beforeEach } from "vitest";
import { openDb, DB } from "../src/db.js";
import { Jobs } from "../src/jobs.js";
import { detectCompany, fetchInternships, resolveApplyUrl, smartRecruitersForm, inFrance, isInternship } from "../src/jobsources.js";
import { htmlToText } from "../src/jobtext.js";

describe("détection et filtres", () => {
  it("reconnaît les quatre plateformes et refuse le reste", () => {
    expect(detectCompany("https://job-boards.greenhouse.io/dataiku/jobs/1")).toEqual({ platform: "greenhouse", token: "dataiku" });
    expect(detectCompany("https://jobs.lever.co/swile")).toEqual({ platform: "lever", token: "swile" });
    expect(detectCompany("https://jobs.ashbyhq.com/alan")).toEqual({ platform: "ashby", token: "alan" });
    expect(detectCompany("https://careers.smartrecruiters.com/Ubisoft2")).toEqual({ platform: "smartrecruiters", token: "Ubisoft2" });
    for (const u of ["https://www.linkedin.com/company/x", "http://jobs.lever.co/swile", "https://jobs.lever.co.pirate.example/x", "https://jobs.lever.co/", "texte"]) expect(detectCompany(u), u).toBeNull();
  });
  it("une étiquette de stage ne suffit pas pour un poste confirmé", () => {
    expect(isInternship("LEAD IA (SENIOR)", "internship permanent")).toBe(false); expect(isInternship("Assistant data", "Intern")).toBe(true); expect(isInternship("Stage - assistant Product Manager")).toBe(true);
  });
  it("garde la France et les lieux inconnus", () => {
    expect(inFrance("France, Paris")).toBe(true); expect(inFrance("")).toBe(true); expect(inFrance("New York")).toBe(false); expect(inFrance("Paris, Texas", "us")).toBe(false);
  });
  it("rend le HTML en texte, sans script", () => {
    expect(htmlToText("&lt;p&gt;Bonjour &amp;amp; bienvenue&lt;/p&gt;&lt;script&gt;x()&lt;/script&gt;&lt;ul&gt;&lt;li&gt;SQL&lt;/li&gt;&lt;/ul&gt;", true)).toBe("Bonjour & bienvenue\n\n• SQL");
  });
});

const GH = { jobs: [
  { title: "Data Intern", location: { name: "France, Paris" }, absolute_url: "https://job-boards.greenhouse.io/acme/jobs/1", content: "&lt;p&gt;Python&lt;/p&gt;" },
  { title: "Data Intern", location: { name: "Boston" }, absolute_url: "https://job-boards.greenhouse.io/acme/jobs/2", content: "" },
  { title: "Senior Engineer", location: { name: "Paris" }, absolute_url: "https://job-boards.greenhouse.io/acme/jobs/3", content: "" },
] };

describe("collecte", () => {
  it("lit le détail SmartRecruiters des seules nouvelles offres", async () => {
    const calls: string[] = [];
    const get = async (u: string) => { calls.push(u); return u.includes("?") ? { content: [{ id: "1", name: "Stage IA", location: { city: "Lyon" } }, { id: "2", name: "Stage Data", location: { city: "Lille" } }, { id: "../x", name: "Stage piège" }] } : { applyUrl: "https://jobs.smartrecruiters.com/a/2?oga=true", jobAd: { sections: { jobDescription: { title: "Poste", text: "<p>SQL</p>" } } } }; };
    const r = await fetchInternships({ platform: "smartrecruiters", token: "Acme" }, get, (u) => u.endsWith("/1"));
    expect(r.map((x) => x.title)).toEqual(["Stage Data"]); expect(r[0]!.text).toBe("Poste\nSQL"); expect(calls).toHaveLength(2);
  });

  let db: DB; let jobs: Jobs; let pages: any;
  beforeEach(() => { db = openDb(":memory:"); pages = GH; jobs = new Jobs(db, "unused", async () => "", async (u) => { if (u.includes("/panne/")) throw new Error("La plateforme a répondu 500."); return pages; }); });
  it("ajoute les stages une seule fois et note les erreurs par entreprise", async () => {
    jobs.addCompany("https://job-boards.greenhouse.io/acme", "Acme"); jobs.addCompany("https://job-boards.greenhouse.io/panne");
    expect(() => jobs.addCompany("https://job-boards.greenhouse.io/acme")).toThrow(/déjà/);
    expect(await jobs.collect()).toMatchObject({ added: 1, errors: 1 });
    expect(await jobs.collect()).toMatchObject({ added: 0 });
    expect(jobs.list()[0]).toMatchObject({ title: "Data Intern", company: "Acme", source: "Greenhouse", text: "Python", manualOnly: false });
    expect(jobs.companies().find((c) => c.token === "panne")!.lastError).toMatch(/500/);
  });
  it("ne relance la collecte qu'une fois par jour", async () => {
    expect(jobs.collectDue()).toBe(false); // aucune entreprise suivie
    jobs.addCompany("https://job-boards.greenhouse.io/acme"); expect(jobs.collectDue()).toBe(true);
    await jobs.collect(); expect(jobs.collectDue()).toBe(false);
    expect(jobs.collectDue(Date.now() + 25 * 3600_000)).toBe(true);
  });
});

describe("formulaire SmartRecruiters", () => {
  const uuid = "af62c437-7253-4c2d-93f1-44405544d41b";
  it("construit l'adresse du formulaire depuis l'identifiant public, jamais depuis une valeur douteuse", () => {
    expect(smartRecruitersForm("Devoteam", uuid)).toBe(`https://jobs.smartrecruiters.com/oneclick-ui/company/Devoteam/publication/${uuid}?dcr_ci=Devoteam`);
    expect(smartRecruitersForm("Devoteam", "../x")).toBe(""); expect(smartRecruitersForm("a/b", uuid)).toBe(""); expect(smartRecruitersForm("Devoteam", undefined)).toBe("");
  });
  it("retrouve le formulaire d'une offre déjà collectée, et laisse les autres sites tranquilles", async () => {
    const asked: string[] = []; const get = async (u: string) => { asked.push(u); return { uuid }; };
    expect(await resolveApplyUrl("https://jobs.smartrecruiters.com/Devoteam/744000164787289-stage-x", get)).toContain("/oneclick-ui/company/Devoteam/publication/" + uuid);
    expect(asked).toEqual(["https://api.smartrecruiters.com/v1/companies/Devoteam/postings/744000164787289"]);
    expect(await resolveApplyUrl("https://job-boards.greenhouse.io/dataiku/jobs/1", get)).toBeNull(); expect(asked).toHaveLength(1);
    expect(await resolveApplyUrl("https://jobs.smartrecruiters.com/oneclick-ui/company/Devoteam/publication/" + uuid, get)).toBeNull();
    expect(await resolveApplyUrl("https://jobs.smartrecruiters.com/Devoteam/1", async () => { throw new Error("réseau"); })).toBeNull();
  });
});

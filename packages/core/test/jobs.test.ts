import { describe, it, expect, beforeEach } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, DB } from "../src/db.js";
import { Jobs, EMPTY_PROFILE, canonicalUrl, isBlockedSite, isOfferLink, offersFromEmail, parseEml, scoreOffer, suggestFromCv } from "../src/jobs.js";

let db: DB; let jobs: Jobs; let dir: string;
beforeEach(() => { db = openDb(":memory:"); dir = mkdtempSync(join(tmpdir(), "acc-jobs-")); jobs = new Jobs(db, join(dir, "store"), async () => "Stage PFE de 6 mois | Disponible le 1er mars 2027. Python, SQL, ETL, data engineering."); });

const profile = { ...EMPTY_PROFILE, keywords: ["data engineer", "python", "ETL"], locations: ["Lille"], excludes: ["commercial"] };

describe("sites bloqués", () => {
  it("reconnaît LinkedIn, Indeed et Glassdoor, sous-domaines compris", () => {
    for (const u of ["https://www.linkedin.com/jobs/view/1", "https://fr.indeed.com/viewjob?jk=a", "https://www.glassdoor.co.uk/x", "https://lnkd.in/abc", "http://LinkedIn.com./x"]) expect(isBlockedSite(u), u).toBe(true);
    for (const u of ["https://indeed.exemple.fr/x", "https://notlinkedin.com/x", "https://exemple.fr/?u=https://linkedin.com", "pas une adresse", "javascript:alert(1)"]) expect(isBlockedSite(u), u).toBe(false);
  });
});

describe("dédoublonnage", () => {
  it("ignore les paramètres de suivi", () => {
    expect(canonicalUrl("https://www.linkedin.com/comm/jobs/view/4012345678/?trackingId=x")).toBe("linkedin:4012345678");
    expect(canonicalUrl("https://www.linkedin.com/jobs/view/data-intern-at-acme-4012345678")).toBe("linkedin:4012345678");
    expect(canonicalUrl("https://fr.indeed.com/rc/clk?jk=abc123&from=email")).toBe("indeed:abc123");
    expect(canonicalUrl("https://www.acme.fr/jobs/42/?utm_source=a&lang=fr")).toBe(canonicalUrl("https://acme.fr/jobs/42?lang=fr&utm_campaign=b"));
  });
  it("n'ajoute pas deux fois la même offre, même vue sur deux sites", () => {
    const o = { title: "Stage Data Engineer H/F", company: "Acme", location: "Lille" };
    expect(jobs.add({ ...o, url: "https://fr.indeed.com/viewjob?jk=1" }).added).toBe(true);
    expect(jobs.add({ ...o, url: "https://fr.indeed.com/viewjob?jk=1&from=x" }).added).toBe(false);
    expect(jobs.add({ ...o, title: "Stage Data Engineer", url: "https://www.hellowork.com/fr-fr/emplois/99.html" }).added).toBe(false);
    expect(jobs.add({ ...o, location: "Lyon" }).added).toBe(true);
    expect(jobs.list()).toHaveLength(2);
  });
  it("refuse un titre vide et une adresse qui n'est pas web", () => {
    expect(() => jobs.add({ title: " " })).toThrow();
    expect(() => jobs.add({ title: "Stage", url: "file:///c:/x" })).toThrow();
  });
});

describe("tri local", () => {
  it("classe selon le profil et écarte les mots exclus et les non-stages", () => {
    const good = scoreOffer(profile, { title: "Stage Data Engineer", text: "Python et ETL", location: "Lille" });
    const weak = scoreOffer(profile, { title: "Stage assistant", text: "un peu de python" });
    expect(good.score!).toBeGreaterThan(weak.score!);
    expect(scoreOffer(profile, { title: "Stage commercial" }).excluded).toBe(true);
    expect(scoreOffer(profile, { title: "Alternance Data Engineer" }).excluded).toBe(true);
    expect(scoreOffer(EMPTY_PROFILE, { title: "Stage" }).score).toBeNull();
  });
  it("fait descendre une offre qui commence avant la date recherchée", () => {
    const p = { ...profile, startDate: "mars 2027" };
    const old = scoreOffer(p, { title: "Stage Data Engineer Mars 2026" }); const ok = scoreOffer(p, { title: "Data Engineer Internship March 2027" });
    expect(old.score!).toBeLessThan(ok.score!); expect(old.reasons).toContain("Début annoncé avant la date recherchée");
    expect(scoreOffer(profile, { title: "Stage python janvier 2026" }, new Date(2026, 11, 1)).reasons.join()).toMatch(/avant la date/);
  });
  it("un mot-clé ne compte que comme mot entier", () => {
    expect(scoreOffer({ ...EMPTY_PROFILE, keywords: ["IA"] }, { title: "Stage social media" }).score).toBe(10);
  });
  it("changer le profil re-trie les offres déjà importées", () => {
    jobs.add({ title: "Stage marketing" }); jobs.add({ title: "Stage python" });
    jobs.saveProfile({ keywords: ["python"] }); expect(jobs.list()[0]!.title).toBe("Stage python");
    jobs.saveProfile({ keywords: ["marketing"] }); expect(jobs.list()[0]!.title).toBe("Stage marketing");
  });
});

const eml = [
  "Subject: =?utf-8?B?Tm91dmVsbGVzIG9mZnJlcw==?=", "MIME-Version: 1.0", 'Content-Type: multipart/alternative; boundary="b1"', "",
  "--b1", "Content-Type: text/plain; charset=utf-8", "", "texte", "--b1", "Content-Type: text/html; charset=utf-8", "Content-Transfer-Encoding: quoted-printable", "",
  '<a href=3D"https://www.linkedin.com/comm/jobs/view/4000000001?trk=3Da"><div>Stage Data =C3=A9nergie</div><div>Acme =C2=B7 Lille</div></a>',
  '<a href=3D"https://www.linkedin.com/comm/jobs/view/4000000001?trk=3Db">Voir l\'offre</a>',
  '<a href=3D"https://www.linkedin.com/comm/psettings/unsubscribe">Se d=C3=A9sabonner</a>',
  '<a href=3D"https://pirate.example/jobs/view/1">Stage pi=C3=A8ge</a>', "--b1--", "",
].join("\r\n");

describe("e-mails d'alerte", () => {
  it("décode le MIME et ne garde que les liens d'offres des sites connus", () => {
    const m = parseEml(eml); expect(m.subject).toBe("Nouvelles offres");
    expect(offersFromEmail(m.html)).toEqual([expect.objectContaining({ title: "Stage Data énergie", company: "Acme", location: "Lille" })]);
    expect(isOfferLink("https://pirate.example/jobs/view/1")).toBe(false);
  });
  it("importe un fichier, compte les doublons et explique les refus", () => {
    const a = join(dir, "a.eml"); writeFileSync(a, eml); const b = join(dir, "b.txt"); writeFileSync(b, "x");
    expect(jobs.importEml([a, b])).toMatchObject({ added: 1, duplicates: 0, skipped: [expect.objectContaining({ name: "b.txt" })] });
    expect(jobs.importEml([a])).toMatchObject({ added: 0, duplicates: 1 });
    expect(jobs.list()[0]).toMatchObject({ source: "LinkedIn", manualOnly: true, status: "new" });
  });
});

describe("suivi et CV", () => {
  it("date la candidature et refuse un état inconnu", () => {
    const { id } = jobs.add({ title: "Stage" });
    jobs.setStatus(id, "applied"); expect(jobs.list()[0]!.appliedAt).toBeTruthy();
    jobs.setStatus(id, "kept"); expect(jobs.list()[0]!.appliedAt).toBeNull();
    expect(() => jobs.setStatus(id, "sent" as any)).toThrow();
    expect(() => jobs.setStatus("absent", "kept")).toThrow();
  });
  it("propose mots-clés, date et durée à partir du CV", () => {
    expect(suggestFromCv("Stage PFE de 6 mois. Disponible début mars 2027. Python, SQL, ETL.")).toMatchObject({ keywords: expect.arrayContaining(["python", "SQL", "ETL"]), startDate: "mars 2027", durationMonths: 6 });
  });
  it("copie le CV et signale un PDF sans texte", async () => {
    const cv = join(dir, "cv.pdf"); writeFileSync(cv, "%PDF-1.4");
    expect((await jobs.setCv(cv)).profile).toMatchObject({ cvName: "cv.pdf", cvReadable: true });
    const blind = new Jobs(db, join(dir, "store"), async () => { throw new Error("Aucun texte extrait : scan."); });
    const r = await blind.setCv(cv); expect(r.profile.cvReadable).toBe(false); expect(r.warning).toMatch(/lire vide/);
    await expect(jobs.setCv(join(dir, "x.exe"))).rejects.toThrow();
  });
});

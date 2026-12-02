import { describe, it, expect } from "vitest";
import { openDb } from "../src/db.js";
import { Jobs } from "../src/jobs.js";
import { checkOffer, type Probe } from "../src/liveness.js";
import { companyDomain } from "../src/companies.js";

const probe = (map: Record<string, { status: number; text?: string; json?: any }>): Probe & { asked: string[] } => { const asked: string[] = []; const f: any = async (u: string) => { asked.push(u); const r = map[u]; if (!r) throw new Error("réseau"); return { status: r.status, text: r.text ?? "", json: r.json }; }; f.asked = asked; return f; };
const U = "aaaaaaaa-1111-2222-3333-444444444444";

describe("l'offre existe-t-elle encore ?", () => {
  it("Greenhouse, Lever, SmartRecruiters : 404 = fermée, 200 = ouverte, erreur = inconnue", async () => {
    const p = probe({ "https://boards-api.greenhouse.io/v1/boards/acme/jobs/123456": { status: 404 }, [`https://api.lever.co/v0/postings/acme/${U}`]: { status: 200 }, "https://api.smartrecruiters.com/v1/companies/Acme/postings/744000164787289": { status: 200, json: { active: false } } });
    expect(await checkOffer("https://job-boards.greenhouse.io/acme/jobs/123456", p)).toBe("closed");
    expect(await checkOffer(`https://jobs.lever.co/acme/${U}/apply`, p)).toBe("open");
    expect(await checkOffer("https://jobs.smartrecruiters.com/Acme/744000164787289-stage-x", p)).toBe("closed");
    expect(await checkOffer("https://job-boards.greenhouse.io/acme/jobs/999999", p)).toBe("unknown");
  });
  it("Ashby : absente de la liste publique = fermée, une seule requête par entreprise", async () => {
    const p = probe({ "https://api.ashbyhq.com/posting-api/job-board/acme": { status: 200, json: { jobs: [{ id: U }] } } }); const cache = new Map();
    expect(await checkOffer(`https://jobs.ashbyhq.com/acme/${U}/application`, p, cache)).toBe("open");
    expect(await checkOffer("https://jobs.ashbyhq.com/acme/bbbbbbbb-1111-2222-3333-444444444444", p, cache)).toBe("closed"); expect(p.asked).toHaveLength(1);
  });
  it("autre site : 404, 410 ou page courte « n'est plus valable » = fermée ; une longue page d'offre reste ouverte ; LinkedIn et adresses locales jamais lues", async () => {
    const p = probe({ "https://x.fr/a": { status: 200, text: "<h1>Cette offre d'emploi n'est plus valable</h1>" }, "https://x.fr/b": { status: 410 }, "https://x.fr/c": { status: 200, text: "<p>" + "Missions et profil recherché. ".repeat(300) + " position closed? non</p>" }, "https://x.fr/d": { status: 503 } });
    expect(await checkOffer("https://x.fr/a", p)).toBe("closed"); expect(await checkOffer("https://x.fr/b", p)).toBe("closed"); expect(await checkOffer("https://x.fr/c", p)).toBe("open"); expect(await checkOffer("https://x.fr/d", p)).toBe("unknown");
    expect(await checkOffer("http://127.0.0.1/a", p)).toBe("unknown"); expect(await checkOffer("https://localhost/a", p)).toBe("unknown"); expect(p.asked).not.toContain("http://127.0.0.1/a");
  });
  it("Jobs.verify retire les offres fermées, épargne envoyées et écartées, et ne revérifie pas trop souvent", async () => {
    const p = probe({ "https://x.fr/ouverte": { status: 200, text: "Stage data. ".repeat(400) }, "https://x.fr/fermee": { status: 404 } });
    const jobs = new Jobs(openDb(":memory:"), "x", async () => "", async () => ({}), p);
    const mk = (t: string, u: string) => jobs.add({ title: t, url: u }); mk("Stage ouvert", "https://x.fr/ouverte"); mk("Stage fermé", "https://x.fr/fermee"); mk("Stage envoyé", "https://x.fr/envoyee");
    const id = (t: string) => jobs.list().find((o) => o.title === t)!.id; jobs.setStatus(id("Stage envoyé"), "applied");
    expect(await jobs.verify()).toEqual({ checked: 2, expired: 1 });
    expect(jobs.list().find((o) => o.title === "Stage fermé")!.status).toBe("expired"); expect(jobs.list().find((o) => o.title === "Stage envoyé")!.status).toBe("applied");
    const n = p.asked.length; expect(await jobs.verify()).toEqual({ checked: 0, expired: 0 }); expect(p.asked).toHaveLength(n);
    expect((await jobs.verify({ force: true })).checked).toBe(1);
  });
  it("logo : domaine connu pour une entreprise suivie, vide sinon", () => { expect(companyDomain("Back Market")).toBe("backmarket.com"); expect(companyDomain("Doctolib")).toBe("doctolib.fr"); expect(companyDomain("Inconnue SA")).toBe(""); });
});

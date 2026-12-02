/** Collecte d'offres depuis les API publiques des plateformes de recrutement (vérifiées par un appel réel le 2026-12-01).
 *  Seuls ces quatre hôtes sont interrogés, sans suivre de redirection. Aucun modèle, aucun identifiant. */
import { htmlToText } from "./jobtext.js";

export const PLATFORMS = ["greenhouse", "lever", "ashby", "smartrecruiters"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_LABEL: Record<Platform, string> = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", smartrecruiters: "SmartRecruiters" };
export interface Company { platform: Platform; token: string }
export interface Found { title: string; location: string; url: string; applyUrl: string; text: string }
export type FetchJson = (url: string) => Promise<any>;

const TOKEN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const PAGES: [Platform, RegExp][] = [["greenhouse", /^(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io$/], ["lever", /^jobs\.lever\.co$/], ["ashby", /^jobs\.ashbyhq\.com$/], ["smartrecruiters", /^(?:careers|jobs)\.smartrecruiters\.com$/]];
/** Reconnaît la plateforme à partir de l'adresse de la page carrières. */
export function detectCompany(input: string): Company | null {
  let u: URL; try { u = new URL(input.trim()); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const platform = PAGES.find(([, host]) => host.test(u.hostname.toLowerCase()))?.[0]; const token = u.pathname.split("/").filter(Boolean)[0] ?? "";
  return platform && TOKEN.test(token) ? { platform, token } : null;
}

export const fetchJson: FetchJson = async (url) => {
  const r = await fetch(url, { redirect: "manual", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (r.status === 404) throw new Error("Entreprise introuvable sur la plateforme.");
  if (r.status !== 200) throw new Error(`La plateforme a répondu ${r.status || "par une redirection"}.`);
  return r.json();
};

/** Le titre fait foi. L'étiquette « stage » de la plateforme seule ne suffit pas pour un poste dont le titre annonce un niveau confirmé (cas réel observé). */
export const isInternship = (title: string, type = "") => /(^|[^a-zà-ÿ])(stage|stagiaire|intern|internship|pfe)($|[^a-zà-ÿ])/i.test(title) || (/intern/i.test(type) && !/(^|[^a-zà-ÿ])(senior|lead|manager|head|director|directeur|confirmé|expert|principal)($|[^a-zà-ÿ])/i.test(title));
/** France, ou lieu inconnu : mieux vaut montrer une offre sans lieu que la perdre. */
export function inFrance(location: string, country = ""): boolean {
  if (country) return /^(fr|fra|france)$/i.test(country.trim());
  return !location.trim() || /france|paris|lyon|lille|toulouse|nantes|bordeaux|marseille|grenoble|rennes|montpellier|strasbourg|nice|sophia|annecy|calais|rouen/i.test(location);
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const https = (v: unknown) => (/^https:\/\//i.test(str(v)) ? str(v) : "");
const SR_PAGES = 5; export const MAX_DETAILS = 40;

/** Stages en France d'une entreprise. `known` évite de redemander le détail d'une offre déjà enregistrée. */
/** Le formulaire SmartRecruiters n'est pas sur la page de l'offre : il a sa propre adresse, construite avec l'identifiant public (uuid) de l'annonce. */
const SR_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const smartRecruitersForm = (company: string, uuid: unknown): string => (/^[\w-]{1,60}$/.test(company) && typeof uuid === "string" && SR_UUID.test(uuid) ? `https://jobs.smartrecruiters.com/oneclick-ui/company/${company}/publication/${uuid.toLowerCase()}?dcr_ci=${company}` : "");
/** Adresse du formulaire pour une page d'offre SmartRecruiters déjà collectée (une requête à l'API publique) ; null si ce n'en est pas une. */
export async function resolveApplyUrl(url: string, get: FetchJson = fetchJson): Promise<string | null> {
  const m = /^https:\/\/jobs\.smartrecruiters\.com\/([\w-]{1,60})\/(\d{1,30})(?:[-?#/]|$)/.exec(url); if (!m) return null;
  try { return smartRecruitersForm(m[1]!, (await get(`https://api.smartrecruiters.com/v1/companies/${m[1]}/postings/${m[2]}`)).uuid) || null; } catch { return null; }
}
export async function fetchInternships(c: Company, get: FetchJson, known: (url: string) => boolean): Promise<Found[]> {
  if (!TOKEN.test(c.token)) throw new Error("Identifiant d'entreprise invalide.");
  const t = c.token;
  if (c.platform === "greenhouse") {
    const j = await get(`https://boards-api.greenhouse.io/v1/boards/${t}/jobs?content=true`);
    return (j.jobs ?? []).filter((o: any) => isInternship(str(o.title)) && inFrance(str(o.location?.name))).map((o: any): Found => ({ title: str(o.title), location: str(o.location?.name), url: https(o.absolute_url), applyUrl: https(o.absolute_url), text: htmlToText(str(o.content), true) }));
  }
  if (c.platform === "lever") {
    const j = await get(`https://api.lever.co/v0/postings/${t}?mode=json`);
    return (Array.isArray(j) ? j : []).filter((o: any) => isInternship(str(o.text), str(o.categories?.commitment)) && inFrance(str(o.categories?.location), str(o.country))).map((o: any): Found => ({ title: str(o.text), location: str(o.categories?.location), url: https(o.hostedUrl), applyUrl: https(o.applyUrl),
      text: [str(o.descriptionPlain), ...(o.lists ?? []).map((l: any) => `${str(l.text)}\n${htmlToText(str(l.content))}`), str(o.additionalPlain)].filter(Boolean).join("\n\n") }));
  }
  if (c.platform === "ashby") {
    const j = await get(`https://api.ashbyhq.com/posting-api/job-board/${t}`);
    return (j.jobs ?? []).filter((o: any) => o.isListed !== false && isInternship(str(o.title), str(o.employmentType)) && inFrance(str(o.location), str(o.address?.postalAddress?.addressCountry))).map((o: any): Found => ({ title: str(o.title), location: str(o.location), url: https(o.jobUrl), applyUrl: https(o.applyUrl), text: str(o.descriptionPlain) }));
  }
  const base = `https://api.smartrecruiters.com/v1/companies/${t}/postings`; const out: Found[] = []; let details = 0;
  for (let page = 0; page < SR_PAGES; page++) {
    const j = await get(`${base}?limit=100&offset=${page * 100}&country=fr`); const list: any[] = j.content ?? [];
    for (const o of list) {
      if (!/^\d{1,30}$/.test(str(o.id)) || !isInternship(str(o.name), `${str(o.experienceLevel?.id)} ${str(o.typeOfEmployment?.id)}`)) continue;
      const url = `https://jobs.smartrecruiters.com/${t}/${o.id}`; if (known(url) || details >= MAX_DETAILS) continue; details++;
      const d = await get(`${base}/${o.id}`); const sections = Object.values<any>(d.jobAd?.sections ?? {});
      out.push({ title: str(o.name), location: str(o.location?.fullLocation) || str(o.location?.city), url, applyUrl: smartRecruitersForm(t, d.uuid) || https(d.applyUrl) || url, text: sections.map((s) => [str(s?.title), htmlToText(str(s?.text))].filter(Boolean).join("\n")).filter(Boolean).join("\n\n") });
    }
    if (list.length < 100) break;
  }
  return out;
}

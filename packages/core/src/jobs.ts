import { copyFileSync, mkdirSync, statSync, readFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { DB, all, one, run, uid, now } from "./db.js";
import { getSetting, setSetting } from "./settings.js";
import { detectCompany, fetchInternships, fetchJson, FetchJson, PLATFORM_LABEL, Platform } from "./jobsources.js";
import { unescapeHtml } from "./jobtext.js"; import { checkOffer, defaultProbe, type Probe } from "./liveness.js"; import { companyDomain } from "./companies.js";

/** Candidatures de stage, étape 1 : profil, import d'offres (alertes .eml ou texte collé), dédoublonnage, tri local (aucun token), suivi.
 *  Aucune page de recrutement n'est lue ni pilotée ici : tout vient de ce que l'utilisateur dépose. */

export const JOB_STATUSES = ["new", "kept", "applied", "dismissed", "expired"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export interface JobProfile { keywords: string[]; locations: string[]; excludes: string[]; startDate: string; durationMonths: number | null; cvName: string | null; cvReadable: boolean | null; fromEmail: string }
export const EMPTY_PROFILE: JobProfile = { keywords: [], locations: [], excludes: [], startDate: "", durationMonths: null, cvName: null, cvReadable: null, fromEmail: "" };
export interface OfferInput { title: string; company?: string; location?: string; url?: string; text?: string; source?: string; applyUrl?: string }
export interface FollowedCompany { id: string; name: string; platform: Platform; token: string; lastCheckedAt: string | null; lastError: string | null; lastFound: number | null }
export interface CollectResult { added: number; errors: number; companies: number }
export const MAX_COMPANIES = 100; export const COLLECT_EVERY_MS = 20 * 3600_000;
export interface Score { score: number | null; excluded: boolean; reasons: string[] }
export interface Offer extends Score { id: string; title: string; company: string; domain: string; location: string; url: string; source: string; text: string; status: JobStatus; manualOnly: boolean; appliedAt: string | null; createdAt: string }

export const MAX_OFFERS = 5000; export const MAX_EML_BYTES = 5 * 1024 * 1024; export const MAX_OFFERS_PER_EMAIL = 100; export const MAX_OFFER_TEXT = 20_000;
const SETTING = "jobs.profile";

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const hasWord = (haystack: string, needle: string) => { const n = norm(needle); return !!n && new RegExp(`(^|[^a-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(haystack); };

// ---- sites ----
/** Sites où l'application ne doit jamais lire ni remplir quoi que ce soit (voir docs/specs/12-candidatures.md). */
export const BLOCKED_SITES = ["linkedin", "indeed", "glassdoor", "welcometothejungle", "hellowork"] as const;
const hostOf = (url: string) => { try { const u = new URL(url); return u.protocol === "https:" || u.protocol === "http:" ? u.hostname.toLowerCase().replace(/\.$/, "") : ""; } catch { return ""; } };
/** Nom de marque suivi de son extension : indeed.com, fr.indeed.com, glassdoor.co.uk, mais pas indeed.exemple.fr. */
const brandOf = (host: string, brand: string) => new RegExp(`(^|\\.)${brand}\\.(com|fr|co\\.[a-z]{2}|com\\.[a-z]{2}|[a-z]{2})$`).test(host);
export function isBlockedSite(url: string): boolean { const h = hostOf(url); return !!h && (BLOCKED_SITES.some((b) => brandOf(h, b)) || h === "lnkd.in"); }
export function sourceOf(url: string): string {
  const h = hostOf(url); if (!h) return "Saisie manuelle";
  if (brandOf(h, "linkedin") || h === "lnkd.in") return "LinkedIn"; if (brandOf(h, "indeed")) return "Indeed"; if (brandOf(h, "glassdoor")) return "Glassdoor";
  if (brandOf(h, "welcometothejungle")) return "Welcome to the Jungle"; if (brandOf(h, "hellowork")) return "HelloWork"; if (brandOf(h, "francetravail")) return "France Travail";
  return h.replace(/^www\./, "");
}

// ---- dédoublonnage ----
/** Adresse canonique : identifiant de l'offre pour les grands sites, sinon l'adresse sans les paramètres de suivi. */
export function canonicalUrl(url: string): string {
  const h = hostOf(url); if (!h) return "";
  const u = new URL(url); const q = (k: string) => u.searchParams.get(k);
  if (brandOf(h, "linkedin")) { const id = /\/jobs\/view\/(?:[^/]*?-)?(\d{6,})/.exec(u.pathname)?.[1] ?? q("currentJobId"); if (id) return `linkedin:${id}`; }
  if (brandOf(h, "indeed")) { const id = q("jk") ?? q("vjk"); if (id) return `indeed:${id}`; }
  if (brandOf(h, "glassdoor")) { const id = q("jl") ?? q("jobListingId"); if (id) return `glassdoor:${id}`; }
  const keep = [...u.searchParams].filter(([k]) => !/^(utm_|trk|tracking|ref|src|source|from|mc_|gclid|fbclid|email|token|sig)/i.test(k)).sort(([a], [b]) => a.localeCompare(b));
  return h.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "") + (keep.length ? "?" + new URLSearchParams(keep).toString() : "");
}
/** Signature titre + entreprise + lieu : repère la même offre publiée sur deux sites. Vide si l'entreprise est inconnue. */
export function offerSignature(o: OfferInput): string { return o.company?.trim() ? [o.title, o.company, o.location ?? ""].map((x) => norm(x).replace(/\b[hf]\s*\/\s*[hf]\b/g, "").replace(/[^a-z0-9]+/g, " ").trim()).join("|") : ""; }

// ---- tri local ----
const MONTH_NAMES = [["janvier", "january"], ["fevrier", "february"], ["mars", "march"], ["avril", "april"], ["mai", "may"], ["juin", "june"], ["juillet", "july"], ["aout", "august"], ["septembre", "september"], ["octobre", "october"], ["novembre", "november"], ["decembre", "december"]];
/** « mars 2027 » ou « March 2027 » → numéro de mois absolu ; null si aucune date. */
function monthOf(text: string): number | null {
  const m = new RegExp(`(^|[^a-z])(${MONTH_NAMES.flat().join("|")}) (20\\d{2})`).exec(norm(text)); if (!m) return null;
  return Number(m[3]) * 12 + MONTH_NAMES.findIndex((n) => n.includes(m[2]!));
}
export function scoreOffer(p: JobProfile, o: { title: string; text?: string; location?: string }, today = new Date()): Score {
  const title = norm(o.title); const body = norm(`${o.title} ${o.text ?? ""} ${o.location ?? ""}`); const isStage = /(^|[^a-z])(stage|stagiaire|intern|internship|pfe)($|[^a-z])/.test(body);
  const banned = p.excludes.filter((w) => hasWord(body, w));
  if (banned.length) return { score: 0, excluded: true, reasons: [`Contient un mot exclu : ${banned.join(", ")}`] };
  if (!isStage && /(^|[^a-z])(alternance|alternant|apprentissage|apprenti|cdi|cdd|freelance)($|[^a-z])/.test(title)) return { score: 0, excluded: true, reasons: ["Ce n'est pas un stage d'après le titre"] };
  if (!p.keywords.length) return { score: null, excluded: false, reasons: ["Ajoutez des mots-clés au profil pour trier les offres"] };
  const inTitle = p.keywords.filter((w) => hasWord(title, w)); const inText = p.keywords.filter((w) => !inTitle.includes(w) && hasWord(body, w));
  const place = p.locations.filter((w) => hasWord(norm(o.location || o.text), w));
  const reasons: string[] = []; if (inTitle.length) reasons.push(`Dans le titre : ${inTitle.join(", ")}`); if (inText.length) reasons.push(`Dans l'offre : ${inText.join(", ")}`); if (isStage) reasons.push("Stage mentionné"); if (place.length) reasons.push(`Lieu : ${place.join(", ")}`);
  let score = Math.min(100, Math.min(60, inTitle.length * 30) + Math.min(20, inText.length * 5) + (isStage ? 10 : 0) + (place.length ? 10 : 0));
  // Date de début annoncée dans le titre, antérieure à celle recherchée (ou déjà passée) : l'offre descend.
  const start = monthOf(o.title); const wanted = monthOf(p.startDate) ?? today.getFullYear() * 12 + today.getMonth();
  if (start !== null && start < wanted) { score = Math.max(0, score - 40); reasons.push("Début annoncé avant la date recherchée"); }
  return { score, excluded: false, reasons: reasons.length ? reasons : ["Aucun mot-clé du profil trouvé"] };
}

// ---- e-mails d'alerte ----
const decodeBytes = (buf: Buffer, charset: string) => { try { return new TextDecoder(charset || "utf-8").decode(buf); } catch { return buf.toString("utf8"); } };
const qp = (s: string) => Buffer.from(s.replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1");
/** Lecture MIME minimale (multipart imbriqué, quoted-printable, base64). `raw` est la source lue en latin1, donc octet pour octet. */
export function parseEml(raw: string, depth = 0): { subject: string; html: string; text: string } {
  const cut = /\r?\n\r?\n/.exec(raw); const head = (cut ? raw.slice(0, cut.index) : raw).replace(/\r?\n[ \t]+/g, " "); const body = cut ? raw.slice(cut.index + cut[0].length) : "";
  const header = (n: string) => new RegExp(`^${n}:\\s*(.*)$`, "im").exec(head)?.[1]?.trim() ?? "";
  const subject = header("Subject").replace(/\?=\s+=\?/g, "?==?").replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_, cs, enc, data) => decodeBytes(enc.toLowerCase() === "b" ? Buffer.from(data, "base64") : qp(data.replace(/_/g, " ")), cs));
  const type = header("Content-Type") || "text/plain"; const out = { subject, html: "", text: "" };
  const boundary = /boundary="?([^";]+)"?/i.exec(type)?.[1];
  if (/^multipart\//i.test(type) && boundary && depth < 5) {
    for (const part of body.split(`--${boundary}`).slice(1)) { if (part.startsWith("--")) break; const p = parseEml(part.replace(/^\r?\n/, ""), depth + 1); out.html ||= p.html; out.text ||= p.text; }
    return out;
  }
  const enc = header("Content-Transfer-Encoding").toLowerCase(); const bytes = enc === "base64" ? Buffer.from(body.replace(/\s+/g, ""), "base64") : enc === "quoted-printable" ? qp(body) : Buffer.from(body, "latin1");
  const content = decodeBytes(bytes, /charset="?([^";\s]+)"?/i.exec(type)?.[1] ?? "utf-8");
  if (/^text\/html/i.test(type)) out.html = content; else if (/^text\/plain/i.test(type)) out.text = content;
  return out;
}
/** Un lien d'offre reconnu, par site. Les autres liens (désabonnement, profil, publicités) sont ignorés. */
const OFFER_LINK: [string, RegExp][] = [["linkedin", /\/jobs\/view\//], ["indeed", /\/(viewjob|rc\/clk|pagead\/clk)/], ["glassdoor", /\/(job-listing|partner\/jobListing)/i], ["welcometothejungle", /\/jobs\/[^/?]+/], ["hellowork", /\/emplois?\/\d+/]];
export const isOfferLink = (url: string) => { const h = hostOf(url); return !!h && OFFER_LINK.some(([brand, path]) => brandOf(h, brand) && path.test(new URL(url).pathname)); };
/** Offres d'une alerte : chaque lien d'offre reconnu ; son texte donne titre, puis entreprise et lieu s'ils suivent. */
export function offersFromEmail(html: string): OfferInput[] {
  const found = new Map<string, OfferInput>();
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = unescapeHtml(m[1] ?? m[2] ?? "").trim(); if (!isOfferLink(url)) continue;
    const lines = unescapeHtml((m[3] ?? "").replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<\/?(br|p|div|tr|td|table|li|h\d)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "")).split("\n").map((l) => clip(l, 200)).filter(Boolean);
    if (!lines.length || /^(voir|postuler|view|apply|see)\b/i.test(lines[0]!)) continue;
    const [company, location] = lines[1]?.includes(" · ") ? lines[1].split(" · ") : [lines[1], lines[2]];
    const key = canonicalUrl(url); if (!found.has(key)) found.set(key, { title: lines[0]!, company: company ?? "", location: location ?? "", url, text: lines.join("\n") });
    if (found.size >= MAX_OFFERS_PER_EMAIL) break;
  }
  return [...found.values()];
}

// ---- CV ----
const SKILLS = ["data engineer", "data engineering", "data analyst", "data scientist", "data science", "machine learning", "deep learning", "intelligence artificielle", "IA", "LLM", "RAG", "computer vision", "vision par ordinateur", "business intelligence", "power bi", "ETL", "python", "SQL", "java", "javascript", "typescript", "react", "backend", "frontend", "full stack", "devops", "cloud", "AWS", "Azure", "docker", "spark", "cybersécurité", "embarqué", "réseaux", "marketing", "finance", "comptabilité", "ressources humaines", "communication", "design", "logistique", "génie civil", "mécanique"];
const MONTHS = "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre";
/** Suggestions tirées du texte du CV (règles locales) : l'utilisateur les corrige avant de les enregistrer. */
export function suggestFromCv(text: string): { keywords: string[]; startDate: string; durationMonths: number | null } {
  const t = norm(text);
  const keywords = SKILLS.map((k) => [k, t.split(norm(k)).length - 1] as const).filter(([k]) => hasWord(t, k)).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k]) => k);
  const start = new RegExp(`(?:disponible|à partir|dès|début)[^.\\n]{0,30}?((?:${MONTHS}) 20\\d{2})`, "i").exec(text)?.[1] ?? "";
  const dur = /stage[^.\n]{0,30}?(\d{1,2})\s*mois/i.exec(text)?.[1];
  return { keywords, startDate: start, durationMonths: dur ? Number(dur) : null };
}

const cleanList = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map((x) => clip(x, 60)).filter(Boolean))].slice(0, 40);

export class Jobs {
  private collecting?: Promise<CollectResult>;
  constructor(private db: DB, private dir: string, private convert: (file: string) => Promise<string>, private get: FetchJson = fetchJson, private probe: Probe = defaultProbe) {}

  cvFile(): string | null { return getSetting<string | null>(this.db, "jobs.cvFile", null); }
  cvText(): string { return getSetting<string>(this.db, "jobs.cvText", ""); }

  // ---- entreprises suivies ----
  companies(): FollowedCompany[] { return all<any>(this.db, "SELECT * FROM job_companies ORDER BY name COLLATE NOCASE").map((r) => ({ id: r.id, name: r.name, platform: r.platform, token: r.token, lastCheckedAt: r.last_checked_at, lastError: r.last_error, lastFound: r.last_found })); }
  addCompany(url: string, name?: string): string {
    const c = detectCompany(url); if (!c) throw new Error("Adresse non reconnue. Collez la page carrières Greenhouse, Lever, Ashby ou SmartRecruiters de l'entreprise (https://…).");
    if (one(this.db, "SELECT 1 x FROM job_companies WHERE platform=? AND token=?", c.platform, c.token)) throw new Error("Cette entreprise est déjà suivie.");
    if (this.companies().length >= MAX_COMPANIES) throw new Error(`${MAX_COMPANIES} entreprises maximum.`);
    const id = uid(); run(this.db, "INSERT INTO job_companies (id,name,platform,token,created_at) VALUES (?,?,?,?,?)", id, clip(name, 80) || c.token, c.platform, c.token, now()); return id;
  }
  removeCompany(id: string) { run(this.db, "DELETE FROM job_companies WHERE id=?", id); }
  /** Vrai si une entreprise suivie n'a pas été vérifiée depuis environ une journée. */
  collectDue(at = Date.now()): boolean { return this.companies().some((c) => !c.lastCheckedAt || at - Date.parse(c.lastCheckedAt) >= COLLECT_EVERY_MS); }
  /** Interroge toutes les entreprises suivies. Une panne chez l'une n'arrête pas les autres ; deux appels simultanés n'en font qu'un. */
  collect(): Promise<CollectResult> {
    return (this.collecting ??= (async () => {
      const res: CollectResult = { added: 0, errors: 0, companies: 0 };
      for (const c of this.companies()) {
        res.companies++;
        try {
          const found = await fetchInternships(c, this.get, (url) => !!one(this.db, "SELECT 1 x FROM job_offers WHERE key=?", canonicalUrl(url)));
          for (const f of found) if (f.title.trim() && f.url && this.add({ ...f, company: c.name, source: PLATFORM_LABEL[c.platform] }).added) res.added++;
          run(this.db, "UPDATE job_companies SET last_checked_at=?, last_error=NULL, last_found=? WHERE id=?", now(), found.length, c.id);
        } catch (e: any) { res.errors++; run(this.db, "UPDATE job_companies SET last_checked_at=?, last_error=? WHERE id=?", now(), String(e.message).slice(0, 200), c.id); }
      }
      try { await this.verify(); } catch { /* la vérification ne doit jamais faire échouer la collecte */ }
      return res;
    })().finally(() => { this.collecting = undefined; }));
  }

  profile(): JobProfile { return { ...EMPTY_PROFILE, ...getSetting<Partial<JobProfile>>(this.db, SETTING, {}) }; }
  saveProfile(p: Partial<JobProfile>): JobProfile {
    const cur = this.profile(); const months = Number(p.durationMonths);
    const next: JobProfile = { ...cur,
      keywords: p.keywords ? cleanList(p.keywords) : cur.keywords, locations: p.locations ? cleanList(p.locations) : cur.locations, excludes: p.excludes ? cleanList(p.excludes) : cur.excludes,
      fromEmail: p.fromEmail !== undefined ? clip(p.fromEmail, 254) : cur.fromEmail,
      startDate: p.startDate !== undefined ? clip(p.startDate, 60) : cur.startDate, durationMonths: p.durationMonths === undefined ? cur.durationMonths : months >= 1 && months <= 24 ? Math.round(months) : null };
    setSetting(this.db, SETTING, next); return next;
  }
  /** Copie le CV dans le dossier de l'application et vérifie qu'il contient du texte (sinon les logiciels de tri des recruteurs le lisent vide). */
  async setCv(path: string): Promise<{ profile: JobProfile; warning?: string; suggestions?: ReturnType<typeof suggestFromCv> }> {
    const ext = extname(path).toLowerCase(); if (![".pdf", ".docx"].includes(ext)) throw new Error("Le CV doit être un fichier PDF ou Word (.docx).");
    const st = statSync(path); if (!st.isFile() || st.size > 15 * 1024 * 1024) throw new Error("CV introuvable ou trop volumineux (15 Mo maximum).");
    // Le nom d'origine est conservé : c'est celui de la pièce jointe que verra le destinataire.
    mkdirSync(this.dir, { recursive: true }); const kept = join(this.dir, basename(path)); copyFileSync(path, kept); setSetting(this.db, "jobs.cvFile", kept);
    let text = ""; let warning: string | undefined; let readable: boolean | null = null;
    try { text = await this.convert(path); readable = true; }
    catch (e: any) { const m = String(e.message); readable = /Aucun texte extrait/.test(m) ? false : null; warning = readable === false ? "Ce CV ne contient aucun texte lisible (image ou texte vectorisé) : les logiciels de tri des recruteurs risquent de le lire vide. Utilisez une version exportée avec du texte sélectionnable." : `CV enregistré, mais son contenu n'a pas pu être vérifié : ${m}`; }
    const next = { ...this.profile(), cvName: basename(path), cvReadable: readable }; setSetting(this.db, SETTING, next); setSetting(this.db, "jobs.cvText", text);
    return { profile: next, warning, suggestions: text ? suggestFromCv(text) : undefined };
  }

  /** Ajoute une offre si elle est nouvelle (même adresse ou même titre + entreprise + lieu = doublon). */
  add(o: OfferInput): { added: boolean; id: string } {
    const title = clip(o.title, 200); if (!title) throw new Error("Le titre de l'offre est obligatoire.");
    const url = String(o.url ?? "").trim().slice(0, 2000); if (url && !hostOf(url)) throw new Error("Adresse invalide : elle doit commencer par https://.");
    const company = clip(o.company, 120); const location = clip(o.location, 120); const text = String(o.text ?? "").trim().slice(0, MAX_OFFER_TEXT);
    const sig = offerSignature({ title, company, location });
    const key = url ? canonicalUrl(url) : "manual:" + (sig || norm(`${title}|${text}`).slice(0, 500));
    const twin = one<any>(this.db, "SELECT id FROM job_offers WHERE key=? OR (?<>'' AND sig=?)", key, sig, sig); if (twin) return { added: false, id: twin.id };
    if (one<any>(this.db, "SELECT COUNT(*) c FROM job_offers")!.c >= MAX_OFFERS) throw new Error(`${MAX_OFFERS} offres maximum.`);
    const id = uid(); const at = now();
    const applyUrl = hostOf(o.applyUrl ?? "") ? String(o.applyUrl).slice(0, 2000) : "";
    run(this.db, "INSERT INTO job_offers (id,key,sig,title,company,location,url,source,text,status,applied_at,created_at,updated_at,apply_url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", id, key, sig, title, company, location, url, o.source || sourceOf(url), text, "new", null, at, at, applyUrl);
    return { added: true, id };
  }
  importEml(paths: string[]): { added: number; duplicates: number; skipped: { name: string; reason: string }[] } {
    const out = { added: 0, duplicates: 0, skipped: [] as { name: string; reason: string }[] };
    for (const p of paths.slice(0, 50)) {
      const name = basename(p);
      try {
        if (extname(p).toLowerCase() !== ".eml") throw new Error("Seuls les fichiers .eml sont lus.");
        if (statSync(p).size > MAX_EML_BYTES) throw new Error("E-mail trop volumineux (5 Mo maximum).");
        const offers = offersFromEmail(parseEml(readFileSync(p).toString("latin1")).html);
        if (!offers.length) throw new Error("Aucun lien d'offre reconnu dans cet e-mail : collez le texte de l'offre à la place.");
        for (const o of offers) this.add(o).added ? out.added++ : out.duplicates++;
      } catch (e: any) { out.skipped.push({ name, reason: String(e.message) }); }
    }
    return out;
  }
  /** Offres triées par pertinence selon le profil actuel (recalculé à chaque lecture : changer le profil re-trie tout). */
  list(): Offer[] {
    const p = this.profile();
    return all<any>(this.db, "SELECT * FROM job_offers ORDER BY created_at DESC")
      .map((r): Offer => ({ id: r.id, title: r.title, company: r.company, domain: companyDomain(r.company), location: r.location, url: r.url, source: r.source, text: r.text, status: r.status, appliedAt: r.applied_at, createdAt: r.created_at, manualOnly: isBlockedSite(r.url), ...scoreOffer(p, r) }))
      .sort((a, b) => Number(a.excluded) - Number(b.excluded) || (b.score ?? -1) - (a.score ?? -1) || b.createdAt.localeCompare(a.createdAt));
  }
  /** Retire de la liste les offres qui ne sont plus ouvertes (preuve seulement : 404, absente de l'API, texte « n'est plus valable »).
   *  Sans `force`, une offre vérifiée depuis moins de `maxAgeMs` n'est pas revérifiée. Les offres envoyées ou écartées ne sont pas concernées. */
  async verify(o: { ids?: string[]; force?: boolean; maxAgeMs?: number } = {}): Promise<{ checked: number; expired: number }> {
    const seen = getSetting<Record<string, string>>(this.db, "jobs.verified", {}); const maxAge = o.maxAgeMs ?? 6 * 3600_000; const at = Date.now();
    const todo = all<any>(this.db, "SELECT id, url FROM job_offers WHERE status IN ('new','kept')").filter((r) => r.url && !isBlockedSite(r.url) && (!o.ids || o.ids.includes(r.id)) && (o.force || !seen[r.id] || at - Date.parse(seen[r.id]!) >= maxAge));
    const cache = new Map<string, Promise<any>>(); let expired = 0; let i = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (i < todo.length) {
      const r = todo[i++]!; const v = await checkOffer(r.url, this.probe, cache);
      if (v === "closed") { run(this.db, "UPDATE job_offers SET status='expired', updated_at=? WHERE id=?", now(), r.id); expired++; } else seen[r.id] = new Date().toISOString();
    } }));
    const ids = new Set(all<any>(this.db, "SELECT id FROM job_offers").map((r) => r.id)); setSetting(this.db, "jobs.verified", Object.fromEntries(Object.entries(seen).filter(([k]) => ids.has(k))));
    return { checked: todo.length, expired };
  }
  /** Adresse du formulaire de candidature si elle est connue, sinon la page de l'offre. */
  url(id: string): string | undefined { const r = one<any>(this.db, "SELECT url, apply_url FROM job_offers WHERE id=?", id); return r?.apply_url || r?.url || undefined; }
  setStatus(id: string, status: JobStatus) {
    if (!JOB_STATUSES.includes(status)) throw new Error("État inconnu.");
    const cur = one<any>(this.db, "SELECT * FROM job_offers WHERE id=?", id); if (!cur) throw new Error("Offre introuvable.");
    run(this.db, "UPDATE job_offers SET status=?, applied_at=?, updated_at=? WHERE id=?", status, status === "applied" ? cur.applied_at ?? now() : null, now(), id);
  }
}

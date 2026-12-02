/** Postulation assistée : reconnaître les champs d'un formulaire et ne remplir que ce qui est sûr.
 *  Aucun modèle, rien d'inventé. Les scripts de page ne cliquent sur rien et ne soumettent jamais. */
import type { DB } from "./db.js";
import { getSetting, setSetting } from "./settings.js";

export interface Applicant { firstName: string; lastName: string; email: string; phone: string; linkedin: string; github: string; city: string; school: string }
export const APPLICANT_KEYS: (keyof Applicant)[] = ["firstName", "lastName", "email", "phone", "linkedin", "github", "city", "school"];
export interface FormField { id: string; tag: string; type: string; name: string; label: string; autocomplete: string; required: boolean; filled: boolean; options: string[]; combo?: boolean }
export interface Question { id: string; label: string; type: string; required: boolean; options: string[]; sensitive: boolean; manual: boolean }
export interface FillPlan { fill: { id: string; label: string; value: string }[]; file: { id: string; label: string } | null; ask: Question[] }

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[*:✱]/g, " ").replace(/\s+/g, " ").trim();
export const answerKey = (label: string) => norm(label).slice(0, 200);

/** Questions auxquelles seul l'utilisateur répond, à chaque fois : jamais mémorisées ni remplies d'office. */
const SENSITIVE = /salair|salary|remuneration|pretention|compensation|visa|sponsor|work (authori|permit)|autorisation de travail|titre de sejour|nationalit|citizenship|gender|genre|\bsexe?\b|ethnic|\brace\b|disabilit|handicap|rqth|veteran|religion|orientation|birth|naissance|\bage\b|consent|consens|rgpd|gdpr|privacy|confidentialite|donnees personnelles|j'accepte|i agree|i accept|conditions generales|terms|criminal|casier/;

const RULES: [keyof Applicant | "fullName", RegExp][] = [
  ["email", /e-?mail|courriel/], ["linkedin", /linkedin/], ["github", /github/],
  ["firstName", /first[\s_-]?name|prenom|given[\s_-]?name|\bfname\b/], ["lastName", /last[\s_-]?name|family[\s_-]?name|surname|nom de famille|\blname\b/],
  ["phone", /phone|telephone|\bmobile\b|portable/], ["school", /\bschool\b|\becole\b|universit|etablissement|\bcollege\b/],
  ["fullName", /full[\s_-]?name|nom complet|nom et prenom|prenom et nom|your name|votre nom|^name$|_systemfield_name/], ["lastName", /^nom$/], ["city", /\bcity\b|\bville\b|current location|lieu de residence/],
];
const AUTOCOMPLETE: Record<string, keyof Applicant | "fullName"> = { "given-name": "firstName", "family-name": "lastName", name: "fullName", email: "email", tel: "phone", "address-level2": "city" };

/** Réponses types que l'utilisateur donne une seule fois. Une réponse écrite ici est un choix explicite de sa part : elle sert même pour une question « sensible »
 *  (salaire, visa, autorisation de travail). Jamais dans la banque : consentement, données personnelles, diversité (genre, origine, handicap…). */
export interface BankEntry { id: string; label: string; hint: string; match: RegExp; long?: boolean }
export const BANK: BankEntry[] = [
  { id: "start", label: "Date de début / disponibilité", hint: "Septembre 2027", match: /when can you start|date de debut|disponibilit|available to start|start date|availab/ },
  { id: "duration", label: "Durée du stage", hint: "6 mois", match: /duree|how long|duration|length of (the )?internship/ },
  { id: "authorization", label: "Autorisation de travailler en France", hint: "Oui", match: /right to work|work authori|authorized to work|autorisation de travail|legally (entitled|allowed)|eligible to work/ },
  { id: "sponsorship", label: "Besoin d'un visa ou d'un parrainage", hint: "Non", match: /sponsor|visa/ },
  { id: "salary", label: "Prétentions salariales (gratification)", hint: "Selon la grille légale", match: /salair|salary|remuneration|pretention|compensation|gratification|expected pay/ },
  { id: "relocation", label: "Prêt à déménager", hint: "Oui", match: /relocat|demenag|willing to move|located in/ },
  { id: "source", label: "Comment avez-vous connu le poste", hint: "Site de l'entreprise", match: /how did you (hear|find)|where did you (see|hear|find)|comment avez-vous (connu|entendu|trouve)|source/ },
  { id: "country", label: "Pays", hint: "France", match: /^country|^pays\b|country of residence|pays de residence/ },
  { id: "agreement", label: "Convention de stage fournie par mon école", hint: "Oui", match: /convention|internship agreement|school agreement|tripartite/ },
  { id: "english", label: "Niveau d'anglais", hint: "B2 (courant)", match: /english|anglais/ },
  { id: "motivation", label: "Motivation (texte réutilisable)", hint: "Quelques phrases sur ce que vous cherchez", match: /why (do you|are you|would you)|motivation|pourquoi|what excites|what attracts|cover letter|lettre de motivation|tell us about yourself|presentez-vous/, long: true },
];
/** Interdit même avec une réponse enregistrée : un consentement ou une donnée de diversité est un acte personnel. */
const NEVER = /consent|consens|rgpd|gdpr|privacy|confidentialite|donnees personnelles|j'accepte|i agree|i accept|conditions generales|terms|gender|genre|\bsexe?\b|ethnic|\brace\b|disabilit|handicap|rqth|veteran|religion|orientation|birth|naissance|\bage\b|criminal|casier/;
const yesno = (v: string): "y" | "n" | "" => (/^(oui|yes|o|y|true|ok)\b/.test(norm(v)) ? "y" : /^(non|no|n|false)\b/.test(norm(v)) ? "n" : "");
/** Valeur à écrire dans une liste : l'option du site qui correspond à la réponse (oui/non compris), sinon rien. */
export function pickOption(options: string[], value: string, prefer = ""): string | undefined {
  const v = norm(value); const exact = options.find((o) => norm(o) === v); if (exact) return exact;
  const yn = yesno(value); if (yn) { const hit = options.filter((o) => (yn === "y" ? /^(yes|oui)\b/ : /^(no|non)\b/).test(norm(o))); if (hit.length === 1) return hit[0]; }
  const head = options.filter((o) => norm(o).split(/[,(\-–]/)[0]!.trim() === v); if (head.length === 1) return head[0]; const near = prefer ? head.filter((o) => norm(o).includes(norm(prefer))) : []; if (near.length === 1) return near[0];
  const part = options.filter((o) => v.length >= 3 && (norm(o).includes(v) || v.includes(norm(o)))); return part.length === 1 ? part[0] : undefined;
}
const bankFor = (f: FormField) => { const q = norm(f.label || f.name); return q && q.length <= 300 ? BANK.find((b) => b.match.test(q)) : undefined; };

export function matchKey(f: FormField): keyof Applicant | "fullName" | null {
  const auto = AUTOCOMPLETE[f.autocomplete.split(" ").pop() ?? ""]; if (auto) return auto;
  if (f.type === "email") return "email"; if (f.type === "tel") return "phone";
  // Le libellé d'abord ; le nom technique seulement s'il n'y a pas de libellé exploitable.
  for (const text of [norm(f.label), norm(f.name)]) { if (!text || text.length > 80) continue; const hit = RULES.find(([, re]) => re.test(text)); if (hit) return hit[0]; }
  return null;
}
const isCv = (f: FormField) => /resume|\bcv\b|curriculum/.test(norm(`${f.label} ${f.name}`));
/** Zone de dépôt « postuler avec un CV » (remplissage automatique par le site) : jamais préférée à la zone de dépôt du CV.
    Sur SmartRecruiters, le champ est dans un composant web dont seul l'attribut data-test dit à quoi il sert. */
const isQuickApply = (f: FormField) => /apply[\s_-]?with|container|indeed/.test(norm(`${f.label} ${f.name}`));
const isOtherFile = (f: FormField) => /cover|motivation|photo|portfolio|transcript|releve|autre|other|additional/.test(norm(`${f.label} ${f.name}`));

export function planFill(fields: FormField[], info: Applicant, answers: Record<string, string>, bank: Record<string, string> = {}): FillPlan {
  const plan: FillPlan = { fill: [], file: null, ask: [] };
  const files = fields.filter((f) => f.type === "file"); const cv = files.find((f) => isCv(f) && !isQuickApply(f)) ?? files.find(isCv) ?? (files.length === 1 && !isOtherFile(files[0]!) ? files[0] : undefined);
  for (const f of fields) {
    const label = f.label.trim() || f.name || "Champ sans libellé"; const sensitive = SENSITIVE.test(norm(`${f.label} ${f.name}`));
    const ask = (manual: boolean) => plan.ask.push({ id: f.id, label, type: f.type, required: f.required, options: f.options, sensitive, manual });
    if (f.type === "file") { if (cv && f.id === cv.id) { if (!f.filled) plan.file = { id: f.id, label }; } else if (f.required && !f.filled) ask(true); continue; }
    if (f.filled) continue;
    // Liste personnalisée : taper du texte ne sélectionne rien, l'utilisateur choisit dans la page.
    if (f.combo) { if (f.required || sensitive) ask(true); continue; }
    // Cases et boutons radio : toujours cochés par l'utilisateur, dans la page.
    if (f.type === "checkbox" || f.type === "radio") { if (f.required || sensitive) ask(true); continue; }
    // Réponse type donnée par l'utilisateur au départ (liste ou texte). Jamais pour un consentement ou une question de diversité.
    const entry = !NEVER.test(norm(`${f.label} ${f.name}`)) ? bankFor(f) : undefined; const given = entry ? (bank[entry.id] ?? "").trim() : "";
    if (given) { const v = f.tag === "select" ? pickOption(f.options, given) : given; if (v) { plan.fill.push({ id: f.id, label, value: v }); continue; } }
    if (sensitive) { ask(false); continue; }
    const key = matchKey(f);
    const value = answers[answerKey(label)] ?? (key === "fullName" ? [info.firstName, info.lastName].filter(Boolean).join(" ") : key ? info[key] : "");
    const usable = value && (f.tag !== "select" || f.options.some((o) => norm(o) === norm(value)));
    if (usable) plan.fill.push({ id: f.id, label, value }); else if (f.required || f.tag === "textarea") ask(false);
  }
  return plan;
}

/** Propositions tirées du texte du CV ; l'utilisateur les vérifie avant tout remplissage. */
export function suggestApplicant(cv: string): Partial<Applicant> {
  const out: Partial<Applicant> = {};
  const email = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(cv)?.[0]; if (email) out.email = email;
  const phone = /(\+33|0)[\s.]?[1-9]([\s.]?\d{2}){4}/.exec(cv)?.[0]; if (phone) out.phone = phone.trim();
  const li = /linkedin\.com\/in\/[A-Za-z0-9_-]+/i.exec(cv)?.[0]; if (li) out.linkedin = "https://www." + li;
  const gh = /github\.com\/[A-Za-z0-9_-]+/i.exec(cv)?.[0]; if (gh) out.github = "https://" + gh;
  const name = /^[#\s]*([A-ZÀ-Ý][A-Za-zÀ-ÿ'-]+)\s+([A-ZÀ-Ý][A-Za-zÀ-ÿ'-]+)\s*$/m.exec(cv.slice(0, 300)); if (name) { out.firstName = name[1]!; out.lastName = name[2]!; }
  return out;
}

export class ApplicantStore {
  constructor(private db: DB, private cvText: () => string) {}
  info(): Applicant {
    const saved = getSetting<Partial<Applicant>>(this.db, "jobs.applicant", {}); const guess = suggestApplicant(this.cvText());
    return Object.fromEntries(APPLICANT_KEYS.map((k) => [k, saved[k] ?? guess[k] ?? ""])) as unknown as Applicant;
  }
  confirmed(): boolean { return !!getSetting<unknown>(this.db, "jobs.applicant", null); }
  save(p: Partial<Applicant>) { const next = { ...this.info() }; for (const k of APPLICANT_KEYS) if (typeof p[k] === "string") next[k] = p[k]!.replace(/[\r\n]+/g, " ").trim().slice(0, 200); setSetting(this.db, "jobs.applicant", next); return next; }
  /** Réponses types (voir BANK) : enregistrées telles que l'utilisateur les écrit. */
  bank(): Record<string, string> { return getSetting<Record<string, string>>(this.db, "jobs.bank", {}); }
  saveBank(p: Record<string, unknown>) { const next: Record<string, string> = {}; for (const b of BANK) { const v = typeof p[b.id] === "string" ? (p[b.id] as string).replace(/\r/g, "").trim().slice(0, b.long ? 4000 : 300) : ""; if (v) next[b.id] = v; } setSetting(this.db, "jobs.bank", next); return next; }
  answers(): Record<string, string> { return getSetting<Record<string, string>>(this.db, "jobs.answers", {}); }
  /** Ne mémorise jamais une réponse à une question sensible. */
  remember(label: string, value: string) { const key = answerKey(label); if (!key || SENSITIVE.test(key)) return false; setSetting(this.db, "jobs.answers", { ...this.answers(), [key]: value.slice(0, 4000) }); return true; }
}

/** Relève les champs de la page (y compris dans les shadow DOM ouverts) et les numérote. Lecture seule hormis un attribut. */
export const COLLECT_SCRIPT = `(() => {
  const found = []; const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot); if (el.matches('input,select,textarea')) found.push(el); } }; walk(document);
  const text = (n) => (n ? (n.innerText || n.textContent || '') : '').replace(/\\s+/g, ' ').trim().slice(0, 200);
  let i = 0; const out = [];
  for (const el of found) {
    const tag = el.tagName.toLowerCase(); const type = (el.getAttribute('type') || (tag === 'input' ? 'text' : tag)).toLowerCase();
    if (['hidden','submit','button','reset','image','password','search'].includes(type) || el.disabled || el.readOnly) continue;
    if (type !== 'file' && el.getAttribute('aria-hidden') === 'true') continue;
    if (type !== 'file' && type !== 'checkbox' && type !== 'radio' && !el.getClientRects().length) continue;
    const root = el.getRootNode(); const by = (el.getAttribute('aria-labelledby') || '').split(' ').map((id) => id && root.getElementById ? text(root.getElementById(id)) : '').join(' ').trim();
    const label = (el.labels && el.labels.length ? text(el.labels[0]) : '') || el.getAttribute('aria-label') || by || text(el.closest('fieldset') && el.closest('fieldset').querySelector('legend')) || el.getAttribute('placeholder') || '';
    const generic = /^(type your (response|answer)|your (response|answer)|type here|enter (your )?(response|answer|text)|saisissez|votre r[ée]ponse|r[ée]ponse|answer)\\b/i;
    let shown = label; if (!shown || generic.test(shown)) { let n = el.parentElement; for (let up = 0; up < 5 && n; up++, n = n.parentElement) { const first = (n.innerText || '').split(/\\n+/).map((s) => s.trim()).filter(Boolean).find((s) => !generic.test(s)); if (first && first.length > 3 && first.length < 300) { shown = first; break; } } }
    const id = 'acc' + (++i); el.setAttribute('data-acc-id', id);
    out.push({ id, tag, type, name: [el.getAttribute('name') || el.id || '', root.host && root.host.getAttribute('data-test') || ''].filter(Boolean).join(' '), label: shown, combo: el.getAttribute('role') === 'combobox' || el.getAttribute('aria-autocomplete') === 'list', autocomplete: el.getAttribute('autocomplete') || '', required: el.required || el.getAttribute('aria-required') === 'true' || /[*✱]/.test(label),
      filled: type === 'file' ? !!(el.files && el.files.length) : (type === 'checkbox' || type === 'radio') ? el.checked : !!el.value,
      options: tag === 'select' ? [...el.options].filter((o) => o.value).map((o) => o.text.trim()).slice(0, 60) : [] });
  }
  return { fields: out, frames: document.querySelectorAll('iframe').length, host: location.hostname };
})()`;

/** Remplit des champs texte et des listes, avec les événements attendus par les formulaires React. Rien d'autre. */
export function fillScript(values: { id: string; value: string }[]): string {
  return `((values) => {
  const find = (root, id) => { const hit = root.querySelector('[data-acc-id="' + id + '"]'); if (hit) return hit; for (const el of root.querySelectorAll('*')) if (el.shadowRoot) { const r = find(el.shadowRoot, id); if (r) return r; } return null; };
  const done = [];
  for (const v of values) {
    const el = find(document, v.id); if (!el || ['checkbox','radio','file','password'].includes(el.type)) continue;
    if (el.tagName === 'SELECT') { const o = [...el.options].find((o) => o.text.trim().toLowerCase() === v.value.trim().toLowerCase()); if (!o) continue; el.value = o.value; }
    else { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v.value); }
    for (const type of ['input','change','blur']) el.dispatchEvent(new Event(type, { bubbles: true }));
    done.push(v.id);
  }
  return done;
})(${JSON.stringify(values.map((v) => ({ id: v.id, value: v.value })))})`;
}

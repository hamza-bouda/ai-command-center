/** Candidature automatique : lecture de la page (groupes de choix, cases, boutons, captcha, confirmation) et règles de décision.
 *  Les scripts de page ne cliquent ni n'envoient rien : les clics sont faits par l'application, un par un, avec des événements de souris réels. */
import type { DB } from "./db.js";
import { getSetting, setSetting } from "./settings.js";

export interface ChoiceOption { id: string; label: string }
export interface ChoiceGroup { id: string; question: string; options: ChoiceOption[]; required: boolean; chosen: boolean }
export interface CheckBox { id: string; label: string; required: boolean; checked: boolean }
export interface PageButton { id: string; text: string }
export interface PageScan { url: string; groups: ChoiceGroup[]; checks: CheckBox[]; buttons: PageButton[]; captcha: boolean; success: boolean; errors: number }

/** Lit les choix, cases, boutons, captcha, page de confirmation. Pose un attribut data-acc-id sur les éléments à cliquer. Lecture seule hormis cet attribut. */
export const SCAN_SCRIPT = String.raw`(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const text = (n) => (n ? (n.innerText || n.textContent || '') : '').replace(/\s+/g, ' ').trim();
  const all = []; const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot); all.push(el); } }; walk(document);
  const labelOf = (el) => (el.labels && el.labels.length ? text(el.labels[0]) : '') || el.getAttribute('aria-label') || text(el.closest('label')) || text(el.nextElementSibling) || '';
  const target = (el) => { if (vis(el)) return el; const l = (el.labels && el.labels[0]) || el.closest('label'); return l && vis(l) ? l : el; };
  let n = 0; const mark = (el, p) => { const id = p + (++n); el.setAttribute('data-acc-id', id); return id; };
  const radios = all.filter((e) => e.matches('input[type=radio]') && !e.disabled); const byName = new Map();
  for (const r of radios) { const k = r.name || ('_' + (r.closest('fieldset,[role=radiogroup]') ? 'g' : '') + radios.indexOf(r)); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(r); }
  const groups = [];
  for (const list of byName.values()) {
    const labels = list.map(labelOf); let box = list[0].parentElement; let found = '';
    const fs = list[0].closest('fieldset'); const rg = list[0].closest('[role=radiogroup],[role=group]');
    if (fs && fs.querySelector('legend')) found = text(fs.querySelector('legend'));
    if (!found && rg) found = rg.getAttribute('aria-label') || text(rg.getAttribute('aria-labelledby') && rg.getRootNode().getElementById ? rg.getRootNode().getElementById(rg.getAttribute('aria-labelledby')) : null);
    for (let up = 0; !found && box && up < 6; up++, box = box.parentElement) {
      const others = box.querySelectorAll('input[type=radio]'); if ([...others].some((o) => !list.includes(o))) break;
      const lines = (box.innerText || '').split(/\n+/).map((l) => l.trim()).filter(Boolean).filter((l) => !labels.includes(l));
      if (lines.length) found = lines[0];
    }
    const required = list.some((r) => r.required || r.getAttribute('aria-required') === 'true') || /[*✱]/.test(found);
    groups.push({ id: 'grp' + (groups.length + 1), question: found.replace(/[*✱]/g, '').trim().slice(0, 400), required, chosen: list.some((r) => r.checked), options: list.map((r, i) => ({ id: mark(target(r), 'rad'), label: (labels[i] || r.value || '').slice(0, 200) })) });
  }
  const checks = all.filter((e) => e.matches('input[type=checkbox]') && !e.disabled).map((c) => { const l = labelOf(c); return { id: mark(target(c), 'chk'), label: l.slice(0, 400), required: c.required || c.getAttribute('aria-required') === 'true' || /[*✱]/.test(l), checked: c.checked }; });
  const buttons = all.filter((e) => e.matches('button,input[type=submit],[role=button]') && vis(e) && !e.disabled && e.getAttribute('aria-disabled') !== 'true' && !e.closest('[role=listbox],[role=combobox]')).map((b) => ({ id: mark(b, 'btn'), text: (text(b) || b.value || b.getAttribute('aria-label') || '').slice(0, 80) })).filter((b) => b.text);
  const captcha = all.some((e) => e.matches('iframe') && /hcaptcha\.com|challenges\.cloudflare\.com|recaptcha\/(api2|enterprise)\/(anchor|bframe)/.test(e.src || '') && vis(e) && e.getBoundingClientRect().width > 100 && !e.closest('.grecaptcha-badge')) || all.some((e) => e.matches('.h-captcha,.cf-turnstile') && vis(e));
  const body = (document.body.innerText || '').slice(0, 4000);
  const success = /thank you for (applying|your (application|interest)|submitting)|(application|candidature) (has been |was |a bien été |est bien )?(submitted|received|sent|envoyée|reçue|enregistrée)|we('ve| have) received your application|successfully (applied|submitted)|merci (pour votre candidature|d'avoir postulé)|votre candidature (a bien|a été|est bien)/i.test(body) || /\/(confirmation|thanks?|submitted|success)\b/i.test(location.pathname);
  const errors = all.filter((e) => e.getAttribute('aria-invalid') === 'true' && vis(e)).length + all.filter((e) => e.matches('[role=alert]') && vis(e) && text(e).length > 2).length;
  return { url: location.href, groups, checks, buttons, captcha, success, errors };
})()`;

/** Centre d'un élément marqué, après l'avoir amené à l'écran (coordonnées de la fenêtre). */
export const rectScript = (id: string) => String.raw`((id) => {
  const find = (root) => { const h = root.querySelector('[data-acc-id="' + id + '"]'); if (h) return h; for (const e of root.querySelectorAll('*')) if (e.shadowRoot) { const r = find(e.shadowRoot); if (r) return r; } return null; };
  const el = find(document); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); const r = el.getBoundingClientRect();
  return r.width < 1 || r.height < 1 ? null : { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
})(${JSON.stringify(id.replace(/[^a-z0-9]/gi, ""))})`;

/** Options affichées par une liste personnalisée (react-select, etc.) après saisie. */
export const OPTIONS_SCRIPT = String.raw`(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; }; let n = 0; const out = [];
  for (const o of document.querySelectorAll('[role=option]')) if (vis(o)) { o.setAttribute('data-acc-id', 'opt' + (++n)); out.push({ id: 'opt' + n, label: (o.innerText || o.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200) }); }
  return out;
})()`;

/** Texte affiché autour d'un champ marqué (sert à vérifier une sélection dans une liste personnalisée). Le texte tapé n'en fait pas partie : seule une option choisie s'affiche. */
export const valueScript = (id: string) => String.raw`((id) => {
  const find = (root) => { const h = root.querySelector('[data-acc-id="' + id + '"]'); if (h) return h; for (const e of root.querySelectorAll('*')) if (e.shadowRoot) { const r = find(e.shadowRoot); if (r) return r; } return null; };
  const el = find(document); if (!el) return ''; let box = el.parentElement; for (let up = 0; up < 3 && box && box.parentElement && !/^(FORM|BODY)$/.test(box.parentElement.tagName); up++) box = box.parentElement;
  return ((box && box.innerText) || '').replace(/\s+/g, ' ').trim().slice(0, 300);
})(${JSON.stringify(id.replace(/[^a-z0-9]/gi, ""))})`;

const MARKETING = /future (job )?(opportunit|position|role)|newsletter|marketing|promotion|talent (community|network|pool)|keep me (posted|informed|updated)|contact me (about|regarding) (other|future)|job alerts?|recevoir (des )?(offres|alertes|actualit)|rester informé|autres (offres|opportunit)/i;
const CONSENT = /consent|consens|privacy|confidentialit|data (processing|protection)|personal data|donn[ée]es personnelles|rgpd|gdpr|terms|conditions|j'accepte|i (agree|accept|acknowledge|have read|understand|confirm)|certif|i hereby|politique|policy|retention|conserv/i;
/** Case à cocher : seule la case obligatoire de consentement à CETTE candidature est cochée ; le marketing ne l'est jamais. */
export function checkDecision(c: CheckBox): "tick" | "leave" | "park" {
  if (c.checked) return "leave"; if (MARKETING.test(c.label)) return c.required ? "park" : "leave";
  if (c.required) return CONSENT.test(c.label) ? "tick" : "park"; return "leave";
}

/** Choix du bouton à cliquer : l'envoi du formulaire d'abord, sinon l'étape suivante. */
export function nextButton(buttons: PageButton[]): { id: string; kind: "submit" | "next" } | null {
  const bad = /cancel|annuler|back|retour|précédent|previous|save (draft|for later)|brouillon|linkedin|indeed|autofill|upload|attach|apply with|postuler avec|google|sign ?in|log ?in|connexion|se connecter|remove|supprimer|delete|add|ajouter|show|afficher|close|fermer|dismiss/i;
  const ok = buttons.filter((b) => !bad.test(b.text));
  const submit = ok.find((b) => /^(submit|send|apply|postuler|envoyer|soumettre|candidater|finish|terminer|confirm)\b|submit (my )?application|send (my )?application|envoyer ma candidature|postuler maintenant|apply now/i.test(b.text));
  if (submit) return { id: submit.id, kind: "submit" };
  const next = ok.find((b) => /^(next|suivant|continue|continuer|review|vérifier|étape suivante)\b/i.test(b.text)); return next ? { id: next.id, kind: "next" } : null;
}

export interface AutoSettings { enabled: boolean; dailyCap: number }
export type AutoState = "sent" | "park" | "error";
export interface AutoRecord { offerId: string; state: AutoState; reason: string; at: string }
export const AUTO_DEFAULT_CAP = 15; export const AUTO_MAX_CAP = 40;

/** Interrupteur et plafond quotidien, journal des essais. Rien ne tourne tant que l'utilisateur n'a pas activé le mode automatique. */
export class AutoStore {
  constructor(private db: DB) {}
  settings(): AutoSettings { const s = getSetting<Partial<AutoSettings>>(this.db, "jobs.auto", {}); return { enabled: s.enabled === true, dailyCap: Math.min(AUTO_MAX_CAP, Math.max(1, Math.round(Number(s.dailyCap) || AUTO_DEFAULT_CAP))) }; }
  save(p: Partial<AutoSettings>) { const next = { ...this.settings(), ...(typeof p.enabled === "boolean" ? { enabled: p.enabled } : {}), ...(p.dailyCap ? { dailyCap: Math.min(AUTO_MAX_CAP, Math.max(1, Math.round(Number(p.dailyCap)))) } : {}) }; setSetting(this.db, "jobs.auto", next); return next; }
  log(): Record<string, AutoRecord> { return getSetting<Record<string, AutoRecord>>(this.db, "jobs.auto.log", {}); }
  record(r: Omit<AutoRecord, "at">, at = new Date().toISOString()) { const log = this.log(); log[r.offerId] = { ...r, reason: r.reason.slice(0, 400), at }; const keep = Object.values(log).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 500); setSetting(this.db, "jobs.auto.log", Object.fromEntries(keep.map((x) => [x.offerId, x]))); }
  sentToday(day = new Date().toISOString().slice(0, 10)): number { return Object.values(this.log()).filter((r) => r.state === "sent" && r.at.startsWith(day)).length; }
  /** Pas deux fois la même offre : envoyée, ou déjà tentée et mise de côté (à reprendre à la main ou après un nouveau clic). */
  canRun(offerId: string, day?: string): { ok: boolean; why?: string } {
    const s = this.settings(); if (!s.enabled) return { ok: false, why: "Le mode automatique est désactivé." };
    if (this.log()[offerId]?.state === "sent") return { ok: false, why: "Cette offre est déjà envoyée." };
    if (this.sentToday(day) >= s.dailyCap) return { ok: false, why: `Plafond de ${s.dailyCap} candidatures par jour atteint.` };
    return { ok: true };
  }
}

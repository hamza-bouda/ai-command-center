import { app } from "electron";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { COLLECT_SCRIPT, SCAN_SCRIPT, OPTIONS_SCRIPT, rectScript, valueScript, fillScript, planFill, checkDecision, nextButton, answerPrompt, parseAnswers, pickOption, answerKey, isDiversity, type Core, type FormField, type PageScan, type AutoQuestion } from "@acc/core";
import { openApply, closeApply, live, inPage, attach } from "./applyWindow.js";

/** Candidature automatique d'une offre retenue : l'application remplit, répond (à partir du CV, du profil et des réponses types), clique et vérifie la page de confirmation.
 *  Elle s'arrête et rend la main (« à finir ») au moindre doute : captcha, question obligatoire sans réponse sûre, envoi non confirmé. */
export type RunState = "sent" | "park";
export interface RunResult { offerId: string; title: string; state: RunState; reason: string }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastModel: { questions: AutoQuestion[]; reply: string } | null = null; let stop = false; let modelStub: ((prompt: string) => string) | null = null;

/** Réservé aux essais : remplace le modèle par des réponses fixes (clé = morceau de la question). */
export function stubModel(map: Record<string, string> | null) {
  modelStub = map && ((prompt) => {
    const qs: { id: string; question: string }[] = JSON.parse(/<questions>\n([\s\S]*?)\n<\/questions>/.exec(prompt)?.[1] ?? "[]");
    return JSON.stringify({ answers: Object.fromEntries(qs.map((q) => { const k = Object.keys(map).find((m) => q.question.toLowerCase().includes(m.toLowerCase())); return [q.id, k ? map[k] : null]; })) });
  });
}

/** Une question au modèle de l'utilisateur (conversation Chat), réponse attendue en JSON. */
async function askModel(c: Core, prompt: string): Promise<string> {
  if (modelStub) return modelStub(prompt);
  const d = (c.ai.defaults() as any).chat; const provider = d?.provider ?? "claude";
  const id = await c.conversations.create({ mode: "chat", provider, model: d?.model ?? null, effort: d?.effort ?? null, title: "Candidature automatique" });
  await c.conversations.send(id, prompt, { provider, model: d?.model ?? null, effort: d?.effort ?? null }, [], []);
  for (let i = 0; i < 120; i++) {
    await sleep(1500); const last = c.conversations.messages(id).filter((m: any) => m.role === "assistant" && m.status).pop();
    if (last) { if (last.status !== "completed") throw new Error("Le modèle n'a pas pu répondre."); return String(last.content); }
  }
  throw new Error("Le modèle met trop de temps à répondre.");
}

async function click(c: BrowserWin, id: string): Promise<boolean> {
  const r = await inPage<{ x: number; y: number } | null>(c, rectScript(id)); if (!r) return false;
  const wc = c.webContents; wc.sendInputEvent({ type: "mouseMove", x: r.x, y: r.y }); await sleep(80);
  wc.sendInputEvent({ type: "mouseDown", x: r.x, y: r.y, button: "left", clickCount: 1 }); await sleep(50); wc.sendInputEvent({ type: "mouseUp", x: r.x, y: r.y, button: "left", clickCount: 1 }); await sleep(250);
  return true;
}
type BrowserWin = ReturnType<typeof live>;

/** Liste personnalisée : on tape la réponse, on prend l'option affichée qui correspond, on relit la valeur. */
async function comboSelect(w: BrowserWin, id: string, value: string, prefer: string, why: { text?: string } = {}): Promise<boolean> {
  const before = await inPage<string>(w, valueScript(id)).catch(() => ""); if (!(await click(w, id))) { why.text = "champ introuvable"; return false; } w.webContents.insertText(value); await sleep(700);
  const opts = await inPage<{ id: string; label: string }[]>(w, OPTIONS_SCRIPT); const label = pickOption(opts.map((o) => o.label), value, prefer) ?? (opts.length === 1 ? opts[0]!.label : undefined);
  const hit = opts.find((o) => o.label === label); if (!hit || !(await click(w, hit.id))) { why.text = `options vues : ${opts.map((o) => o.label).slice(0, 5).join(" | ") || "aucune"}`; w.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" }); return false; }
  await sleep(300); const shown = (await inPage<string>(w, valueScript(id))).toLowerCase(); why.text = `valeur lue : ${shown.slice(0, 80)}`; return shown.includes(label!.toLowerCase().slice(0, 12)) || (shown !== before.toLowerCase() && shown.length > 0);
}

/** Ouvre une liste personnalisée pour lire ses choix (une liste courte est donnée au modèle ; une longue se filtre en tapant). */
async function peekOptions(w: BrowserWin, id: string): Promise<string[]> {
  if (!(await click(w, id))) return []; await sleep(500); const opts = await inPage<{ label: string }[]>(w, OPTIONS_SCRIPT).catch(() => []);
  w.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" }); w.webContents.sendInputEvent({ type: "keyUp", keyCode: "Escape" }); await sleep(250);
  return opts.length >= 2 && opts.length <= 80 ? opts.map((o) => o.label) : [];
}

interface Step { park?: string }
/** Remplit tout ce qui est remplissable sur la page courante. Renvoie une raison si une question obligatoire reste sans réponse sûre. */
async function fillStep(c: Core, w: BrowserWin, offer: { title: string; company: string; text?: string }): Promise<Step> {
  const page = await inPage<{ fields: FormField[] }>(w, COLLECT_SCRIPT);
  const plan = planFill(page.fields, c.applicant.info(), c.applicant.answers(), c.applicant.bank());
  await inPage<string[]>(w, fillScript(plan.fill));
  if (plan.file) { const file = c.jobs.cvFile(); if (!file || !(await attach(w, plan.file.id, file))) return { park: "Le CV n'a pas pu être joint." }; }
  const scan = await inPage<PageScan>(w, SCAN_SCRIPT);
  // Questions à traiter : champs sans réponse connue, listes personnalisées, groupes de choix.
  const qs: AutoQuestion[] = []; const kind = new Map<string, "field" | "combo" | "group">();
  for (const q of plan.ask) { if (q.manual && q.type !== "select") { const f = page.fields.find((x) => x.id === q.id); if (f?.combo && q.required) { qs.push({ id: q.id, label: q.label, type: "combobox", required: true, options: [] }); kind.set(q.id, "combo"); } continue; } qs.push({ id: q.id, label: q.label, type: q.type, required: q.required, options: q.options }); kind.set(q.id, "field"); }
  for (const g of scan.groups) if (!g.chosen && g.question && (g.required || isDiversity(g.question))) { qs.push({ id: g.id, label: g.question, type: "radio", required: g.required, options: g.options.map((o) => o.label) }); kind.set(g.id, "group"); }
  for (const q of qs) if (kind.get(q.id) === "combo") q.options = await peekOptions(w, q.id);
  const stored = c.applicant.answers(); const answers: Record<string, string> = {}; const need: AutoQuestion[] = [];
  for (const q of qs) { const s = stored[answerKey(q.label)]; const v = s && (q.options.length ? pickOption(q.options, s) : s); if (v) answers[q.id] = v; else need.push(q); }
  let unknown: string[] = [];
  if (need.length) {
    const reply = await askModel(c, answerPrompt({ cv: c.jobs.cvText(), info: c.applicant.info(), bank: c.applicant.bank(), title: offer.title, company: offer.company, offerText: offer.text, questions: need }));
    lastModel = { questions: need, reply: reply.slice(0, 3000) }; const r = parseAnswers(reply, need); Object.assign(answers, r.answers); unknown = r.unknown;
    for (const q of need) if (r.answers[q.id] && !q.options.length) c.applicant.remember(q.label, r.answers[q.id]!);
  }
  const missing = qs.filter((q) => q.required && !answers[q.id]).map((q) => q.label.slice(0, 80));
  if (missing.length) return { park: `Pas de réponse sûre à : ${missing.join(" ; ")}` };
  const texts = qs.filter((q) => kind.get(q.id) === "field" && answers[q.id]).map((q) => ({ id: q.id, value: answers[q.id]! }));
  if (texts.length) { const done = new Set(await inPage<string[]>(w, fillScript(texts))); const bad = texts.filter((t) => !done.has(t.id)); const req = qs.filter((q) => bad.some((b) => b.id === q.id) && q.required); if (req.length) return { park: `Champ non rempli : ${req.map((q) => q.label.slice(0, 80)).join(" ; ")}` }; }
  for (const q of qs) {
    const v = answers[q.id]; if (!v) continue;
    const why: { text?: string } = {}; if (kind.get(q.id) === "combo" && !(await comboSelect(w, q.id, v, c.applicant.bank().country ?? "France", why)) && q.required) return { park: `Liste non sélectionnée : ${q.label.slice(0, 80)} (${why.text})` };
    if (kind.get(q.id) === "group") { const g = scan.groups.find((x) => x.id === q.id)!; const o = g.options.find((x) => x.label === v); if (!o || !(await click(w, o.id))) { if (q.required) return { park: `Choix impossible : ${q.label.slice(0, 80)}` }; } }
  }
  for (const k of scan.checks) { const d = checkDecision(k); if (d === "park") return { park: `Case à cocher inattendue : ${k.label.slice(0, 80)}` }; if (d === "tick") await click(w, k.id); }
  return {};
}

async function snapshot(w: BrowserWin, offerId: string) {
  try { const dir = join(app.getPath("userData"), "applications"); mkdirSync(dir, { recursive: true }); const img = await w.webContents.capturePage(); writeFileSync(join(dir, `${offerId.replace(/[^\w-]/g, "")}.png`), img.toPNG()); } catch { /* capture facultative */ }
}

export async function autoApplyOffer(c: Core, id: string, opts: { show?: boolean } = {}): Promise<RunResult> {
  const offer = c.jobs.list().find((o) => o.id === id); if (!offer) throw new Error("Offre introuvable.");
  const can = c.auto.canRun(id); if (!can.ok) throw new Error(can.why);
  await c.jobs.verify({ ids: [id], force: true }); if (c.jobs.list().find((o) => o.id === id)?.status === "expired") throw new Error("Cette offre n'est plus disponible : elle a été retirée de la liste.");
  if (offer.status !== "kept") throw new Error("Seules les offres retenues sont envoyées automatiquement.");
  const done = (state: RunState, reason: string): RunResult => { c.auto.record({ offerId: id, state, reason }); if (state === "sent") { c.jobs.setStatus(id, "applied"); closeApply(); } else { try { live().show(); } catch { /* fenêtre fermée */ } } return { offerId: id, title: offer.title, state, reason }; };
  await openApply(c, id, { show: opts.show ?? false });
  try {
    let submits = 0;
    for (let step = 0; step < 8 && !stop; step++) {
      await sleep(step ? 1500 : 3500); const w = live();
      let scan = await inPage<PageScan>(w, SCAN_SCRIPT); if (scan.success) return done("sent", "Page de confirmation.");
      if (scan.closed) { c.jobs.setStatus(id, "expired"); return done("park", "Offre fermée : le site indique qu'elle n'est plus disponible."); }
      const fill = await fillStep(c, w, offer); if (fill.park) return done("park", fill.park);
      scan = await inPage<PageScan>(w, SCAN_SCRIPT); if (scan.captcha) return done("park", "Un captcha est à résoudre par vous.");
      const btn = nextButton(scan.buttons); if (!btn) return done("park", "Aucun bouton d'envoi reconnu.");
      if (btn.kind === "submit") { if (submits++ >= 2) return done("park", "Le site n'a pas confirmé l'envoi : vérifiez la page."); await snapshot(w, id); }
      await click(w, btn.id);
      for (let i = 0; i < 20; i++) { await sleep(700); let s: PageScan; try { s = await inPage<PageScan>(w, SCAN_SCRIPT); } catch { continue; } if (s.success) return done("sent", "Page de confirmation."); if (s.captcha) return done("park", "Un captcha est à résoudre par vous."); if (btn.kind === "next" && s.url !== scan.url) break; }
      const after = await inPage<PageScan>(w, SCAN_SCRIPT).catch(() => null);
      if (btn.kind === "submit" && !(after && after.errors > 0)) return done("park", "Envoi non confirmé : vérifiez la page avant de recommencer.");
    }
    return done("park", stop ? "Arrêté par vous." : "Trop d'étapes sans confirmation.");
  } catch (e: any) { return done("park", String(e?.message ?? e).slice(0, 300)); }
}

export interface AutoStatus { running: boolean; current: string | null; results: RunResult[] }
const status: AutoStatus = { running: false, current: null, results: [] };
export const autoStatus = (): AutoStatus => ({ ...status, results: status.results.slice(-50) });
export function autoStop() { stop = true; }

/** Parcourt les offres retenues, une à la fois, avec une pause entre deux. S'arrête au plafond quotidien ou sur demande. */
export async function autoRun(c: Core, onDone?: (r: RunResult) => void): Promise<AutoStatus> {
  if (status.running) return autoStatus();
  if (!c.auto.settings().enabled) throw new Error("Activez d'abord le mode automatique.");
  status.running = true; status.results = []; stop = false;
  try {
    await c.jobs.verify({ force: true }).catch(() => undefined);
    const queue = c.jobs.list().filter((o) => o.status === "kept" && o.url && !o.manualOnly && c.auto.log()[o.id]?.state !== "park");
    for (const o of queue) {
      if (stop || !c.auto.settings().enabled) break; if (!c.auto.canRun(o.id).ok) continue; status.current = o.title;
      try { const r = await autoApplyOffer(c, o.id); status.results.push(r); onDone?.(r); } catch (e: any) { status.results.push({ offerId: o.id, title: o.title, state: "park", reason: String(e?.message ?? e).slice(0, 200) }); }
      if (!stop) await sleep(process.env.ACC_E2E ? 300 : 4000 + Math.random() * 4000);
    }
  } finally { status.running = false; status.current = null; stop = false; }
  return autoStatus();
}

/** Réservé aux essais sur de vrais sites : remplit la page et décrit ce que l'agent ferait ensuite, SANS cliquer sur « suivant » ni « envoyer ». */
export async function autoDry(c: Core, id: string) {
  const offer = c.jobs.list().find((o) => o.id === id); if (!offer) throw new Error("Offre introuvable.");
  await openApply(c, id, { show: false }); await sleep(6000); const w = live();
  const fill = await fillStep(c, w, offer); const scan = await inPage<PageScan>(w, SCAN_SCRIPT); const btn = nextButton(scan.buttons);
  return { park: fill.park ?? null, url: scan.url, captcha: scan.captcha, button: btn && { ...btn, text: scan.buttons.find((b) => b.id === btn.id)?.text }, buttons: scan.buttons.map((b) => b.text), groups: scan.groups.map((g) => ({ q: g.question, chosen: g.chosen, options: g.options.map((o) => o.label) })), checks: scan.checks.map((k) => ({ label: k.label.slice(0, 60), checked: k.checked, required: k.required })), errors: scan.errors, model: lastModel };
}

/** Réservé aux essais : diagnostic d'une liste personnalisée (position, options vues après un clic). */
export async function comboDebug(c: Core, id: string) {
  await openApply(c, id, { show: false }); await sleep(6000); const w = live(); const page = await inPage<{ fields: FormField[] }>(w, COLLECT_SCRIPT); const out: any[] = [];
  for (const f of page.fields.filter((x) => x.combo).slice(0, 3)) {
    const rect = await inPage<any>(w, rectScript(f.id)); const clicked = await click(w, f.id); await sleep(700);
    const info = await w.webContents.executeJavaScript(`({ opts: document.querySelectorAll('[role=option]').length, cls: document.querySelectorAll('[class*=option]').length, expanded: document.activeElement && document.activeElement.getAttribute('aria-expanded'), active: document.activeElement && document.activeElement.tagName, menus: [...document.querySelectorAll('[class*=menu],[role=listbox]')].map((m) => m.className.toString().slice(0, 40) + ':' + m.getBoundingClientRect().height).slice(0, 4) })`);
    out.push({ label: f.label, rect, clicked, info });
  }
  return out;
}

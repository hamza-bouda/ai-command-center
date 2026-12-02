import { BrowserWindow, session } from "electron";
import { existsSync } from "node:fs";
import { COLLECT_SCRIPT, fillScript, planFill, isBlockedSite, resolveApplyUrl, type Core, type FormField, type Question } from "@acc/core";

/** Fenêtre de candidature : un site de recrutement affiché à part, sans aucun accès à l'application (pas de preload).
 *  L'application remplit des champs ; elle ne clique sur rien et n'envoie jamais le formulaire. */
const PARTITION = "persist:candidatures"; const WORLD = 999;
let win: BrowserWindow | null = null; let offerId = ""; let questions: Question[] = [];

const allowed = (url: string) => (/^https:\/\//i.test(url) || (!!process.env.ACC_E2E && url.startsWith("http://127.0.0.1:"))) && !isBlockedSite(url);

export function closeApply() { if (win && !win.isDestroyed()) win.destroy(); win = null; questions = []; }

export async function openApply(c: Core, id: string, opts: { show?: boolean } = {}): Promise<void> {
  const offer = c.jobs.list().find((o) => o.id === id); if (!offer) throw new Error("Offre introuvable.");
  if (offer.status === "applied") throw new Error("Vous avez déjà postulé à cette offre.");
  const url = (await resolveApplyUrl(c.jobs.url(id) ?? "")) ?? c.jobs.url(id) ?? ""; if (!allowed(url)) throw new Error("Pour ce site, la candidature se fait vous-même dans votre navigateur.");
  closeApply(); offerId = id;
  const ses = session.fromPartition(PARTITION);
  ses.setPermissionRequestHandler((_wc, _p, done) => done(false)); ses.setPermissionCheckHandler(() => false);
  ses.removeAllListeners("will-download"); ses.on("will-download", (e) => e.preventDefault());
  const w = new BrowserWindow({ width: 1000, height: 820, show: opts.show ?? !process.env.ACC_E2E, title: "Candidature", autoHideMenuBar: true, webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false } });
  const guard = (e: Electron.Event, target: string) => { if (!allowed(target)) e.preventDefault(); };
  w.webContents.on("will-navigate", guard); w.webContents.on("will-redirect", guard);
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.on("closed", () => { if (win === w) { win = null; questions = []; } });
  win = w;
  try { await w.loadURL(url); } catch (e: any) { if (!String(e?.message).includes("ERR_ABORTED")) { closeApply(); throw new Error("La page de candidature n'a pas pu être chargée."); } }
}

export const live = () => { if (!win || win.isDestroyed()) throw new Error("La fenêtre de candidature est fermée : cliquez de nouveau sur Postuler."); if (!allowed(win.webContents.getURL())) throw new Error("L'application ne remplit rien sur ce site."); return win; };
export const inPage = <T>(w: BrowserWindow, code: string) => w.webContents.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]) as Promise<T>;

/** Joint le CV par le protocole de débogage interne à Electron (aucun port ouvert). Le chemin vient uniquement de l'application. */
export async function attach(w: BrowserWindow, fieldId: string, file: string): Promise<boolean> {
  const dbg = w.webContents.debugger;
  try {
    if (!dbg.isAttached()) dbg.attach("1.3");
    const expression = `(function find(root){const h=root.querySelector('[data-acc-id="${fieldId.replace(/[^a-z0-9]/gi, "")}"]');if(h)return h;for(const e of root.querySelectorAll('*'))if(e.shadowRoot){const r=find(e.shadowRoot);if(r)return r}return null})(document)`;
    const { result } = await dbg.sendCommand("Runtime.evaluate", { expression });
    if (!result?.objectId) return false;
    await dbg.sendCommand("DOM.setFileInputFiles", { files: [file], objectId: result.objectId });
    return true;
  } catch { return false; } finally { try { dbg.detach(); } catch { /* déjà détaché */ } }
}

export async function fillApply(c: Core) {
  const w = live();
  const page = await inPage<{ fields: FormField[]; frames: number; host: string }>(w, COLLECT_SCRIPT);
  const plan = planFill(page.fields, c.applicant.info(), c.applicant.answers(), c.applicant.bank());
  const done = new Set(await inPage<string[]>(w, fillScript(plan.fill)));
  let cv: "attached" | "missing" | "failed" | "none" = "none";
  if (plan.file) { const file = c.jobs.cvFile(); cv = !file || !existsSync(file) ? "missing" : (await attach(w, plan.file.id, file)) ? "attached" : "failed"; }
  questions = plan.ask; w.show && !process.env.ACC_E2E && w.show();
  return { host: page.host, fields: page.fields.length, frames: page.frames, filled: plan.fill.filter((f) => done.has(f.id)).map((f) => f.label), cv, ask: plan.ask };
}

export async function answerApply(c: Core, fieldId: string, value: string, remember: boolean) {
  const w = live(); const q = questions.find((x) => x.id === fieldId && !x.manual); if (!q) throw new Error("Question introuvable : relancez « Remplir cette page ».");
  const done = await inPage<string[]>(w, fillScript([{ id: q.id, value }]));
  if (!done.length) throw new Error("Ce champ n'a pas pu être rempli : faites-le dans la fenêtre de candidature.");
  questions = questions.filter((x) => x.id !== fieldId);
  return { remembered: remember ? c.applicant.remember(q.label, value) : false };
}

export function showApply() { live().show(); }

/** Réservé aux essais de bout en bout. */
export async function probeApply() { const w = live(); return w.webContents.executeJavaScript(`({ app: typeof window.acc, values: Object.fromEntries([...document.querySelectorAll('input,select,textarea')].map((e) => [e.name, e.type === 'file' ? [...e.files].map((f) => f.name).join() : e.type === 'checkbox' ? e.checked : e.value])) })`); }
/** Réservé aux essais de bout en bout : lecture d'une expression dans la page. */
export async function evalApply(code: string) { return live().webContents.executeJavaScript(code); }
export const currentApplyOffer = () => offerId;

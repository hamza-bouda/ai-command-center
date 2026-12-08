import { BrowserWindow } from "electron";
import { isBlockedSite, offerFromHtml, MIN_OFFER_TEXT } from "@acc/core";

/** Lecture d'une offre dans une fenêtre visible, comme si l'utilisateur l'ouvrait : utilisée seulement quand le site refuse la lecture directe.
 *  Aucune requête maquillée : c'est un vrai navigateur, affiché ; si le site demande une vérification, l'utilisateur la fait dans la fenêtre.
 *  La fenêtre n'a aucun accès à l'application (pas de preload) et se ferme dès que le texte de l'offre est lu. */
const PARTITION = "persist:candidatures"; const WORLD = 998; const WAIT_MS = 90_000;
const allowed = (url: string) => (/^https:\/\//i.test(url) || (!!process.env.ACC_E2E && url.startsWith("http://127.0.0.1:"))) && !isBlockedSite(url);
const READ = `JSON.stringify({ html: document.documentElement.outerHTML.slice(0, 2000000), main: (document.querySelector("main, [role=main], article")?.innerText ?? "").slice(0, 40000), body: (document.body?.innerText ?? "").slice(0, 40000), title: document.title })`;
const tidy = (s: string) => s.replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();

export async function readOfferInWindow(url: string, opts: { show?: boolean } = {}): Promise<{ title: string; company: string; text: string; source: "window"; note?: string }> {
  if (!allowed(url)) throw new Error("Ce site ne se lit pas automatiquement : collez le texte de l'offre.");
  const w = new BrowserWindow({ width: 1000, height: 820, show: opts.show ?? !process.env.ACC_E2E, title: "Lecture de l'offre", autoHideMenuBar: true, webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false } });
  const guard = (e: Electron.Event, target: string) => { if (!allowed(target)) e.preventDefault(); };
  w.webContents.on("will-navigate", guard); w.webContents.on("will-redirect", guard); w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  let best = { title: "", company: "", text: "" }; let last = -1;
  try {
    w.loadURL(url).catch(() => undefined);
    for (const t0 = Date.now(); Date.now() - t0 < WAIT_MS && !w.isDestroyed(); ) {
      await new Promise((r) => setTimeout(r, 1000)); if (w.isDestroyed() || w.webContents.isLoading()) continue;
      let d: { html: string; main: string; body: string; title: string };
      try { d = JSON.parse(await w.webContents.executeJavaScriptInIsolatedWorld(WORLD, [{ code: READ }])); } catch { continue; }
      const ld = offerFromHtml(d.html); const main = tidy(d.main); const body = tidy(d.body);
      const text = ld.text.length >= MIN_OFFER_TEXT ? ld.text : main.length >= MIN_OFFER_TEXT ? main : body;
      if (text.length > best.text.length) best = { title: ld.title || d.title.trim(), company: ld.company, text: text.slice(0, 20_000) };
      // Texte stable d'une seconde à l'autre : la page a fini de s'afficher.
      if (best.text.length >= MIN_OFFER_TEXT && best.text.length === last) break; last = best.text.length;
    }
  } finally { if (!w.isDestroyed()) w.destroy(); }
  return best.text.length >= MIN_OFFER_TEXT ? { ...best, source: "window" } : { ...best, source: "window", note: "Le texte de l'offre n'a pas pu être lu (fenêtre fermée ou page vide). Collez le texte de l'offre ci-dessous." };
}

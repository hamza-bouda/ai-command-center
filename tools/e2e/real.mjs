// Essais RÉELS (consomment un peu d'abonnement Claude/Codex) : `node tools/e2e/real.mjs <scénario>`. Non exécuté par la CI.
import { spawn } from "node:child_process"; import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, symlinkSync, rmdirSync } from "node:fs"; import { tmpdir } from "node:os"; import { join, resolve } from "node:path"; import { createRequire } from "node:module"; import { fileURLToPath } from "node:url";
import { connect } from "./cdp.mjs";
const require = createRequire(import.meta.url); const electron = require("electron"); const root = resolve(fileURLToPath(import.meta.url), "../../..");
const name = process.argv[2]; const PORT = 9800 + Math.floor(Math.random() * 150); const data = mkdtempSync(join(tmpdir(), "acc-real-"));
// Convertisseur de CV déjà installé pour l'application : lien en lecture seule (retiré avant le nettoyage, sans toucher à la cible).
const conv = join(process.env.APPDATA ?? "", "AI Command Center", "tools", "markitdown"); const convLink = join(data, "tools", "markitdown");
if (existsSync(conv)) { mkdirSync(join(data, "tools"), { recursive: true }); symlinkSync(conv, convLink, "junction"); }
const app = spawn(electron, [join(root, "apps/desktop"), `--remote-debugging-port=${PORT}`, `--user-data-dir=${data}`, "--disable-gpu"], { env: { ...process.env, ACC_E2E: "1" }, stdio: "ignore" });
let ok = 0, ko = 0; const check = (l, c, x = "") => { c ? ok++ : ko++; console.log(`${c ? "OK  " : "KO  "} ${l}${x ? "  " + x : ""}`); };
const type = (t, sel, v) => t.ev(`(()=>{const ta=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(ta,${JSON.stringify(v)});ta.dispatchEvent(new Event('input',{bubbles:true}));})()`);
async function until(f, ms, step = 1500) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const r = await f(); if (r) return r; await new Promise((r) => setTimeout(r, step)); } return null; }
const S = {
  async auto_chat(t) {
    const p = await t.api("providers.all"); console.log("fournisseurs :", JSON.stringify(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { auth: v.authenticated, mode: v.authMode }]))));
    await t.go("/"); await t.waitFor(`!!document.querySelector('textarea[aria-label="Message"]')`, 8000);
    await type(t, 'textarea[aria-label="Message"]', "Réponds uniquement par le mot : pong"); await t.sleep(600);
    check("pastille Auto → Chat", await t.ev(`[...document.querySelectorAll('button.chip')].some(b=>b.innerText.includes('Auto → Chat'))`));
    await t.ev(`document.querySelector('button[aria-label="Envoyer"]').click()`);
    check("navigation vers le Chat", await t.waitFor(`location.hash.startsWith('#/chat')`, 15000), await t.ev("location.hash"));
    const done = await until(async () => { const l = await t.api("conv.list", { mode: "chat" }); if (!l.length) return null; const m = await t.api("conv.messages", l[0].id); const a = m.filter((x) => x.role === "assistant" && x.status); return a.length ? { conv: l[0], a: a[a.length - 1] } : null; }, 120000);
    check("réponse reçue du modèle", !!done && done.a.status === "completed", done ? `${done.conv.provider} → « ${String(done.a.content).slice(0, 60)} »` : "aucune réponse");
    if (done) check("réponse conforme (pong)", /pong/i.test(done.a.content));
  },
  async auto_work(t) {
    await t.go("/"); await t.waitFor(`!!document.querySelector('textarea[aria-label="Message"]')`, 8000);
    await type(t, 'textarea[aria-label="Message"]', "Prépare un livrable : un fichier texte livrable.txt contenant uniquement le mot ok."); await t.sleep(600);
    check("pastille Auto → Work", await t.ev(`[...document.querySelectorAll('button.chip')].some(b=>b.innerText.includes('Auto → Work'))`));
    await t.ev(`document.querySelector('button[aria-label="Envoyer"]').click()`);
    await t.sleep(4000); console.log("diag", JSON.stringify({ works: (await t.api("work.list", {})).length, disabled: await t.ev(`document.querySelector('button[aria-label="Envoyer"]')?.disabled`), hash: await t.ev("location.hash") }));
    check("navigation vers Work", await t.waitFor(`location.hash.startsWith('#/work')`, 15000), await t.ev("location.hash + ' | ' + [...document.querySelectorAll('[role=status],[role=alert]')].map(e=>e.innerText).join(' / ').slice(0,300)"));
    const w = await until(async () => { const l = await t.api("work.list", {}); if (!l.length) return null; const m = await t.api("conv.messages", l[0].conversation_id); const a = m.filter((x) => x.role === "assistant" && x.status); return a.length ? { w: l[0], a: a[a.length - 1] } : null; }, 180000);
    check("réponse reçue", !!w && w.a.status === "completed", w ? String(w.a.content).slice(0, 80) : "aucune");
    if (w) { await t.sleep(1500); const d = await t.api("work.deliverables", w.w.id); check("livrable présent dans le dossier du travail", d.some((f) => /livrable/i.test(f.rel ?? f.name ?? "")), JSON.stringify(d.map((f) => f.rel ?? f.name))); }
  },
  async auto_code(t) {
    const dir = join(tmpdir(), "acc-real-proj-" + Date.now()); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, "a.txt"), "statut: bug");
    const pid = await t.api("projects.create", { name: "ProjetReel", path: dir }); await t.ev(`localStorage.setItem("acc.code.project", ${JSON.stringify(pid)})`);
    await t.go("/"); await t.send("Page.reload"); await t.sleep(2500); await t.waitFor(`!!document.querySelector('textarea[aria-label="Message"]')`, 8000);
    await type(t, 'textarea[aria-label="Message"]', "Corrige le bug dans a.txt : remplace le mot bug par ok."); await t.sleep(700);
    check("pastille Auto → Code · ProjetReel", await t.ev(`[...document.querySelectorAll('button.chip')].some(b=>b.innerText.includes('Auto → Code') && b.innerText.includes('ProjetReel'))`));
    await t.ev(`document.querySelector('button[aria-label="Envoyer"]').click()`);
    check("navigation vers Code", await t.waitFor(`location.hash.startsWith('#/code')`, 15000), await t.ev("location.hash"));
    const r = await until(async () => { const l = await t.api("conv.list", { mode: "code", submode: "direct" }); if (!l.length) return null; const m = await t.api("conv.messages", l[0].id); const a = m.filter((x) => x.role === "assistant" && x.status); return a.length ? a[a.length - 1] : null; }, 240000);
    check("réponse reçue", !!r && r.status === "completed", r ? String(r.content).slice(0, 80) : "aucune");
    const { readFileSync } = await import("node:fs"); const c = readFileSync(join(dir, "a.txt"), "utf8"); check("fichier réellement modifié", /ok/.test(c) && !/bug/.test(c), JSON.stringify(c));
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* ok */ }
  },
  async apply_real(t) {
    const url = process.argv[3]; if (!url) throw new Error("usage : real.mjs apply_real <url du formulaire>");
    const cv = join(tmpdir(), "acc-real-cv.pdf"); writeFileSync(cv, "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
    await t.api("apply.testCv", cv); await t.api("apply.saveInfo", { firstName: "Test", lastName: "Candidat", email: "test.candidat@example.com", phone: "0600000000", linkedin: "https://www.linkedin.com/in/test-candidat" });
    await t.api("apply.saveBank", { start: "Septembre 2027", salary: "Selon la grille légale", sponsorship: "Non", authorization: "Oui", source: "Site de l'entreprise", motivation: "Je cherche un stage pour appliquer mes compétences en data." }); const o = await t.api("jobs.add", { title: "Stage essai réel", url }); await t.api("apply.open", o.id); await t.sleep(8000);
    const r = await t.api("apply.fill"); console.log(JSON.stringify({ host: r.host, fields: r.fields, frames: r.frames, filled: r.filled, cv: r.cv, ask: r.ask.map((q) => (q.manual ? "[manuel] " : "") + q.label) }, null, 1));
    const p = await t.api("apply.probe"); console.log("valeurs dans la page :", JSON.stringify(p.values));
    check("au moins un champ rempli", r.filled.length > 0); check("CV joint", r.cv === "attached", r.cv);
    await t.api("apply.close");
  },
  async sr_probe(t) {
    const url = process.argv[3]; const o = await t.api("jobs.add", { title: "Sonde", url }); await t.api("apply.open", o.id); await t.sleep(8000);
    const js = process.argv[4] ?? `(()=>{const out=[];const walk=(r)=>{for(const e of r.querySelectorAll('*')){if(e.shadowRoot)walk(e.shadowRoot);if(e.matches('input[type=file]'))out.push('FILE '+e.outerHTML.slice(0,200));if(e.matches('button,a,[role=button]')&&/upload|resume|cv|attach|importer|joindre|parcourir|browse/i.test(e.innerText+e.getAttribute('aria-label')))out.push('BTN '+e.tagName+' '+(e.innerText||'').slice(0,60)+' | '+e.getAttribute('aria-label'))}};walk(document);return {url:location.href,title:document.title,frames:[...document.querySelectorAll('iframe')].map(f=>f.src),out}})()`;
    console.log(JSON.stringify(await t.api("apply.eval", js), null, 1)); await t.api("apply.close");
  },
  async letter(t) {
    const cv = process.argv[3]; await t.api("apply.testCv", cv);
    const p = await t.api("providers.all"); const prov = Object.entries(p).find(([, v]) => v.authenticated)?.[0]; if (!prov) throw new Error("aucun fournisseur connecté");
    const prompt = await t.api("outreach.prompt", { company: "Acme Logistique", contact: "", notes: "Entreprise de logistique à Lille." });
    const id = await t.api("conv.create", { mode: "chat", provider: prov, title: "Essai lettre" }); await t.api("conv.send", id, prompt, { provider: prov }, [], []);
    const last = await until(async () => { const m = (await t.api("conv.messages", id)).filter((x) => x.role === "assistant" && x.status).pop(); return m ?? null; }, 180000);
    check("lettre rédigée", !!last && last.status === "completed", last?.status);
    if (last) { const l = await t.api("outreach.parse", last.content); console.log("OBJET :", l.subject, "\n\n" + l.body, "\n");
      check("objet présent", !!l.subject); check("180 mots au plus (marge 10 %)", l.body.split(/\s+/).length <= 200, String(l.body.split(/\s+/).length));
      check("aucun crochet à compléter", !/\[[^\]\n]{2,60}\]/.test(l.subject + l.body));
      const d = await t.api("outreach.openDraft", { email: "essai@example.com", company: "Acme", subject: l.subject, body: l.body }); check("brouillon accepté (Outlook non lancé en essai)", !!d.attachment, JSON.stringify(d)); }
  },
  async combo_debug(t) { const o = await t.api("jobs.add", { title: "Sonde", url: process.argv[3] }); console.log(JSON.stringify(await t.api("auto.combo", o.id), null, 1)); await t.api("apply.close"); },
  async auto_dry(t) {
    const url = process.argv[3]; await t.api("apply.testCv", process.argv[4]);
    await t.api("apply.saveInfo", { firstName: "Test", lastName: "Candidat", email: "test.candidat@example.com", phone: "0600000000", linkedin: "https://www.linkedin.com/in/test-candidat", city: "Lille" });
    await t.api("apply.saveBank", { start: "Septembre 2027", duration: "6 mois", authorization: "Oui", sponsorship: "Non", salary: "Selon la grille légale", source: "Site de l'entreprise", country: "France", relocation: "Oui", english: "B2" });
    const o = await t.api("jobs.add", { title: "Stage essai réel", company: "Essai", url }); const r = await t.api("auto.dry", o.id); console.log(JSON.stringify(r, null, 1)); await t.api("apply.close");
  },
  async verify_real(t) {
    const add = (title, url) => t.api("jobs.add", { title, company: "Essai", url });
    await add("Lever retirée", "https://jobs.lever.co/malt/46a08ceb-17d6-4c7b-8614-a9d1fcd787f3"); await add("Ashby ouverte", "https://jobs.ashbyhq.com/doctolib/4d728688-f3ce-446a-9164-d3d9f008abe8"); await add("Page inconnue", "https://www.welcometothejungle.com/fr/companies/zzz/jobs/inexistante_paris");
    const r = await t.api("jobs.verify"); const l = await t.api("jobs.list"); console.log(JSON.stringify(r), JSON.stringify(l.map((o) => [o.title, o.status])));
    check("offre retirée détectée", l.find((o) => o.title === "Lever retirée").status === "expired"); check("offre ouverte conservée", l.find((o) => o.title === "Ashby ouverte").status === "new");
  },
  async logo_real(t) { const a = await t.api("logo.get", "doctolib.fr"); const b = await t.api("logo.get", "zzzzqqq-inexistant.fr"); check("logo récupéré", a.startsWith("data:image/") && a.length > 200, String(a.length)); check("domaine inconnu : pas de logo (initiale affichée)", b === ""); },
};
try {
  const t = await connect(PORT); await t.api("onboarding.finish"); await t.send("Page.reload"); await t.sleep(2500);
  if (!S[name]) throw new Error("scénario inconnu : " + name + " (" + Object.keys(S).join(", ") + ")"); await S[name](t, { check, type, until }); t.close();
} catch (e) { ko++; console.log("KO exception :", String(e.message).slice(0, 400)); }
finally { app.kill(); await new Promise((r) => setTimeout(r, 800)); try { rmdirSync(convLink); } catch { /* pas de lien */ } try { rmSync(data, { recursive: true, force: true }); } catch { /* verrouillé */ } }
console.log(`\n${ok} réussi(s), ${ko} échec(s).`); process.exit(ko ? 1 : 0);

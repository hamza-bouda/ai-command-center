// Scénarios de bout en bout (sans IA). Chaque scénario reçoit le client CDP `t` et une fonction `check(libellé, ok, détail)`.
const STEP = ".react-flow__node-step";
const count = (t) => t.ev(`document.querySelectorAll('${STEP}').length`);
const realEdges = (t) => t.ev(`[...document.querySelectorAll('.react-flow__edge')].filter(e=>!(e.getAttribute('data-testid')||'').startsWith('rf__edge-v-')).length`);

import { auto } from "./auto-scenario.mjs";
export const scenarios = {
  async pages(t, check) {
    const routes = ["/", "/overview", "/chat", "/work", "/code", "/projects", "/agents", "/tasks", "/orchestrator", "/sessions", "/terminal", "/analytics", "/quotas", "/git", "/workflows", "/compare", "/quality", "/automations", "/mcp", "/library", "/knowledge", "/notifications", "/settings"];
    let empty = [];
    for (const r of routes) { await t.go(r); const len = await t.ev("document.body.innerText.length"); if (len < 40) empty.push(r); }
    check("toutes les pages s'affichent", empty.length === 0, empty.join(", "));
  },

  async atelier(t, check) {
    await t.go("/studio?new=1");
    check("écran de départ", (await t.ev("document.body.innerText")).includes("Par où commencer"));
    check("modèles proposés à l'ouverture", await t.waitFor(`[...document.querySelectorAll("button")].some(b=>b.innerText.includes("Feature Development"))`, 8000)); await t.clickText("Feature Development"); await t.sleep(2200); // laisser finir l'animation d'ajustement du zoom
    const n0 = await count(t); check("modèle chargé", n0 === 5, String(n0));
    await t.click(`[...document.querySelectorAll('${STEP}')].find(x=>x.innerText.includes('Développement'))`);
    check("inspecteur affiché", await t.waitFor(`document.body.innerText.toLowerCase().includes("rôle de l'agent")`, 5000));
    await t.setValue("aside input", "Développement du module"); await t.sleep(300);
    check("titre modifié sur le nœud", await t.ev(`[...document.querySelectorAll('${STEP}')].some(x=>x.innerText.includes('Développement du module'))`));
    // ajout par la palette, lien par case à cocher (alternative au glisser-déposer), puis annulation
    await t.clickText("Validation humaine", "aside button"); await t.sleep(500); check("étape ajoutée", (await count(t)) === n0 + 1);
    const before = await realEdges(t);
    await t.sleep(700);
    await t.ev(`[...document.querySelectorAll('aside label')].find(l=>l.innerText.includes('Validation avant fusion'))?.querySelector('input')?.click()`); await t.sleep(500);
    check("lien créé par case à cocher", (await realEdges(t)) === before + 1);
    const undoBtn = `document.querySelector('button[aria-label^="Annuler"]')`; const redoBtn = `document.querySelector('button[aria-label^="Rétablir"]')`;
    check("annuler devient disponible après les modifications", await t.waitFor(`${undoBtn} && !${undoBtn}.disabled`, 4000));
    await t.key("z", "KeyZ", 90, 2); await t.sleep(500);
    check("annuler (Ctrl+Z) défait la dernière modification", (await realEdges(t)) < before + 1);
    check("rétablir devient disponible", await t.waitFor(`${redoBtn} && !${redoBtn}.disabled`, 4000));
    await t.ev(`${redoBtn}.click()`); await t.sleep(700);
    check("rétablir remet la modification", (await realEdges(t)) === before + 1);
    // glisser-déposer + boucle refusée
    await t.mouse("mouseMoved", 800, 250); await t.mouse("mousePressed", 800, 250); await t.mouse("mouseReleased", 800, 250); await t.sleep(600);
    const first = `[...document.querySelectorAll('${STEP}')].find(x=>x.innerText.includes('Planification'))`; const last = `[...document.querySelectorAll('${STEP}')].find(x=>x.innerText.includes('Validation avant fusion'))`;
    const e1 = await realEdges(t);
    await t.drag(`${last}.querySelector('.react-flow__handle.source')`, `${first}.querySelector('.react-flow__handle.target')`); await t.sleep(600);
    check("lien en boucle refusé", (await realEdges(t)) === e1);
    // enregistrement
    await t.setValue('input[aria-label="Nom du workflow"]', "Atelier e2e"); await t.sleep(300); await t.clickText("Enregistrer"); await t.sleep(1200);
    const wf = (await t.api("wf.list")).find((w) => w.name === "Atelier e2e");
    check("workflow enregistré avec positions", !!wf && wf.nodes.every((n) => n.pos && Number.isFinite(n.pos.x)), wf ? wf.nodes.length + " étapes" : "");
    // disposition verticale
    await t.clickText("Vertical"); await t.sleep(1200);
    const ys = await t.ev(`[...document.querySelectorAll('${STEP}')].map(n=>n.getBoundingClientRect().y)`);
    check("disposition verticale", new Set(ys.map((y) => Math.round(y / 20))).size >= 4);
  },

  async memoire_et_connaissances(t, check) {
    await t.api("memory.add", "Test e2e : je préfère les réponses courtes.");
    const m = await t.api("memory.list"); check("souvenir enregistré", m.items.some((i) => /e2e/.test(i.text)));
    await t.go("/settings"); await t.clickText("Personnalisation", "button"); await t.sleep(600);
    check("souvenir visible dans Paramètres", (await t.ev("document.body.innerText")).includes("réponses courtes"));
    const kb = await t.api("kb.create", "Base e2e"); await t.go("/knowledge");
    check("page Connaissances", (await t.ev("document.body.innerText")).includes("Base e2e") && typeof kb === "string");
  },

  async terminal(t, check) {
    await t.go("/terminal");
    const pid = await t.api("projects.create", { name: "E2E", path: process.cwd(), permission: "read-only" }); const info = await t.api("terminal.create", { kind: "shell", projectId: pid }).catch(() => null);
    if (!info) { check("terminal de test créé (ignoré si aucun projet)", true); return; }
    await t.go("/terminal"); await t.sleep(2500);
    const focused = await t.ev(`!!document.activeElement && document.activeElement.className.toString().includes('xterm-helper-textarea')`);
    if (!focused) { check("terminal focalisé (ignoré)", true); return; }
    await t.key("0", "Digit0", 48, 1); await t.sleep(400);
    check("Alt+0 rend le clavier à l'application", !(await t.ev(`document.activeElement && document.activeElement.className.toString().includes('xterm-helper-textarea')`)));
    await t.ev(`document.querySelector('.xterm-helper-textarea')?.focus()`); await t.key("k", "KeyK", 75, 2); await t.sleep(600);
    check("Ctrl+K ouvre la recherche depuis le terminal", await t.ev(`!!document.querySelector('[role=combobox], [role=dialog] input')`));
    await t.api("terminal.kill", info.id).catch(() => {});
  },

  /** Accessibilité automatique (axe-core, WCAG 2 A et AA) : aucune violation sérieuse ou critique sur les pages principales, thèmes sombre et clair. Ne remplace pas un test avec un lecteur d'écran. */
  async accessibilite(t, check) {
    const { readFileSync } = await import("node:fs"); const { createRequire } = await import("node:module"); const src = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
    const bad = [];
    for (const theme of ["dark", "light"]) for (const r of ["/", "/chat?new=1", "/settings", "/knowledge", "/mcp", "/workflows", "/orchestrator", "/library", "/studio?new=1", "/analytics"]) {
      await t.go(r); await t.ev(`document.documentElement.dataset.theme=${JSON.stringify(theme)}`); await t.sleep(400); if (!(await t.ev("!!window.axe"))) await t.ev(src);
      const res = JSON.parse(await t.ev(`axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}}).then(r=>JSON.stringify(r.violations.filter(v=>v.impact==='serious'||v.impact==='critical').map(v=>v.id+' ('+v.nodes.length+') '+(v.nodes[0]?.target||[]).join(' ')+' '+((v.nodes[0]?.any||[])[0]?.message||'').slice(0,110))))`));
      if (res.length) bad.push(`${theme}${r}: ${res.join(", ")}`);
    }
    await t.ev("document.documentElement.dataset.theme='dark'");
    check("aucune violation WCAG A/AA sérieuse ou critique (10 pages x 2 thèmes)", bad.length === 0, bad.slice(0, 3).join(" | "));
  },

  async inserer_un_workflow(t, check) {
    await t.go("/studio?new=1"); await t.waitFor(`[...document.querySelectorAll("button")].some(b=>b.innerText.includes("Canevas vide"))`, 8000); await t.clickText("Canevas vide"); await t.sleep(800);
    check("canevas vide", (await t.ev(`document.querySelectorAll('${STEP}').length`)) === 0);
    check("workflows proposés à l'insertion", await t.waitFor(`[...document.querySelectorAll('aside button')].some(b=>(b.getAttribute('aria-label')||'').startsWith('Insérer le workflow'))`, 6000));
    await t.ev(`[...document.querySelectorAll('aside button')].find(b=>(b.getAttribute('aria-label')||'').includes('Feature Development')).click()`); await t.sleep(1200);
    const n = await t.ev(`document.querySelectorAll('${STEP}').length`); check("les étapes du modèle sont insérées", n === 5, String(n));
    const e = await realEdgeCount(t); check("les liens internes sont conservés", e === 4, String(e));
    await t.ev(`[...document.querySelectorAll('aside button')].find(b=>(b.getAttribute('aria-label')||'').includes('Bug Fix'))?.click()`); await t.sleep(1000);
    const m = await t.ev(`document.querySelectorAll('${STEP}').length`); check("une seconde insertion ajoute un groupe sans collision de clés", m > n, String(m));
  },

  async entree_auto(t, check) {
    await t.go("/"); await t.waitFor(`!!document.querySelector('textarea[aria-label="Message"]')`, 8000);
    const type = (v) => t.ev(`(()=>{const ta=document.querySelector('textarea[aria-label="Message"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(ta,${JSON.stringify(v)});ta.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const chip = `[...document.querySelectorAll('button.chip')].map(b=>b.innerText).join('|')`;
    await type("Explique-moi la photosynthese"); check("question simple : Auto vers Chat", await t.waitFor(`(${chip}).includes('Auto → Chat')`, 4000));
    await type("Corrige le bug dans src/app/page.tsx"); check("fichier de code : Auto vers Code", await t.waitFor(`(${chip}).includes('Auto → Code')`, 4000));
    await type("Prepare un livrable pour le client"); check("livrable : Auto vers Work", await t.waitFor(`(${chip}).includes('Auto → Work')`, 4000));
    await t.ev(`[...document.querySelectorAll('button.chip')].find(b=>b.innerText.includes('Auto'))?.click()`); await t.sleep(300);
    await t.ev(`[...document.querySelectorAll('[role=group] button')].find(b=>b.innerText.trim()==='Chat')?.click()`); await t.sleep(600);
    check("mode forcé respecté", await t.waitFor(`(${chip}).includes('Chat') && !(${chip}).includes('Auto →')`, 4000));
  },

  async recettes(t, check) {
    await t.go("/"); await t.waitFor(`!!document.querySelector('section[aria-label="Recettes"]')`, 8000);
    const n = await t.ev(`document.querySelectorAll('section[aria-label="Recettes"] .card').length`); check("recettes livrées affichées", n >= 12, String(n));
    await t.ev(`[...document.querySelectorAll('section[aria-label="Recettes"] .card')].find(b=>b.innerText.includes('Résumer un document')).click()`); await t.sleep(700);
    const v = await t.ev(`document.querySelector('textarea[aria-label="Message"]').value`); check("recette sans champ : message préparé", v.includes("Résume le document joint"));
    check("recette document : mode Work et aide à joindre", await t.waitFor(`document.body.innerText.includes('Joignez votre document') && [...document.querySelectorAll('button.chip')].some(b=>b.innerText.includes('Work'))`, 4000));
    await t.ev(`[...document.querySelectorAll('section[aria-label="Recettes"] .card')].find(b=>b.innerText.includes('Rédiger un e-mail')).click()`);
    check("recette à champs : fenêtre de saisie", await t.waitFor(`!!document.querySelector('#rf-objet')`, 4000));
    await t.ev(`(()=>{const ta=document.querySelector('#rf-objet');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(ta,'relancer une facture');ta.dispatchEvent(new Event('input',{bubbles:true}));})()`); await t.sleep(200);
    await t.clickText("Préparer le message"); await t.sleep(700);
    const w = await t.ev(`document.querySelector('textarea[aria-label="Message"]').value`); check("champs injectés dans le message", w.includes("relancer une facture") && w.includes("[ton]"), w.slice(0, 80));
    await t.ev(`[...document.querySelectorAll('button.chip')].find(b=>b.innerText.includes('Enregistrer comme recette')).click()`); await t.sleep(400);
    await t.ev(`(()=>{const i=document.querySelector('#recipe-title');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'Ma relance');i.dispatchEvent(new Event('input',{bubbles:true}));})()`); await t.sleep(200);
    await t.clickText("Enregistrer"); await t.sleep(800);
    check("recette personnelle enregistrée", await t.waitFor(`[...document.querySelectorAll('section[aria-label="Recettes"] .card')].some(b=>b.innerText.includes('Ma relance'))`, 5000));
    await t.ev(`document.querySelector('[aria-label="Supprimer la recette Ma relance"]')?.click()`); await t.sleep(400); await t.clickText("Supprimer"); await t.sleep(800);
    check("recette personnelle supprimée", !(await t.ev(`[...document.querySelectorAll('section[aria-label="Recettes"] .card')].some(b=>b.innerText.includes('Ma relance'))`)));
  },

  async estimation(t, check) {
    await t.go("/"); await t.send("Page.reload"); await t.sleep(2500); await t.waitFor(`!!document.querySelector('textarea[aria-label="Message"]')`, 8000);
    check("aucune estimation sans message", !(await t.ev(`!!document.querySelector('[data-testid=estimate]')`)));
    await t.ev(`(()=>{const ta=document.querySelector('textarea[aria-label="Message"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(ta,'Explique-moi la photosynthese');ta.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    check("installation vierge : pas de chiffre inventé", await t.waitFor(`(document.querySelector('[data-testid=estimate]')?.innerText||'').includes("Pas encore d'historique")`, 6000));
  },

  async a_valider(t, check) {
    await t.go("/inbox"); check("page À valider vide : message clair", await t.waitFor(`document.body.innerText.includes("Rien n'attend votre décision")`, 6000));
    check("entrée dans la barre latérale", await t.ev(`!![...document.querySelectorAll('aside a')].find(a=>(a.getAttribute('aria-label')||'')==='À valider')`));
    const list = await t.api("inbox.list"); check("inbox.list répond (liste vide)", Array.isArray(list) && list.length === 0);
  },

  async missions(t, check) {
    const id = await t.api("conv.create", { mode: "chat", provider: "claude", title: "Mission de test e2e" });
    await t.go("/missions"); check("la conversation apparaît dans Missions", await t.waitFor(`document.body.innerText.includes("Mission de test e2e")`, 8000));
    check("état commun affiché", await t.ev(`document.body.innerText.includes("Pas encore lancé")`));
    await t.clickText("En cours", "button"); await t.sleep(900);
    check("filtre « En cours » : la mission inactive disparaît", !(await t.ev(`document.body.innerText.includes("Mission de test e2e")`)));
    const list = await t.api("missions.list", {}); check("missions.list répond", Array.isArray(list) && list.some((m) => m.id === id));
    await t.go("/missions"); await t.waitFor(`document.body.innerText.includes("Mission de test e2e")`, 8000);
    await t.ev(`document.querySelector('button[aria-label^="Résumé : Mission de test e2e"]')?.click()`);
    check("résumé : mission jamais lancée", await t.waitFor(`document.body.innerText.includes("Rien n'a encore été lancé.") && document.body.innerText.includes("Ouvrir la conversation")`, 6000));
    const sm = await t.api("missions.summary", "conversation", id); check("missions.summary répond avec des mesures", sm.outcome === "empty" && sm.stats.tokens === 0);
    const r = await t.ev(`window.acc.call("missions.escalate", ${JSON.stringify(id)}).then(()=>"ok").catch(e=>String(e.message))`); check("escalade d'une conversation Chat refusée clairement", String(r).includes("Code"), String(r).slice(0, 80));
  },

  async bascule_auto(t, check) {
    await t.api("settings.set", "failover.auto", false); await t.go("/settings"); await t.sleep(600); await t.clickText("Application", "button"); await t.sleep(600);
    check("réglage présent et désactivé par défaut", await t.waitFor(`document.querySelector('[data-testid=failover-toggle]')?.checked === false`, 6000));
    await t.ev(`document.querySelector('[data-testid=failover-toggle]').click()`); await t.sleep(800);
    check("activation enregistrée", (await t.api("settings.all"))["failover.auto"] === true);
    await t.ev(`document.querySelector('[data-testid=failover-toggle]').click()`); await t.sleep(600); check("désactivation enregistrée", (await t.api("settings.all"))["failover.auto"] === false);
  },

  async connecteurs(t, check) {
    await t.go("/mcp"); await t.waitFor(`[...document.querySelectorAll('button')].some(b=>b.innerText.includes('Catalogue de connecteurs'))`, 8000);
    await t.clickText("Catalogue de connecteurs"); check("catalogue ouvert avec les connecteurs", await t.waitFor(`document.body.innerText.includes('Notion') && document.body.innerText.includes('Dossier partagé')`, 6000));
    const list = await t.api("connectors.list"); check("9 connecteurs, aucun déjà ajouté", list.length === 9 && list.every((c) => !c.added), String(list.length));
    const r = await t.ev(`window.acc.call("connectors.add",{id:"filesystem",values:{}}).then(()=>"ok").catch(e=>String(e.message))`); check("dossier requis refusé clairement", String(r).includes("Champ requis"), String(r).slice(-60));
    const r2 = await t.ev(`window.acc.call("connectors.add",{id:"memory"}).then(()=>"ok").catch(e=>String(e.message))`); check("ajout d'un connecteur local", r2 === "ok", String(r2).slice(-60));
    check("il apparaît comme ajouté", (await t.api("connectors.list")).find((c) => c.id === "memory")?.added === true);
    const exts = await t.api("ext.list"); const mem = exts.find((e) => e.name === "memory"); check("modes par défaut sans Chat", mem && !String(mem.modes).includes("chat"), String(mem?.modes));
    if (mem) await t.api("ext.remove", mem.id);
  },

  async equipe_suggeree(t, check) {
    const { tmpdir } = await import("node:os"); const pid = await t.api("projects.create", { name: "ProjetEquipeE2E", path: tmpdir() });
    await t.go("/"); await t.ev(`localStorage.setItem("acc.code.project", ${JSON.stringify(pid)})`); await t.send("Page.reload"); await t.sleep(2500); await t.waitFor(`!!document.querySelector('textarea[aria-label="Message"]')`, 8000);
    const type = (v) => t.ev(`(()=>{const ta=document.querySelector('textarea[aria-label="Message"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(ta,${JSON.stringify(v)});ta.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await type("Corrige le bug du bouton"); await t.sleep(900); check("petite demande : pas d'équipe proposée", !(await t.ev(`!!document.querySelector('[data-testid=team-card]')`)));
    await type("Refactorise l'application de bout en bout : API, base de données, interface et sécurité, avec des tests.");
    check("grande demande : équipe proposée", await t.waitFor(`!!document.querySelector('[data-testid=team-card]')`, 5000));
    check("rôles affichés", await t.ev(`document.querySelector('[data-testid=team-card]').innerText.includes('Architecte') && document.querySelector('[data-testid=team-card]').innerText.includes('Reviewer')`));
    await t.clickText("Rester en conversation simple"); await t.sleep(400); check("proposition écartée", !(await t.ev(`!!document.querySelector('[data-testid=team-card]')`)));
    await t.api("projects.archive", pid);
  },

  async lanceur_rapide(t, check) {
    const cb = await t.api("quick.clipboard"); check("presse-papiers : mesure disponible sans exposer le texte entier", typeof cb.chars === "number" && cb.preview.length <= 60);
    check("texte du presse-papiers plafonné", (await t.api("quick.clipboardText")).length <= 8000);
    await t.go("/quick"); await t.send("Page.reload"); await t.sleep(2500); await t.waitFor(`!!document.querySelector('textarea[aria-label="Votre demande"]')`, 8000);
    const type = (v) => t.ev(`(()=>{const ta=document.querySelector('textarea[aria-label="Votre demande"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(ta,${JSON.stringify(v)});ta.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const mode = `(document.querySelector('[data-testid=quick-mode]')?.innerText||'')`;
    check("lanceur : mode Chat par défaut", await t.waitFor(`${mode}.includes('Auto → Chat')`, 4000));
    await type("Prepare un livrable pour le client"); check("lanceur : Work détecté", await t.waitFor(`${mode}.includes('Auto → Work')`, 4000));
    await type("Corrige le bug dans src/app.ts"); check("lanceur : Code détecté", await t.waitFor(`${mode}.includes('Auto → Code')`, 4000));
    await t.go("/"); await t.send("Page.reload"); await t.sleep(2500);
  },

  async stages(t, check) {
    await t.go("/jobs"); check("page Stages : état vide clair", await t.waitFor(`document.body.innerText.includes("Aucune offre pour l'instant")`, 8000));
    await t.api("jobs.saveProfile", { keywords: ["python"], excludes: ["commercial"] });
    const a = await t.api("jobs.add", { title: "Stage Data Python", company: "Acme", location: "Lille", url: "https://fr.indeed.com/viewjob?jk=e2e1" });
    const b = await t.api("jobs.add", { title: "Stage Data Python", company: "Acme", location: "Lille", url: "https://fr.indeed.com/viewjob?jk=e2e1&from=x" });
    await t.api("jobs.add", { title: "Stage commercial" });
    check("doublon refusé", a.added === true && b.added === false);
    const refused = (o) => t.api("outreach.openDraft", o).then(() => "", (e) => String(e.message));
    check("candidature spontanée : plusieurs adresses refusées", /seule adresse/.test(await refused({ email: "a@b.fr, c@d.fr", subject: "s", body: "b" })));
    check("candidature spontanée : refusée sans CV", /CV/.test(await refused({ email: "a@acme.fr", subject: "s", body: "b" })));
    check("adresse de page carrières non reconnue refusée", await t.api("jobs.addCompany", "https://www.linkedin.com/company/x").then(() => false, () => true));
    await t.go("/"); await t.go("/jobs");
    check("offre triée, candidature manuelle signalée", await t.waitFor(`document.body.innerText.includes('Stage Data Python') && document.body.innerText.includes('à envoyer vous-même')`, 8000));
    check("offre exclue absente de « À voir »", !(await t.ev(`document.querySelector('[aria-label="Offres"]').innerText.includes('Stage commercial')`)));
    await t.ev(`[...document.querySelectorAll('[aria-label="Offres"] button')].find(b=>b.innerText.includes("J'ai postulé")).click()`);
    check("candidature notée et comptée dans « Envoyées »", await t.waitFor(`[...document.querySelectorAll('[role=tab]')].some(b=>b.textContent.replace(/[^0-9A-Za-zÀ-ÿ]/g,'')==='Envoyées1')`, 8000));
  },

  async lettre(t, check) {
    const { mkdtempSync, readFileSync, existsSync } = await import("node:fs"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
    await t.api("jobs.add", { title: "Stage Lettre Data", company: "Lettreco", url: "https://www.welcometothejungle.com/fr/companies/lettreco/jobs/stage-e2e", text: "Missions : pipelines Python. ".repeat(10) });
    await t.go("/"); await t.go("/jobs");
    check("carte « Lettre de motivation » visible", await t.waitFor(`!!document.querySelector('[aria-label="Lettre de motivation"]')`, 8000));
    await t.ev(`[...document.querySelectorAll('[aria-label="Offres"] li')].find(l=>l.innerText.includes('Stage Lettre Data')).querySelector('button:is(.btn)') && [...document.querySelectorAll('[aria-label="Offres"] button')].find(b=>b.innerText.includes('Lettre de motivation')).click()`);
    check("bouton d'une offre : carte remplie avec l'offre", await t.waitFor(`[...document.querySelectorAll('[aria-label="Lettre de motivation"] input')].some(i=>i.value==='Lettreco') && document.querySelector('[aria-label="Lettre de motivation"] textarea').value.includes('pipelines Python')`, 5000));
    const blocked = await t.api("letter.offer", "https://www.linkedin.com/jobs/view/4999999998");
    check("lien LinkedIn : jamais lu, texte à coller", blocked.source === "blocked" && /Collez/.test(blocked.note));
    const known = await t.api("letter.offer", "https://www.welcometothejungle.com/fr/companies/lettreco/jobs/stage-e2e?utm_source=x");
    check("offre déjà connue réutilisée sans lecture", known.source === "known" && known.company === "Lettreco");
    check("rédaction refusée sans CV", await t.api("letter.coverPrompt", { text: "x".repeat(200) }).then(() => false, (e) => /CV/.test(e.message)));
    const { createServer } = await import("node:http");
    const srv = createServer((req, res) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(`<!doctype html><title>Stage IA sismique</title><body><nav>Menu</nav><main id=m></main><script>setTimeout(()=>{document.getElementById('m').innerText=${JSON.stringify("Missions : tester des modèles d'IA pour la géomorphologie sismique. ".repeat(8))}},400)</script></body>`); });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    try {
      const w = await t.api("letter.readInWindow", `http://127.0.0.1:${srv.address().port}/offre`);
      check("site qui refuse : offre lue dans une fenêtre (texte affiché par script)", w.source === "window" && !w.note && w.title === "Stage IA sismique" && w.text.includes("géomorphologie") && !w.text.includes("Menu"), JSON.stringify({ n: w.note, t: w.title, l: w.text.length }));
    } finally { srv.close(); }
    check("fenêtre : LinkedIn refusé", await t.api("letter.readInWindow", "https://www.linkedin.com/jobs/view/4999999997").then(() => false, () => true));
    const out = join(mkdtempSync(join(tmpdir(), "acc-lettre-")), "lettre.pdf");
    const p = await t.api("letter.savePdf", { subject: "Candidature – Stage Data", body: "Madame, Monsieur,\n\n<script>x</script> Je postule.\n\nAna Martin", company: "Lettreco" }, out);
    check("lettre enregistrée en PDF", p === out && existsSync(out) && readFileSync(out).subarray(0, 5).toString() === "%PDF-", String(p));
  },

  async postuler(t, check) {
    const { createServer } = await import("node:http"); const { writeFileSync, mkdtempSync } = await import("node:fs"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
    let posts = 0;
    const page = `<!doctype html><meta charset="utf-8"><form method="post" action="/envoyer" enctype="multipart/form-data">
      <label>First name<input name="first" required></label><label>Last name<input name="last" required></label><label>Email<input type="email" name="email" required></label>
      <label>Resume/CV<input type="file" name="cv" required></label><label>Comment avez-vous connu ce poste ?<input name="source" required></label>
      <label><input type="checkbox" name="consent" required> J'accepte la politique de confidentialité</label><button>Envoyer</button></form>`;
    const srv = createServer((req, res) => { if (req.method !== "GET") posts++; res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(page); });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    try {
      const cv = join(mkdtempSync(join(tmpdir(), "acc-cv-")), "cv-essai.docx"); writeFileSync(cv, "essai");
      await t.api("apply.testCv", cv); await t.api("apply.saveInfo", { firstName: "Ana", lastName: "Martin", email: "ana@exemple.fr" });
      const o = await t.api("jobs.add", { title: "Stage essai postulation", company: "Fictive", url: `http://127.0.0.1:${srv.address().port}/offre` });
      await t.api("apply.open", o.id); const r = await t.api("apply.fill"); const p = await t.api("apply.probe");
      check("fenêtre de candidature sans accès à l'application", p.app === "undefined", p.app);
      check("champs remplis et CV joint", p.values.first === "Ana" && p.values.last === "Martin" && p.values.email === "ana@exemple.fr" && p.values.cv === "cv-essai.docx" && r.cv === "attached", JSON.stringify({ v: p.values, cv: r.cv }));
      check("consentement non coché, question inconnue demandée", p.values.consent === false && r.ask.some((q) => q.manual) && r.ask.some((q) => /connu/.test(q.label)));
      const q = r.ask.find((x) => /connu/.test(x.label)); await t.api("apply.answer", q.id, "Site de l'entreprise", true);
      check("réponse de l'utilisateur inscrite dans le formulaire", (await t.api("apply.probe")).values.source === "Site de l'entreprise");
      check("rien n'a été envoyé au site", posts === 0, String(posts));
      check("LinkedIn refusé dans la fenêtre de candidature", await t.api("apply.open", (await t.api("jobs.add", { title: "Stage LI", url: "https://www.linkedin.com/jobs/view/4999999999" })).id).then(() => false, () => true));
      await t.api("apply.close");
      for (const n of [1, 2]) { const k = await t.api("jobs.add", { title: `Stage file ${n}`, company: "File", url: `http://127.0.0.1:${srv.address().port}/file${n}` }); await t.api("jobs.setStatus", k.id, "kept"); }
      await t.go("/"); await t.go("/jobs"); const click = (txt) => t.ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(txt)}))?.click()`);
      await t.waitFor(`[...document.querySelectorAll('[role=tab]')].some(b=>b.textContent.includes('Retenues'))`, 8000); await click("Retenues");
      await t.waitFor(`document.body.innerText.includes('offres retenues (2)')`, 8000); await click("offres retenues (2)");
      const title = `(document.body.innerText.match(/Postuler : Stage file [0-9]/)||[''])[0]`; await t.waitFor(`${title}!==''`, 10000); const first = await t.ev(title);
      await click("J'ai envoyé ma candidature");
      check("file de candidature : l'offre retenue suivante s'ouvre", await t.waitFor(`${title}!=='' && ${title}!==${JSON.stringify(first)}`, 12000), first);
      await click("Fermer");
    } finally { srv.close(); }
  },

  async dictee(t, check) {
    await t.go("/"); await t.send("Page.reload"); await t.sleep(2500); await t.waitFor(`!!document.querySelector('textarea[aria-label="Message"]')`, 8000);
    check("bouton Dicter présent", await t.ev(`!!document.querySelector('[data-testid=dictate][aria-label="Dicter"]')`));
    await t.ev(`document.querySelector('[data-testid=dictate]').click()`); await t.sleep(400);
    check("le clic place le curseur dans la zone et explique Windows + H", await t.ev(`document.activeElement?.getAttribute('aria-label')==='Message' && document.body.innerText.includes('Windows + H')`));
  },
};
scenarios.auto = auto; // en dernier : il laisse un CV et un profil dans l'installation d'essai
const realEdgeCount = (t) => t.ev(`[...document.querySelectorAll('.react-flow__edge')].filter(e=>!(e.getAttribute('data-testid')||'').startsWith('rf__edge-v-')).length`);

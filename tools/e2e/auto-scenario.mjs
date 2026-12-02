// Candidature automatique de bout en bout sur un FAUX site local (aucun envoi à une vraie entreprise).
import { createServer } from "node:http"; import { writeFileSync, mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";

const head = `<!doctype html><meta charset="utf-8"><style>body{font:16px sans-serif;padding:20px}label{display:block;margin:10px 0}.opt{border:1px solid #ccc;padding:6px;cursor:pointer}</style>`;
const step1 = `${head}<form method="get" action="/etape2"><h1>Postuler</h1>
  <label>First name *<input name="first" required></label><label>Last name *<input name="last" required></label><label>Email *<input type="email" name="email" required></label>
  <label>Resume/CV *<input type="file" name="cv"></label>
  <fieldset><legend>Are you legally authorized to work in France? *</legend><label><input type="radio" name="auth" value="yes" required> Yes</label><label><input type="radio" name="auth" value="no"> No</label></fieldset>
  <fieldset><legend>Gender</legend><label><input type="radio" name="gender" value="f"> Female</label><label><input type="radio" name="gender" value="m"> Male</label><label><input type="radio" name="gender" value="x"> Prefer not to say</label></fieldset>
  <label>Why do you want this internship? *<textarea name="why" required></textarea></label>
  <label><input type="checkbox" name="consent" required> I agree to the processing of my personal data for this application *</label>
  <label><input type="checkbox" name="mkt"> Contact me about future job opportunities</label>
  <button type="button" onclick="location.href='/etape2'">Cancel</button><button>Next</button></form>`;
const step2 = (extra = "") => `${head}<form method="post" action="/envoyer"><h1>Dernière étape</h1>
  <label>Country *<input name="country" role="combobox" aria-autocomplete="list" autocomplete="off" oninput="show(this)" required><span id="sel"></span></label><div id="list"></div>${extra}
  <button type="submit">Submit application</button></form>
  <script>function show(i){const l=document.getElementById('list');l.innerHTML='';for(const c of ['France','Franconia','Finland'])if(c.toLowerCase().startsWith(i.value.toLowerCase())&&i.value){const d=document.createElement('div');d.setAttribute('role','option');d.className='opt';d.textContent=c;d.onclick=()=>{i.value=c;document.getElementById('sel').textContent=c;l.innerHTML=''};l.appendChild(d)}}</script>`;
const thanks = `${head}<h1>Thank you for applying!</h1><p>Your application has been submitted.</p>`;

export const auto = async (t, check) => {
  const posts = { ok: 0, silent: 0, captcha: 0, unknown: 0 }; let q1 = "";
  const srv = createServer((req, res) => {
    const u = new URL(req.url, "http://x"); const kind = u.pathname.split("/")[1]; const send = (h) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(h); };
    if (req.method === "POST") { req.resume(); const ref = req.headers.referer ?? ""; const k = /\/(silent|captcha|unknown)\//.test(ref) ? RegExp.$1 : "ok"; posts[k]++; return k === "silent" ? send(`${head}<h1>Voilà</h1>`) : send(thanks); }
    const v = u.pathname.match(/^\/(silent|captcha|unknown|ok)\/?(.*)$/); const mode = v?.[1] ?? "ok"; const rest = v?.[2] ?? "";
    if (rest === "etape2" && mode === "ok") q1 = u.search;
    if (rest === "etape2") return send(step2(mode === "captcha" ? `<iframe src="https://newassets.hcaptcha.com/captcha/v1/x/static/hcaptcha.html" width="300" height="80"></iframe>` : "").replace('action="/envoyer"', `action="/${mode}/envoyer"`));
    send((mode === "unknown" ? step1.replace("</form>", `<label>Quel est votre numéro de sécurité sociale ? *<input name="nir" required></label></form>`) : step1).replace('action="/etape2"', `action="/${mode}/etape2"`).replace("location.href='/etape2'", `location.href='/${mode}/etape2'`));
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const cv = join(mkdtempSync(join(tmpdir(), "acc-cv-")), "cv-essai.docx"); writeFileSync(cv, "essai");
    await t.api("apply.testCv", cv); await t.api("apply.saveInfo", { firstName: "Ana", lastName: "Martin", email: "ana@exemple.fr" });
    await t.api("apply.saveBank", { authorization: "Oui", motivation: "Je cherche un stage pour appliquer mes compétences en data." });
    await t.api("auto.stub", { "france": "Oui", "authorized": "Oui", "country": "France" });
    const offer = async (mode) => { const o = await t.api("jobs.add", { title: `Stage ${mode}`, company: "Fictive " + mode, url: `${base}/${mode}/` }); await t.api("jobs.setStatus", o.id, "kept"); return o.id; };
    const refused = (id) => t.api("auto.one", id).then(() => "", (e) => String(e.message));
    const ids = { ok: await offer("ok"), silent: await offer("silent"), captcha: await offer("captcha"), unknown: await offer("unknown") };

    check("refusé tant que le mode automatique est désactivé", /désactivé/.test(await refused(ids.ok)));
    await t.api("auto.save", { enabled: true });
    const r = await t.api("auto.one", ids.ok);
    check("candidature envoyée après la page de confirmation", r.state === "sent", JSON.stringify(r));
    const q = new URLSearchParams(q1); check("étape 1 : choix Oui, diversité = ne pas répondre, consentement obligatoire coché, marketing non coché", q.get("auth") === "yes" && q.get("gender") === "x" && q.get("consent") === "on" && !q.has("mkt") && q.get("first") === "Ana" && /compétences/.test(q.get("why") ?? ""), q1);
    check("un seul envoi au site", posts.ok === 1, JSON.stringify(posts));
    check("offre marquée envoyée", (await t.api("jobs.list")).find((o) => o.id === ids.ok).status === "applied");
    check("pas de deuxième envoi de la même offre", /déjà envoyée|retenues/.test(await refused(ids.ok)));

    const c = await t.api("auto.one", ids.captcha);
    check("captcha : l'agent s'arrête sans rien envoyer", c.state === "park" && /captcha/i.test(c.reason) && posts.captcha === 0, JSON.stringify({ c, posts }));
    const u = await t.api("auto.one", ids.unknown);
    check("question obligatoire sans réponse sûre : offre mise de côté, rien envoyé", u.state === "park" && /sécurité sociale/.test(u.reason) && posts.unknown === 0, JSON.stringify({ u, posts }));
    const s = await t.api("auto.one", ids.silent);
    check("envoi non confirmé : pas marqué envoyé, pas de renvoi", s.state === "park" && /non confirmé/.test(s.reason) && posts.silent === 1, JSON.stringify({ s, posts }));
    check("l'offre non confirmée reste « retenue »", (await t.api("jobs.list")).find((o) => o.id === ids.silent).status === "kept");
    const log = await t.api("auto.log"); check("journal des essais", log[ids.ok]?.state === "sent" && log[ids.captcha]?.state === "park");
    const again = await t.api("auto.one", ids.silent); check("aucune limite de nombre : une autre offre peut être tentée", again.state === "park" || again.state === "sent");
    await t.go("/"); await t.go("/jobs"); check("carte « Agent automatique » affichée, avec « À finir par vous »", await t.waitFor(`document.body.innerText.includes('Agent automatique') && document.body.innerText.includes('À finir par vous')`, 8000));
    await t.api("apply.close"); await t.api("auto.save", { enabled: false }); await t.api("auto.stub", null);
    for (const id of Object.values(ids)) await t.api("jobs.setStatus", id, "dismissed"); // ne pas fausser les autres scénarios
  } finally { srv.close(); }
};

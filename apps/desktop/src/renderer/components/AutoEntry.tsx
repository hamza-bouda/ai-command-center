import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Sparkles, ChevronDown, MessageSquare, Briefcase, Code2, BookmarkPlus } from "lucide-react";
import { Modal } from "../ui"; import type { RecipePick } from "./RecipeGallery"; import { api } from "../api"; import { useData } from "../hooks"; import { toast } from "../overlay";
import { useDefaultConfig, PROVIDER_LABEL, type AIConfig, type Mode } from "./AIModelConfiguration"; import { Composer, type Attach } from "./Composer"; import { useAttachFlow } from "./attachFlow"; import { useImageInput } from "./imageInput";

const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
const LS = "acc.code.project"; const lsGet = () => { try { return localStorage.getItem(LS) ?? ""; } catch { return ""; } }; const lsSet = (v: string) => { try { localStorage.setItem(LS, v); } catch { /* ok */ } };
const MODE_LABEL: Record<Mode, string> = { chat: "Chat", work: "Work", code: "Code" }; const MODE_ICON: Record<Mode, any> = { chat: MessageSquare, work: Briefcase, code: Code2 };
interface Decision { mode: Mode; projectId?: string; forced: boolean; needsProject?: "choose" | "add"; reason: string }

/** Entrée unique de l'accueil : l'application déduit le mode (règles locales, aucun token) ; l'utilisateur peut forcer Chat, Work ou Code. */
export function AutoEntry({ preset }: { preset?: (RecipePick & { nonce: number }) | null }) {
  const nav = useNavigate(); const [text, setText] = useState(""); const [attach, setAttach] = useState<Attach[]>([]); const af = useAttachFlow(setAttach); const [imgs, setImgs] = useState<{ name: string; mime: string; data: string }[]>([]); const im = useImageInput(setImgs);
  const [cfg, setCfg, ready] = useDefaultConfig("chat"); const [touched, setTouched] = useState(false); const [busy, setBusy] = useState(false);
  const [forcedMode, setForcedMode] = useState<Mode | null>(null); const [forcedProject, setForcedProject] = useState<string | null>(null); const [menu, setMenu] = useState(false);
  const { data: projects } = useData<any[]>("projects.list", [], { events: /project/ }); const { data: defs } = useData<any>("ai.defaults", []);
  const [dec, setDec] = useState<Decision>({ mode: "chat", forced: false, reason: "" }); const seq = useRef(0);
  useEffect(() => { const n = ++seq.current; const t = setTimeout(() => { api("intent.route", { text, hasDocuments: attach.length > 0, hasImages: imgs.length > 0, forcedMode, forcedProjectId: forcedProject, lastProjectId: lsGet() }).then((d: Decision) => { if (n === seq.current) setDec(d); }).catch(() => {}); }, 150); return () => clearTimeout(t); }, [text, attach.length, imgs.length, forcedMode, forcedProject, projects]);

  const [hint, setHint] = useState(""); const [saving, setSaving] = useState(false); const [recipeTitle, setRecipeTitle] = useState("");
  useEffect(() => { if (!preset) return; setText(preset.text); setForcedMode(preset.mode === "chat" ? null : preset.mode); setForcedProject(null); setHint(preset.needs === "document" ? "Joignez votre document (trombone ou glisser-déposer), puis envoyez." : preset.needs === "project" ? "Cette recette travaille sur un projet : vérifiez le projet dans la pastille." : ""); }, [preset?.nonce]);
  useEffect(() => { if (attach.length) setHint((h) => (h.startsWith("Joignez") ? "" : h)); }, [attach.length]);
  const [est, setEst] = useState<{ level: string; message: string } | null>(null); const estSeq = useRef(0);
  useEffect(() => { const n = ++estSeq.current; if (!text.trim() || !ready) { setEst(null); return; }
    const t = setTimeout(async () => { try { let r = await api("estimate.run", dec.mode, cfg.provider); if (r.advice.level === "blocked" && !touched) { const adv = await api("router.advice", cfg.provider); if (adv.recommended && adv.recommended !== cfg.provider) { const r2 = await api("estimate.run", dec.mode, adv.recommended); r = { advice: { ...r2.advice, message: `${PROVIDER_LABEL[cfg.provider]} est limité : ${PROVIDER_LABEL[adv.recommended as keyof typeof PROVIDER_LABEL]} sera utilisé. ${r2.advice.message}` } }; } } if (n === estSeq.current) setEst(r.advice); } catch { if (n === estSeq.current) setEst(null); } }, 500);
    return () => clearTimeout(t); }, [text.trim() ? dec.mode : "", cfg.provider, ready, touched, !!text.trim()]);
  const saveRecipe = async () => { try { await api("recipes.saveCustom", { title: recipeTitle, prompt: text, mode: dec.mode }); toast("Recette enregistrée dans « Mes recettes ».", "success"); window.dispatchEvent(new Event("acc-recipes")); setSaving(false); setRecipeTitle(""); } catch (e: any) { toast(errMsg(e), "error"); } };
  const go = async () => {
    const msg = text.trim(); if (!msg || busy || !ready) return;
    if (dec.mode === "code" && dec.needsProject === "add") { toast("Le mode Code a besoin d'un projet (un dossier local). Ajoutez-en un, puis revenez.", "info"); nav("/projects?new=1"); return; }
    if (dec.mode === "code" && dec.needsProject === "choose") { setMenu(true); toast("Plusieurs projets : choisissez celui à utiliser dans la pastille « Auto ».", "info"); return; }
    setBusy(true);
    try {
      // Fournisseur : celui du mode ; s'il est limité ou indisponible, celui que recommande le routeur (jamais de contournement d'abonnement).
      let c: AIConfig = cfg;
      if (!touched) { const adv = await api("router.advice", cfg.provider); const d = defs?.[dec.mode]; c = d?.provider && d.provider === adv.recommended ? { provider: d.provider, model: d.model ?? null, effort: d.effort ?? null } : adv.recommended && adv.recommended !== cfg.provider ? { provider: adv.recommended, model: null, effort: null } : cfg; if (adv.recommended && adv.recommended !== cfg.provider) toast(`${PROVIDER_LABEL[cfg.provider]} est limité ou indisponible : ${PROVIDER_LABEL[adv.recommended as keyof typeof PROVIDER_LABEL]} est utilisé.`, "info"); }
      if (dec.mode === "work") {
        const id = await api("work.create", { title: msg.replace(/\s+/g, " ").slice(0, 60), goal: msg, provider: c.provider, model: c.model, effort: c.effort }); const w = await api("work.get", id);
        nav(`/work?open=${id}`); const r = await api("conv.send", w.conversation_id, msg, c, attach, imgs); if (r?.notice) toast(r.notice, "info");
      } else {
        const code = dec.mode === "code"; if (code && dec.projectId) lsSet(dec.projectId);
        const id = await api("conv.create", { mode: dec.mode, submode: code ? "direct" : undefined, provider: c.provider, model: c.model, effort: c.effort, projectId: code ? dec.projectId : undefined });
        nav(`/${dec.mode}?open=${id}`); const r = await api("conv.send", id, msg, c, attach, imgs); if (r?.notice) toast(r.notice, "info");
      }
      setText(""); setAttach([]); setImgs([]);
    } catch (e: any) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };

  const I = MODE_ICON[dec.mode]; const proj = projects?.find((p) => p.id === dec.projectId);
  const label = dec.forced ? MODE_LABEL[dec.mode] : `Auto → ${MODE_LABEL[dec.mode]}`;
  return <div className="anim-page">{af.element}
    <Composer value={text} onChange={setText} onSend={go} sending={busy} placeholder="Que voulez-vous faire ? Écrivez, déposez un document ou une image…" mode={dec.mode} cfg={cfg} onCfg={(c) => { setTouched(true); setCfg(c); }} rows={3} autoFocus canAttach
      attachments={attach} images={imgs} onAttach={() => void af.add()} onPasteImages={(f) => void im.paste(f)} onCapture={() => void im.capture()}
      onDropFiles={(files) => void af.drop(files, async (paths) => { try { const f = await api("doc.images", paths); if (f?.length) setImgs((i) => [...i, ...f].slice(0, 4)); } catch (e: any) { toast(errMsg(e), "error"); } })}
      onImage={async () => { try { const f = await api("dialog.images"); if (f?.length) setImgs([...imgs, ...f].slice(0, 4)); } catch (e: any) { toast(errMsg(e), "error"); } }}
      onRemoveAttach={(i) => setAttach(attach.filter((_, j) => j !== i))} onRemoveImage={(i) => setImgs(imgs.filter((_, j) => j !== i))} />
    <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
      <button type="button" className="chip" aria-expanded={menu} aria-label={`Destination : ${label}. Cliquer pour changer.`} onClick={() => setMenu(!menu)}><Sparkles size={13} className="text-accent" aria-hidden /><I size={13} aria-hidden /><span>{label}{dec.mode === "code" && proj ? ` · ${proj.name}` : ""}</span><ChevronDown size={12} className="text-muted" aria-hidden /></button>
      {text.trim().length >= 10 && <button type="button" className="chip" onClick={() => { setRecipeTitle(text.trim().split(/\s+/).slice(0, 6).join(" ")); setSaving(true); }}><BookmarkPlus size={13} aria-hidden />Enregistrer comme recette</button>}
      <span className="text-muted" role="status">{hint || (text.trim() || attach.length || imgs.length ? dec.reason : "Le mode est choisi pour vous selon votre message.")}</span></div>
    <Modal open={saving} onClose={() => setSaving(false)} title="Enregistrer comme recette" footer={<><button className="btn" onClick={() => setSaving(false)}>Annuler</button><button className="btn btn-primary" disabled={!recipeTitle.trim()} onClick={() => void saveRecipe()}>Enregistrer</button></>}>
      <form onSubmit={(e) => { e.preventDefault(); if (recipeTitle.trim()) void saveRecipe(); }}><label className="label" htmlFor="recipe-title">Nom de la recette</label><input id="recipe-title" className="input" autoFocus value={recipeTitle} onChange={(e) => setRecipeTitle(e.target.value)} maxLength={80} /><p className="text-xs text-muted mt-2">Le message actuel et son mode ({MODE_LABEL[dec.mode]}) seront réutilisables en un clic depuis l'accueil.</p></form></Modal>
    {est && <p className={`mt-1.5 text-xs ${est.level === "warning" || est.level === "blocked" ? "text-warning" : "text-muted"}`} role="status" data-testid="estimate">{est.message}</p>}
    {menu && <div className="mt-2 card p-3 flex flex-wrap items-center gap-2 anim-fade" role="group" aria-label="Choisir la destination">
      <button type="button" className={`btn btn-sm ${!forcedMode ? "btn-primary" : ""}`} onClick={() => { setForcedMode(null); setForcedProject(null); }}><Sparkles size={13} />Auto</button>
      {(["chat", "work", "code"] as Mode[]).map((m) => { const M = MODE_ICON[m]; return <button key={m} type="button" className={`btn btn-sm ${forcedMode === m ? "btn-primary" : ""}`} onClick={() => setForcedMode(m)}><M size={13} />{MODE_LABEL[m]}</button>; })}
      {dec.mode === "code" && !!projects?.length && <label className="flex items-center gap-2 ml-2 text-xs text-muted">Projet<select className="input !h-8 !py-0" value={dec.projectId ?? ""} onChange={(e) => { setForcedProject(e.target.value || null); if (!forcedMode) setForcedMode("code"); }}>{!dec.projectId && <option value="">Choisir…</option>}{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    </div>}
  </div>;
}

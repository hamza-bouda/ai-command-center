import { useEffect, useState } from "react";
import { Loader2, Wand2, AppWindow, Check, Bot } from "lucide-react"; import { useData } from "../hooks";
import { api } from "../api"; import { toast } from "../overlay"; import { Modal } from "../ui";

interface Question { id: string; label: string; type: string; required: boolean; options: string[]; sensitive: boolean; manual: boolean }
interface Report { host: string; fields: number; frames: number; filled: string[]; cv: "attached" | "missing" | "failed" | "none"; ask: Question[] }
const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
const FIELDS: [string, string][] = [["firstName", "Prénom"], ["lastName", "Nom"], ["email", "E-mail"], ["phone", "Téléphone"], ["linkedin", "LinkedIn"], ["github", "GitHub"], ["city", "Ville"], ["school", "École"]];
const CV_TEXT = { attached: "CV joint.", missing: "CV non joint : ajoutez de nouveau votre CV dans la page Stages.", failed: "CV non joint : ajoutez-le dans la fenêtre de candidature.", none: "Pas de champ CV reconnu sur cette page." };

/** Panneau de candidature : mes informations, remplissage de la page ouverte, questions restantes. L'envoi se fait sur le site. */
export function ApplyPanel({ offer, onClose, onApplied }: { offer: { id: string; title: string; company: string } | null; onClose: () => void; onApplied: (id: string) => void }) {
  const [info, setInfo] = useState<Record<string, string>>({}); const [report, setReport] = useState<Report | null>(null); const [busy, setBusy] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({}); const [keep, setKeep] = useState<Record<string, boolean>>({});
  useEffect(() => { if (!offer) return; setReport(null); setValues({}); setKeep({}); void api("apply.info").then((r) => setInfo(r.info)); }, [offer?.id]);
  const { data: auto } = useData<{ enabled: boolean }>("auto.settings");
  // Le remplissage part tout seul une fois la page chargée (une seconde fois si le formulaire n'était pas encore affiché).
  useEffect(() => {
    if (!offer) return; let alive = true; const run = async (retry: boolean) => { try { await api("apply.saveInfo", info); const r: Report = await api("apply.fill"); if (!alive) return; setReport(r); if (!r.fields && retry) setTimeout(() => void run(false), 4000); } catch { /* fenêtre pas prête : le bouton reste disponible */ } };
    const t = setTimeout(() => void run(true), 3500); return () => { alive = false; clearTimeout(t); };
  }, [offer?.id]);
  const agent = async () => { if (!offer) return; setBusy(true); try { await api("jobs.setStatus", offer.id, "kept"); const r = await api("auto.one", offer.id, true); toast(r.state === "sent" ? "Candidature envoyée." : `À finir par vous : ${r.reason}`, r.state === "sent" ? "success" : "info"); if (r.state === "sent") { onApplied(offer.id); onClose(); } } catch (e: any) { toast(errMsg(e), "error"); } finally { setBusy(false); } };
  const act = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } catch (e: any) { toast(errMsg(e), "error"); } finally { setBusy(false); } };
  const fill = () => act(async () => { await api("apply.saveInfo", info); setReport(await api("apply.fill")); });
  const answer = (q: Question) => act(async () => { const r = await api("apply.answer", q.id, values[q.id] ?? "", !!keep[q.id]); setReport((cur) => cur && { ...cur, ask: cur.ask.filter((x) => x.id !== q.id), filled: [...cur.filled, q.label] }); if (r.remembered) toast("Réponse retenue pour les prochaines candidatures.", "success"); });
  const close = () => { void api("apply.close"); onClose(); };
  return <Modal open={!!offer} onClose={close} title={offer ? `Postuler : ${offer.title}`.slice(0, 90) : "Postuler"} footer={<><button className="btn" onClick={close}>Fermer</button><button className="btn" disabled={busy} onClick={() => void act(() => api("apply.show"))}><AppWindow size={14} />Voir le formulaire</button>{auto?.enabled && <button className="btn btn-primary" disabled={busy || !offer} onClick={() => void agent()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Bot size={14} />}Laisser l'agent finir et envoyer</button>}<button className="btn btn-primary" disabled={!offer} onClick={() => { if (offer) { onApplied(offer.id); close(); } }}><Check size={14} />J'ai envoyé ma candidature</button></>}>
    <div className="space-y-3 max-h-[60vh] overflow-auto">
      <p className="text-xs text-muted">1. Vérifiez vos informations. 2. Dans la fenêtre du site, ouvrez le formulaire. 3. Cliquez sur « Remplir cette page » (à refaire à chaque étape). 4. Relisez, puis envoyez vous-même sur le site.</p>
      <div className="grid gap-2 grid-cols-2">{FIELDS.map(([k, label]) => <label key={k} className="block"><span className="label">{label}</span><input className="input" value={info[k] ?? ""} onChange={(e) => setInfo({ ...info, [k]: e.target.value })} /></label>)}</div>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void fill()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />}Remplir cette page</button>
      {report && <div role="status" className="text-xs space-y-1" data-testid="apply-report">
        <p><span className="font-medium">{report.host}</span> : {report.filled.length} champ(s) rempli(s){report.filled.length ? ` (${report.filled.join(", ")})` : ""}. {CV_TEXT[report.cv]}</p>
        {!report.fields && <p className="text-warning">Aucun champ trouvé. Ouvrez d'abord le formulaire sur le site{report.frames ? " ; s'il est dans un cadre intégré, remplissez-le à la main" : ""}.</p>}</div>}
      {!!report?.ask.length && <div className="space-y-2"><h3 className="text-[13px] font-semibold">Il reste à compléter</h3>
        {report.ask.map((q) => <div key={q.id} className="card p-2.5"><p className="text-xs font-medium break-words">{q.label}{q.required ? " (obligatoire)" : ""}</p>
          {q.manual ? <p className="text-2xs text-muted mt-1">À cocher ou choisir vous-même dans la fenêtre de candidature.</p> : <div className="flex gap-2 mt-1.5 items-start flex-wrap">
            {q.options.length ? <select className="input flex-1" aria-label={q.label} value={values[q.id] ?? ""} onChange={(e) => setValues({ ...values, [q.id]: e.target.value })}><option value="">Choisir…</option>{q.options.map((o) => <option key={o}>{o}</option>)}</select>
              : <textarea className="input flex-1" rows={q.type === "textarea" ? 4 : 1} aria-label={q.label} value={values[q.id] ?? ""} onChange={(e) => setValues({ ...values, [q.id]: e.target.value })} />}
            <button type="button" className="btn btn-sm" disabled={busy || !values[q.id]?.trim()} onClick={() => void answer(q)}>Remplir</button>
            {!q.sensitive && <label className="text-2xs text-muted flex items-center gap-1 w-full"><input type="checkbox" checked={!!keep[q.id]} onChange={(e) => setKeep({ ...keep, [q.id]: e.target.checked })} />Retenir cette réponse</label>}</div>}</div>)}</div>}
    </div></Modal>;
}

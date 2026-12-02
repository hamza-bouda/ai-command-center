import { useState } from "react";
import { Bot, Square, Play, RotateCcw, AppWindow } from "lucide-react";
import { api, ago } from "../api"; import { useData } from "../hooks"; import { toast } from "../overlay";

interface Settings { enabled: boolean; dailyCap: number }
interface Rec { offerId: string; state: "sent" | "park" | "error"; reason: string; at: string }
interface Status { running: boolean; current: string | null; results: { offerId: string; title: string; state: string; reason: string }[] }
const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** Agent automatique : l'utilisateur retient les offres, l'agent remplit, répond et envoie. Il s'arrête et rend la main au moindre doute. */
export function AutoAgent({ kept, titleOf, onChanged }: { kept: number; titleOf: (id: string) => string; onChanged: () => void }) {
  const { data: s, reload: reloadSettings } = useData<Settings>("auto.settings"); const { data: st, reload: reloadStatus } = useData<Status>("auto.status", [], { every: 3000 });
  const { data: log, reload: reloadLog } = useData<Record<string, Rec>>("auto.log", [], { every: 5000 }); const [busy, setBusy] = useState(false);
  const act = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); } catch (e: any) { toast(errMsg(e), "error"); } finally { setBusy(false); reloadSettings(); reloadStatus(); reloadLog(); onChanged(); } };
  if (!s) return null;
  const parked = Object.values(log ?? {}).filter((r) => r.state !== "sent").sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  const sent = Object.values(log ?? {}).filter((r) => r.state === "sent").length;
  return <section className="card p-4 mt-4" aria-label="Agent automatique">
    <div className="flex items-center gap-3 flex-wrap"><h2 className="text-[15px] font-semibold flex items-center gap-2"><Bot size={16} />Agent automatique</h2>
      <span className="text-xs text-muted">Vous retenez les offres ; l'agent remplit, répond (d'après votre CV, votre profil et vos réponses types) et envoie. {sent ? `${sent} envoyée(s) à ce jour.` : ""}</span></div>
    <div className="flex items-center gap-4 flex-wrap mt-3">
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={s.enabled} disabled={busy} onChange={(e) => void act(() => api("auto.save", { enabled: e.target.checked }))} />Mode automatique activé</label>
      <label className="flex items-center gap-2 text-[13px]">Maximum par jour<input className="input w-16" type="number" min={1} max={40} defaultValue={s.dailyCap} onBlur={(e) => void act(() => api("auto.save", { dailyCap: Number(e.target.value) }))} /></label>
      {st?.running ? <button type="button" className="btn btn-sm ml-auto" onClick={() => void act(() => api("auto.stop"))}><Square size={13} />Arrêter après l'offre en cours</button>
        : <button type="button" className="btn btn-primary btn-sm ml-auto" disabled={busy || !s.enabled || !kept} onClick={() => void act(async () => { await api("auto.start"); toast("L'agent travaille sur vos offres retenues.", "info"); })}><Play size={13} />Lancer l'agent ({kept} offre{kept > 1 ? "s" : ""} retenue{kept > 1 ? "s" : ""})</button>}
    </div>
    {!s.enabled && <p className="text-2xs text-muted mt-2">Activer ce mode vous autorise à laisser l'agent envoyer vos candidatures. Vous pouvez le désactiver à tout moment ; l'agent n'agit que sur les offres de l'onglet « Retenues ».</p>}
    {st?.running && <p role="status" className="text-xs mt-2">En cours : {st.current ?? "…"} {st.results.length ? `(${st.results.filter((r) => r.state === "sent").length} envoyée(s), ${st.results.filter((r) => r.state !== "sent").length} à finir)` : ""}</p>}
    {!!parked.length && <div className="mt-3"><h3 className="text-[13px] font-semibold">À finir par vous</h3><ul className="mt-1 space-y-1">{parked.map((r) => <li key={r.offerId} className="text-xs flex items-start gap-2 flex-wrap"><span className="font-medium">{titleOf(r.offerId)}</span><span className="text-muted flex-1 min-w-[200px]">{r.reason} · {ago(r.at)}</span>
      <button type="button" className="btn btn-sm btn-ghost" disabled={busy || !s.enabled} onClick={() => void act(async () => { const x = await api("auto.one", r.offerId, true); toast(x.state === "sent" ? "Candidature envoyée." : `À finir : ${x.reason}`, x.state === "sent" ? "success" : "info"); })}><RotateCcw size={13} />Réessayer</button>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => void api("apply.show").catch((e: any) => toast(errMsg(e), "error"))}><AppWindow size={13} />Voir la fenêtre</button></li>)}</ul></div>}
  </section>;
}

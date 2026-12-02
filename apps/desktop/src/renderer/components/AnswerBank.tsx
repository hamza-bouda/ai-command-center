import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { api } from "../api"; import { useData } from "../hooks"; import { toast } from "../overlay";

interface Entry { id: string; label: string; hint: string; long: boolean }
const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** Réponses types, écrites une fois : l'application les réutilise à chaque formulaire (champs texte et listes). */
export function AnswerBank() {
  const { data, reload } = useData<{ entries: Entry[]; values: Record<string, string> }>("apply.bank"); const [v, setV] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setV(data.values); }, [data]);
  const save = async () => { setBusy(true); try { await api("apply.saveBank", v); reload(); toast("Réponses enregistrées : elles serviront pour les prochains formulaires.", "success"); } catch (e: any) { toast(errMsg(e), "error"); } finally { setBusy(false); } };
  if (!data) return null;
  return <section className="card p-4 mt-4" aria-label="Mes réponses types">
    <h2 className="text-[15px] font-semibold">Mes réponses types</h2>
    <p className="text-xs text-muted mt-1">Écrivez-les une fois : l'application les reprend dans chaque formulaire (champs texte et listes) quand la question correspond. Laissez vide ce que vous voulez décider à chaque fois. Les consentements, les données personnelles sensibles et les questions de diversité restent toujours à vous, ainsi que les cases et boutons radio.</p>
    <div className="grid gap-3 sm:grid-cols-2 mt-3">{data.entries.map((e) => <label key={e.id} className={`block ${e.long ? "sm:col-span-2" : ""}`}><span className="label">{e.label}</span>
      {e.long ? <textarea className="input" rows={3} value={v[e.id] ?? ""} placeholder={e.hint} onChange={(x) => setV({ ...v, [e.id]: x.target.value })} /> : <input className="input" value={v[e.id] ?? ""} placeholder={e.hint} onChange={(x) => setV({ ...v, [e.id]: x.target.value })} />}</label>)}</div>
    <div className="flex justify-end mt-3"><button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => void save()}><Save size={14} />Enregistrer mes réponses</button></div>
  </section>;
}

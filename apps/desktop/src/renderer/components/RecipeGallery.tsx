import { useEffect, useMemo, useState } from "react";
import { Trash2, FileText, FolderGit2, MessageSquare, Briefcase, Code2 } from "lucide-react";
import { api } from "../api"; import { useData } from "../hooks"; import { confirmDialog, toast } from "../overlay"; import { Modal } from "../ui";

export interface Recipe { id: string; title: string; description: string; category: string; mode: "chat" | "work" | "code"; prompt: string; fields?: { key: string; label: string; placeholder?: string }[]; needs?: "document" | "project"; custom?: boolean }
export interface RecipePick { text: string; mode: "chat" | "work" | "code"; needs?: "document" | "project"; title: string }
const ICON = { chat: MessageSquare, work: Briefcase, code: Code2 };
const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** Galerie de recettes : un clic prépare le message (et le mode) dans l'entrée Auto ; rien n'est envoyé sans votre validation. */
export function RecipeGallery({ onPick }: { onPick: (p: RecipePick) => void }) {
  const { data, reload } = useData<Recipe[]>("recipes.list", [], { events: /recipe|settings/ }); const [cat, setCat] = useState("Tout"); const [open, setOpen] = useState<Recipe | null>(null); const [vals, setVals] = useState<Record<string, string>>({});
  useEffect(() => { const f = () => reload(); window.addEventListener("acc-recipes", f); return () => window.removeEventListener("acc-recipes", f); }, [reload]);
  const cats = useMemo(() => ["Tout", ...new Set((data ?? []).map((r) => r.category))], [data]); const list = (data ?? []).filter((r) => cat === "Tout" || r.category === cat);
  const pick = async (r: Recipe, values: Record<string, string>) => { try { const text = await api("recipes.fill", r.prompt, values); onPick({ text, mode: r.mode, needs: r.needs, title: r.title }); setOpen(null); setVals({}); } catch (e: any) { toast(errMsg(e), "error"); } };
  const click = (r: Recipe) => { if (r.fields?.length) { setVals({}); setOpen(r); } else void pick(r, {}); };
  const remove = async (r: Recipe) => { if (await confirmDialog({ title: "Supprimer cette recette ?", body: `« ${r.title} » sera supprimée de vos recettes personnelles.`, confirmLabel: "Supprimer", danger: true })) { await api("recipes.removeCustom", r.id); reload(); } };
  if (!data?.length) return null;
  return <section aria-label="Recettes" className="mt-10">
    <div className="flex items-center gap-2 flex-wrap mb-3"><h2 className="text-xs font-semibold text-muted uppercase tracking-wider mr-2">Recettes</h2>
      {cats.map((c) => <button key={c} type="button" aria-pressed={cat === c} className={`chip ${cat === c ? "!bg-accent-subtle !text-fg !border-accent" : ""}`} onClick={() => setCat(c)}>{c}</button>)}</div>
    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">{list.map((r) => { const I = ICON[r.mode]; return <div key={r.id} className="relative group">
      <button type="button" className="card lift p-3.5 text-left w-full h-full flex gap-3 cursor-pointer" onClick={() => click(r)}>
        <span className="w-9 h-9 rounded-lg bg-accent-subtle text-accent grid place-items-center shrink-0"><I size={17} aria-hidden /></span>
        <span className="min-w-0"><span className="block text-[13.5px] font-medium">{r.title}</span><span className="block text-xs text-muted mt-0.5">{r.description || r.prompt.slice(0, 90)}</span>
          {r.needs && <span className="inline-flex items-center gap-1 text-2xs text-fg2 mt-1.5">{r.needs === "document" ? <><FileText size={11} aria-hidden />Document à joindre</> : <><FolderGit2 size={11} aria-hidden />Projet requis</>}</span>}</span></button>
      {r.custom && <button type="button" className="btn btn-ghost btn-icon !h-7 !w-7 absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label={`Supprimer la recette ${r.title}`} onClick={() => void remove(r)}><Trash2 size={13} /></button>}</div>; })}</div>
    <Modal open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ""} footer={<><button className="btn" onClick={() => setOpen(null)}>Annuler</button><button className="btn btn-primary" onClick={() => open && void pick(open, vals)}>Préparer le message</button></>}>
      {open && <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void pick(open, vals); }}>{open.fields!.map((f, i) => <div key={f.key}><label className="label" htmlFor={`rf-${f.key}`}>{f.label}</label>
        <textarea id={`rf-${f.key}`} className="input min-h-[44px]" rows={f.key === "texte" || f.key === "bug" ? 5 : 2} autoFocus={i === 0} placeholder={f.placeholder} value={vals[f.key] ?? ""} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} /></div>)}
        <p className="text-xs text-muted">Le message est préparé dans la zone de saisie : vous le relisez avant l'envoi.</p></form>}</Modal>
  </section>;
}

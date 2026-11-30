import { useState } from "react";
import { Check, ExternalLink, Loader2, Plug, ShieldCheck } from "lucide-react";
import { api } from "../api"; import { useData } from "../hooks"; import { toast } from "../overlay"; import { Modal } from "../ui";

interface Connector { id: string; name: string; description: string; category: string; transport: "stdio" | "http"; auth: "oauth" | "none"; modes: string[]; requires?: string; homepage: string; inputs?: { key: string; label: string; placeholder?: string }[]; added: boolean }
const MODE_FR: Record<string, string> = { chat: "Chat", work: "Work", code: "Code" };
const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** Catalogue de connecteurs : ajout en un clic puis test réel de la connexion. Aucun secret saisi ici : l'accès passe par la connexion officielle de l'agent. */
export function ConnectorCatalog({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const { data, reload } = useData<Connector[]>("connectors.list", [], { enabled: open, events: /extension/ }); const [busy, setBusy] = useState<string | null>(null); const [vals, setVals] = useState<Record<string, Record<string, string>>>({}); const [out, setOut] = useState<Record<string, { ok: boolean; text: string }>>({});
  const add = async (c: Connector) => {
    setBusy(c.id);
    try {
      const id = await api("connectors.add", { id: c.id, values: vals[c.id] ?? {} }); toast(`« ${c.name} » ajouté.`, "success"); onAdded(); reload();
      try { const r = await api("ext.testSaved", id); setOut((o) => ({ ...o, [c.id]: r.ok ? { ok: true, text: `Connexion vérifiée : ${r.tools.length} outil${r.tools.length > 1 ? "s" : ""} disponible${r.tools.length > 1 ? "s" : ""}.` } : { ok: false, text: c.auth === "oauth" ? "Ajouté. Cliquez sur « Se connecter » sur la carte du serveur pour autoriser l'accès (connexion officielle de l'agent)." : `Ajouté, mais le test a échoué : ${r.error ?? "pas de réponse"}` } })); }
      catch (e: any) { setOut((o) => ({ ...o, [c.id]: { ok: false, text: `Ajouté, mais le test a échoué : ${errMsg(e)}` } })); }
    } catch (e: any) { toast(errMsg(e), "error"); } finally { setBusy(null); }
  };
  const cats = [...new Set((data ?? []).map((c) => c.category))];
  return <Modal open={open} onClose={onClose} width="max-w-3xl" title="Catalogue de connecteurs" footer={<button className="btn" onClick={onClose}>Fermer</button>}>
    <p className="flex items-start gap-2 text-xs text-muted mb-4"><ShieldCheck size={14} className="mt-0.5 shrink-0 text-accent" aria-hidden /><span>Chaque connecteur est un serveur MCP : il donne des outils à l'IA. Les services en ligne s'autorisent par la <b>connexion officielle</b> de Claude ou Codex (rien n'est saisi ici) ; les serveurs locaux lancent un programme sur votre ordinateur. Les adresses viennent de la documentation des éditeurs : le test de connexion confirme qu'elles répondent. Gmail, Google Drive et d'autres ne sont pas dans cette liste (pas d'adresse officielle vérifiée) : ajoutez-les à la main si vous en avez une.</span></p>
    {cats.map((cat) => <section key={cat} aria-label={cat} className="mb-4"><h3 className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">{cat}</h3>
      <ul className="space-y-2">{data!.filter((c) => c.category === cat).map((c) => <li key={c.id} className="card p-3.5">
        <div className="flex items-start gap-3"><span className="w-9 h-9 rounded-lg bg-accent-subtle text-accent grid place-items-center shrink-0"><Plug size={16} aria-hidden /></span>
          <div className="min-w-0 flex-1"><div className="flex items-center gap-2 flex-wrap"><span className="text-[14px] font-medium">{c.name}</span><span className="text-2xs text-muted">{c.transport === "http" ? "En ligne" : "Local"} · {c.auth === "oauth" ? "connexion officielle" : "sans compte"} · pour {c.modes.map((m) => MODE_FR[m]).join(", ")}</span><a href={c.homepage} target="_blank" rel="noreferrer" className="text-2xs text-muted hover:text-fg inline-flex items-center gap-1" aria-label={`Documentation de ${c.name}`}><ExternalLink size={11} aria-hidden />Documentation</a></div>
            <p className="text-xs text-fg2 mt-0.5">{c.description}</p>{c.requires && <p className="text-2xs text-muted mt-1">Nécessite {c.requires} sur cet ordinateur.</p>}
            {!c.added && c.inputs?.map((i) => <div key={i.key} className="mt-2"><label className="label" htmlFor={`cc-${c.id}-${i.key}`}>{i.label}</label><input id={`cc-${c.id}-${i.key}`} className="input" placeholder={i.placeholder} value={vals[c.id]?.[i.key] ?? ""} onChange={(e) => setVals({ ...vals, [c.id]: { ...vals[c.id], [i.key]: e.target.value } })} /></div>)}
            {out[c.id] && <p role="status" className={`text-xs mt-2 ${out[c.id].ok ? "text-success" : "text-warning"}`}>{out[c.id].text}</p>}</div>
          {c.added ? <span className="inline-flex items-center gap-1 text-xs text-success shrink-0"><Check size={14} aria-hidden />Ajouté</span> : <button type="button" className="btn btn-sm btn-primary shrink-0" disabled={busy === c.id || !!c.inputs?.some((i) => !(vals[c.id]?.[i.key] ?? "").trim())} aria-label={`Ajouter ${c.name}`} onClick={() => void add(c)}>{busy === c.id ? <Loader2 size={13} className="animate-spin" /> : null}Ajouter</button>}</div></li>)}</ul></section>)}
  </Modal>;
}

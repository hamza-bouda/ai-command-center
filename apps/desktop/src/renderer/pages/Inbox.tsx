import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, X, ShieldQuestion, ListChecks, GitPullRequest, Hand, ArrowRight, Inbox as InboxIcon } from "lucide-react";
import { api, ago } from "../api"; import { useData } from "../hooks"; import { toast } from "../overlay"; import { EmptyState, PageHeader } from "../ui";

interface Item { id: string; kind: "approval" | "gate" | "plan" | "review"; title: string; detail: string; at: string; context?: string; decide: boolean; href: string }
const KIND: Record<Item["kind"], [string, any]> = { approval: ["Approbation d'agent", ShieldQuestion], gate: ["Étape à autoriser", Hand], plan: ["Plan à valider", ListChecks], review: ["Changements à relire", GitPullRequest] };
const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** Boîte « À valider » : tout ce qui attend une décision humaine, au même endroit. Les décisions passent par les mêmes appels que les pages d'origine. */
export default function InboxPage() {
  const { data, reload } = useData<Item[]>("inbox.list", [], { events: /execution|approval|orch|git/, every: 5000 }); const [busy, setBusy] = useState<string | null>(null);
  const decide = async (i: Item, ok: boolean) => { setBusy(i.id); try { if (i.kind === "approval") await api("approval.resolve", i.id, ok); else await api("orch.resolveGate", i.id, ok); toast(ok ? "Autorisé." : "Refusé.", ok ? "success" : "info"); reload(); } catch (e: any) { toast(errMsg(e), "error"); } finally { setBusy(null); } };
  return <div className="h-full overflow-auto"><div className="max-w-[860px] mx-auto px-8 py-8">
    <PageHeader title="À valider" sub="Tout ce qui attend votre décision, du plus ancien au plus récent : approbations d'agents, étapes à autoriser, plans et changements à relire." />
    {!data ? null : !data.length ? <EmptyState icon={InboxIcon} title="Rien n'attend votre décision" desc="Quand un agent a besoin d'une autorisation, ou qu'un plan ou des changements sont prêts, ils apparaissent ici (et le compteur de la barre latérale s'allume)." />
      : <ul className="space-y-3 mt-2" aria-label="Éléments à valider">{data.map((i) => { const [label, I] = KIND[i.kind]; return <li key={i.kind + i.id} className="card p-4 flex gap-3.5 items-start">
        <span className="w-9 h-9 rounded-lg bg-accent-subtle text-accent grid place-items-center shrink-0"><I size={17} aria-hidden /></span>
        <div className="min-w-0 flex-1"><div className="flex items-center gap-2 text-2xs text-muted"><span className="font-semibold uppercase tracking-wider">{label}</span>{i.context && <span>· {i.context}</span>}<span className="ml-auto tnum">{ago(i.at)}</span></div>
          <p className="text-[14px] mt-1 break-words">{i.title}</p>{i.detail && <p className="text-xs text-muted mt-1 break-words">{i.detail}</p>}
          <div className="flex items-center gap-2 mt-3">{i.decide && <><button className="btn btn-sm btn-primary" disabled={busy === i.id} onClick={() => void decide(i, true)}><Check size={14} />Autoriser</button><button className="btn btn-sm" disabled={busy === i.id} onClick={() => void decide(i, false)}><X size={14} />Refuser</button></>}
            <Link to={i.href} className={`btn btn-sm ${i.decide ? "btn-ghost" : "btn-primary"}`}>{i.decide ? "Voir le contexte" : i.kind === "plan" ? "Relire le plan" : "Relire les changements"}<ArrowRight size={14} /></Link></div></div></li>; })}</ul>}
  </div></div>;
}

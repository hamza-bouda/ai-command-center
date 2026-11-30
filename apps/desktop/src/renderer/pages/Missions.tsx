import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MessageSquare, Briefcase, Code2, Share2, Rocket, Network } from "lucide-react";
import { api, ago, fmt } from "../api"; import { useData } from "../hooks"; import { confirmDialog, toast } from "../overlay"; import { EmptyState, PageHeader } from "../ui";

type Status = "needs_you" | "running" | "failed" | "done" | "idle";
interface Mission { key: string; id: string; kind: "conversation" | "orchestration"; mode: "chat" | "work" | "code" | "multi_agent"; title: string; status: Status; statusLabel: string; project?: string; progress?: { done: number; total: number }; tokens: number; updatedAt: string; href: string; canEscalate: boolean }
const MODE: Record<Mission["mode"], [string, any]> = { chat: ["Chat", MessageSquare], work: ["Work", Briefcase], code: ["Code", Code2], multi_agent: ["Multi-agents", Share2] };
const TONE: Record<Status, string> = { needs_you: "bg-[var(--warning-subtle)] text-warning", running: "bg-accent-subtle text-fg", failed: "bg-[var(--danger-subtle)] text-danger", done: "bg-raised text-fg2", idle: "bg-raised text-muted" };
const FILTERS: [string, Status | undefined][] = [["Tout", undefined], ["Il faut vous", "needs_you"], ["En cours", "running"], ["Échecs", "failed"], ["Terminé", "done"]];
const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** Vue unifiée : conversations (Chat, Work, Code) et orchestrations multi-agents au même endroit, avec le même vocabulaire d'état. */
export default function Missions() {
  const nav = useNavigate(); const [f, setF] = useState<Status | undefined>(); const [busy, setBusy] = useState<string | null>(null);
  const { data } = useData<Mission[]>("missions.list", [{ status: f }], { events: /conversation|execution|orch|approval|work/, every: 8000 });
  const escalate = async (m: Mission) => {
    if (!(await confirmDialog({ title: "Passer en plan multi-agents ?", body: `Un agent « Orchestrateur » va proposer un plan en étapes à partir de cette conversation (cela consomme un peu de votre abonnement). Vous relirez et approuverez le plan avant que rien ne soit exécuté. La conversation d'origine reste intacte.`, confirmLabel: "Proposer un plan" }))) return;
    setBusy(m.key); try { const id = await api("missions.escalate", m.id); toast("Plan en préparation : vous serez prévenu quand il sera prêt.", "info"); nav(`/orchestrator?open=${id}`); } catch (e: any) { toast(errMsg(e), "error"); } finally { setBusy(null); }
  };
  return <div className="h-full overflow-auto"><div className="max-w-[920px] mx-auto px-8 py-8">
    <PageHeader title="Missions" sub="Tout ce que vous avez lancé — conversations et travaux d'agents — avec un état commun. Ce qui demande votre attention passe en premier." actions={<Link to="/" className="btn btn-sm btn-primary"><Rocket size={14} />Nouvelle mission</Link>} />
    <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Filtrer par état">{FILTERS.map(([l, v]) => <button key={l} type="button" aria-pressed={f === v} className={`chip ${f === v ? "!bg-accent-subtle !text-fg !border-accent" : ""}`} onClick={() => setF(v)}>{l}</button>)}</div>
    {!data ? null : !data.length ? <EmptyState icon={Rocket} title={f ? "Rien dans cet état" : "Aucune mission pour l'instant"} desc="Décrivez ce que vous voulez depuis l'accueil : la conversation ou le travail apparaîtra ici." action={<Link to="/" className="btn btn-primary">Aller à l'accueil</Link>} />
      : <ul className="space-y-2" aria-label="Missions">{data.map((m) => { const [ml, I] = MODE[m.mode]; return <li key={m.key} className="card px-4 py-3 flex items-center gap-3">
        <span className="w-8 h-8 rounded-lg bg-accent-subtle text-accent grid place-items-center shrink-0"><I size={16} aria-hidden /></span>
        <div className="min-w-0 flex-1"><Link to={m.href} className="block truncate text-[14px] hover:underline">{m.title}</Link>
          <div className="flex items-center gap-2 text-2xs text-muted mt-0.5 flex-wrap"><span>{ml}</span>{m.project && <span>· {m.project}</span>}{m.progress && m.progress.total > 0 && <span className="tnum">· {m.progress.done}/{m.progress.total} étapes</span>}{m.tokens > 0 && <span className="tnum">· {fmt(m.tokens)} tokens</span>}<span className="tnum">· {ago(m.updatedAt)}</span></div></div>
        <span className={`text-2xs px-2 py-1 rounded-full shrink-0 ${TONE[m.status]}`}>{m.statusLabel}</span>
        {m.canEscalate && <button type="button" className="btn btn-sm shrink-0" disabled={busy === m.key} title="Faire proposer un plan en étapes à plusieurs agents depuis cette conversation" onClick={() => void escalate(m)}><Network size={14} />Plan multi-agents</button>}</li>; })}</ul>}
  </div></div>;
}

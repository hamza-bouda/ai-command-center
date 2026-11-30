import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MessageSquare, Briefcase, Code2, Share2, Rocket, Network, FileText, Square, RotateCw, Play, ArrowRight, CheckCircle2, Circle } from "lucide-react";
import { api, ago, fmt, usd, dur } from "../api"; import { useData } from "../hooks"; import { confirmDialog, toast } from "../overlay"; import { Drawer, EmptyState, PageHeader } from "../ui";

type Status = "needs_you" | "running" | "failed" | "done" | "idle";
interface Mission { key: string; id: string; kind: "conversation" | "orchestration"; mode: "chat" | "work" | "code" | "multi_agent"; title: string; status: Status; statusLabel: string; project?: string; progress?: { done: number; total: number }; tokens: number; updatedAt: string; href: string; canEscalate: boolean }
const MODE: Record<Mission["mode"], [string, any]> = { chat: ["Chat", MessageSquare], work: ["Work", Briefcase], code: ["Code", Code2], multi_agent: ["Multi-agents", Share2] };
const TONE: Record<Status, string> = { needs_you: "bg-[var(--warning-subtle)] text-warning", running: "bg-accent-subtle text-fg", failed: "bg-[var(--danger-subtle)] text-danger", done: "bg-raised text-fg2", idle: "bg-raised text-muted" };
const FILTERS: [string, Status | undefined][] = [["Tout", undefined], ["Il faut vous", "needs_you"], ["En cours", "running"], ["Échecs", "failed"], ["Terminé", "done"]];
const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");


interface Summary { kind: "conversation" | "orchestration"; id: string; title: string; outcome: string; headline: string; done: string[]; remaining: string[]; files: string[]; stats: { executions: number; tokens: number; usd: number | null; durationMs: number | null }; actions: { id: "open" | "resume" | "retry" | "stop"; label: string; hint?: string; href?: string; orchestrationId?: string; taskId?: string; danger?: boolean }[]; notes: string[] }
/** Résumé de fin de mission : fait, reste à faire, fichiers, coût mesuré, et actions possibles. */
function SummaryDrawer({ m, onClose }: { m: Mission | null; onClose: () => void }) {
  const nav = useNavigate(); const { data, reload } = useData<Summary>("missions.summary", [m?.kind ?? "conversation", m?.id ?? ""], { enabled: !!m, events: /conversation|execution|orch/, every: 6000 }); const [busy, setBusy] = useState(false);
  const act = async (a: Summary["actions"][number]) => {
    if (a.id === "open") { nav(a.href!); onClose(); return; }
    if (a.id === "stop" && !(await confirmDialog({ title: "Arrêter la mission ?", body: "Les étapes en cours sont annulées. Ce qui est déjà fait reste en place : les fichiers déjà modifiés ne sont pas annulés.", confirmLabel: "Arrêter", danger: true }))) return;
    setBusy(true); try { if (a.id === "resume") await api("orch.resume", a.orchestrationId); else if (a.id === "retry") await api("orch.retryTask", a.taskId); else await api("orch.cancel", a.orchestrationId); toast("C'est fait.", "success"); reload(); } catch (e: any) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  return <Drawer open={!!m} onClose={onClose} title={m?.title ?? ""} width={520}>{!data ? null : <div className="space-y-5">
    <div><p className="text-[15px] font-medium">{data.headline}</p><p className="text-xs text-muted mt-1 tnum">{data.stats.executions} exécution{data.stats.executions > 1 ? "s" : ""} · {fmt(data.stats.tokens)} tokens{data.stats.usd != null ? ` · ${usd(data.stats.usd)} éq. API` : ""}{data.stats.durationMs != null ? ` · ${dur(data.stats.durationMs)}` : ""}</p></div>
    {!!data.done.length && <section aria-label="Fait"><h3 className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">Fait</h3><ul className="space-y-1.5">{data.done.map((x, i) => <li key={i} className="flex gap-2 text-[13px]"><CheckCircle2 size={15} className="text-success shrink-0 mt-0.5" aria-hidden /><span className="break-words">{x}</span></li>)}</ul></section>}
    {!!data.remaining.length && <section aria-label="Reste à faire"><h3 className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">Reste à faire</h3><ul className="space-y-1.5">{data.remaining.map((x, i) => <li key={i} className="flex gap-2 text-[13px]"><Circle size={15} className="text-warning shrink-0 mt-0.5" aria-hidden /><span className="break-words">{x}</span></li>)}</ul></section>}
    {!!data.files.length && <section aria-label="Fichiers touchés"><h3 className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">Fichiers touchés ({data.files.length})</h3><ul className="space-y-1">{data.files.map((f) => <li key={f} className="flex gap-2 text-xs mono"><FileText size={13} className="shrink-0 mt-0.5 text-muted" aria-hidden /><span className="break-all">{f}</span></li>)}</ul></section>}
    <div className="flex flex-wrap gap-2">{data.actions.map((a, i) => <button key={i} type="button" disabled={busy} title={a.hint} className={`btn btn-sm ${a.id === "open" && i === data.actions.length - 1 ? "btn-primary" : a.danger ? "btn-danger" : ""}`} onClick={() => void act(a)}>{a.id === "stop" ? <Square size={13} /> : a.id === "retry" ? <RotateCw size={13} /> : a.id === "resume" ? <Play size={13} /> : <ArrowRight size={13} />}{a.label}</button>)}</div>
    {!!data.notes.length && <ul className="text-xs text-muted space-y-1 list-disc pl-4">{data.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
  </div>}</Drawer>;
}

/** Vue unifiée : conversations (Chat, Work, Code) et orchestrations multi-agents au même endroit, avec le même vocabulaire d'état. */
export default function Missions() {
  const nav = useNavigate(); const [f, setF] = useState<Status | undefined>(); const [busy, setBusy] = useState<string | null>(null); const [sum, setSum] = useState<Mission | null>(null);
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
        <button type="button" className="btn btn-sm btn-ghost shrink-0" aria-label={`Résumé : ${m.title}`} onClick={() => setSum(m)}><FileText size={14} />Résumé</button>
        {m.canEscalate && <button type="button" className="btn btn-sm shrink-0" disabled={busy === m.key} title="Faire proposer un plan en étapes à plusieurs agents depuis cette conversation" onClick={() => void escalate(m)}><Network size={14} />Plan multi-agents</button>}</li>; })}</ul>}
  </div><SummaryDrawer m={sum} onClose={() => setSum(null)} /></div>;
}

import { useEffect, useState } from "react";
import { GraduationCap, FileText, PenLine, Mail, Plus, ExternalLink, Star, Check, X, RotateCcw, AlertTriangle, Hand, RefreshCw, Send } from "lucide-react";
import { api, ago } from "../api"; import { useData } from "../hooks"; import { toast } from "../overlay"; import { EmptyState, Modal, PageHeader } from "../ui"; import { SpontaneousApply } from "../components/SpontaneousApply"; import { AnswerBank } from "../components/AnswerBank"; import { SUGGESTED } from "../suggestedCompanies"; import { AutoAgent } from "../components/AutoAgent"; import { CompanyLogo } from "../components/CompanyLogo"; import { ApplyPanel } from "../components/ApplyPanel"; import { CoverLetter, type LetterOffer } from "../components/CoverLetter";

interface Profile { keywords: string[]; locations: string[]; excludes: string[]; startDate: string; durationMonths: number | null; cvName: string | null; cvReadable: boolean | null; fromEmail: string }
interface Offer { id: string; title: string; company: string; domain: string; location: string; url: string; source: string; text: string; status: "new" | "kept" | "applied" | "dismissed" | "expired"; manualOnly: boolean; appliedAt: string | null; createdAt: string; score: number | null; excluded: boolean; reasons: string[] }
const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
const join = (l: string[]) => l.join(", "); const split = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
const TABS: [string, string, (o: Offer) => boolean][] = [["todo", "À voir", (o) => o.status === "new" && !o.excluded], ["kept", "Retenues", (o) => o.status === "kept"], ["applied", "Envoyées", (o) => o.status === "applied"], ["out", "Écartées", (o) => o.status === "dismissed" || o.status === "expired" || (o.status === "new" && o.excluded)]];
const EMPTY = { title: "", company: "", location: "", url: "", text: "" };
interface Company { id: string; name: string; platform: string; token: string; lastCheckedAt: string | null; lastError: string | null; lastFound: number | null }
/** Pages carrières vérifiées par un appel réel le 2026-12-01 ; rien n'est suivi sans un clic. */

/** Stages : profil, collecte quotidienne chez les entreprises suivies, import, tri local et suivi. L'application n'envoie aucune candidature. */
export default function JobsPage() {
  const { data: offers, reload } = useData<Offer[]>("jobs.list", [], { every: 30000 }); const { data: saved, reload: reloadProfile } = useData<Profile>("jobs.profile");
  // Les offres fermées sont retirées de la liste : vérification à l'ouverture de la page, puis toutes les 30 minutes.
  useEffect(() => { let on = true; const check = () => void api("jobs.verify").then(() => on && reload()).catch(() => undefined); check(); const t = setInterval(check, 30 * 60_000); return () => { on = false; clearInterval(t); }; }, []);
  const [form, setForm] = useState({ keywords: "", locations: "", excludes: "", startDate: "", duration: "" }); const [warning, setWarning] = useState("");
  const [tab, setTab] = useState("todo"); const [adding, setAdding] = useState(false); const [draft, setDraft] = useState(EMPTY); const [busy, setBusy] = useState(false);
  // Le formulaire ne se recharge que si les critères enregistrés changent : ajouter un CV ne doit pas effacer les propositions.
  const criteria = saved ? JSON.stringify([saved.keywords, saved.locations, saved.excludes, saved.startDate, saved.durationMonths]) : "";
  useEffect(() => { if (saved) setForm({ keywords: join(saved.keywords), locations: join(saved.locations), excludes: join(saved.excludes), startDate: saved.startDate, duration: saved.durationMonths ? String(saved.durationMonths) : "" }); }, [criteria]);
  const act = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } catch (e: any) { toast(errMsg(e), "error"); } finally { setBusy(false); } };
  const save = () => act(async () => { await api("jobs.saveProfile", { keywords: split(form.keywords), locations: split(form.locations), excludes: split(form.excludes), startDate: form.startDate, durationMonths: form.duration ? Number(form.duration) : null }); toast("Profil enregistré : les offres sont re-triées.", "success"); reloadProfile(); reload(); });
  const pickCv = () => act(async () => {
    const r = await api("jobs.pickCv"); if (!r) return; setWarning(r.warning ?? ""); reloadProfile();
    const p = r.suggestions; if (!p) return;
    setForm((f) => ({ ...f, keywords: f.keywords || join(p.keywords), startDate: f.startDate || p.startDate, duration: f.duration || (p.durationMonths ? String(p.durationMonths) : "") })); toast("CV ajouté. Relisez les critères proposés puis enregistrez.", "info");
  });
  const importEml = () => act(async () => { const r = await api("jobs.importEml"); if (!r) return; toast(`${r.added} offre(s) ajoutée(s), ${r.duplicates} déjà connue(s).`, r.added ? "success" : "info"); for (const s of r.skipped.slice(0, 3)) toast(`${s.name} : ${s.reason}`, "error"); reload(); });
  const add = () => act(async () => { const r = await api("jobs.add", draft); toast(r.added ? "Offre ajoutée." : "Cette offre est déjà dans la liste.", r.added ? "success" : "info"); setAdding(false); setDraft(EMPTY); reload(); });
  const status = (id: string, s: Offer["status"]) => act(async () => { await api("jobs.setStatus", id, s); reload(); });
  const shown = (offers ?? []).filter(TABS.find((t) => t[0] === tab)![2]);
  const { data: companies, reload: reloadCompanies } = useData<Company[]>("jobs.companies", [], { every: 30000 }); const [careers, setCareers] = useState(""); const [collecting, setCollecting] = useState(false);
  const collect = async () => { setCollecting(true); try { const r = await api("jobs.collect"); toast(`${r.added} nouvelle(s) offre(s).${r.errors ? ` ${r.errors} entreprise(s) en erreur.` : ""}`, r.errors ? "error" : r.added ? "success" : "info"); } catch (e: any) { toast(errMsg(e), "error"); } finally { setCollecting(false); reload(); reloadCompanies(); } };
  const follow = (url: string, name = "") => act(async () => { await api("jobs.addCompany", url, name); setCareers(""); reloadCompanies(); void collect(); });
  const followAll = () => act(async () => { for (const [name, url] of SUGGESTED) if (!companies?.some((c) => url.endsWith("/" + c.token))) await api("jobs.addCompany", url, name); reloadCompanies(); void collect(); });
  const unfollow = (id: string) => act(async () => { await api("jobs.removeCompany", id); reloadCompanies(); });
  const [applying, setApplying] = useState<Offer | null>(null); const [letterFor, setLetterFor] = useState<{ offer: LetterOffer; at: number } | null>(null);
  const apply = (o: Offer) => act(async () => { await api("apply.open", o.id); setApplying(o); });
  // File de candidature : les offres retenues (validées par l'utilisateur) où le bouton Postuler est possible.
  const queue = (offers ?? []).filter((o) => o.status === "kept" && o.url && !o.manualOnly);
  const applied = async (id: string) => { const fromQueue = queue.some((o) => o.id === id); await status(id, "applied"); const next = fromQueue ? queue.find((o) => o.id !== id) : undefined; if (next) { toast(`Offre suivante : ${next.title}`.slice(0, 120), "info"); void apply(next); } };
  const field = (k: keyof typeof form, label: string, placeholder: string) => <label className="block"><span className="label">{label}</span><input className="input" value={form[k]} placeholder={placeholder} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>;
  const cvName = saved?.cvName;
  return <div className="h-full overflow-auto"><div className="max-w-[920px] mx-auto px-8 py-8">
    <PageHeader title="Stages" sub="Les stages des entreprises suivies arrivent chaque jour ; vous pouvez aussi importer vos alertes ou coller une offre. Tri sur votre ordinateur, d'après votre profil. L'application n'envoie rien à votre place sans votre clic."
      actions={<><button className="btn" disabled={busy} onClick={() => void importEml()}><Mail size={14} />Importer des e-mails (.eml)</button><button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={14} />Ajouter une offre</button></>} />
    <form className="card p-4" onSubmit={(e) => { e.preventDefault(); void save(); }} aria-label="Profil de candidature">
      <div className="flex items-center gap-3 flex-wrap mb-3"><h2 className="text-[15px] font-semibold">Mon profil</h2><span className="text-xs text-muted">{cvName ? `CV : ${cvName}` : "Aucun CV ajouté"}</span>
        <button type="button" className="btn btn-sm ml-auto" disabled={busy} onClick={() => void pickCv()}><FileText size={14} />{cvName ? "Remplacer le CV" : "Ajouter mon CV"}</button></div>
      {(warning || saved?.cvReadable === false) && <p role="alert" className="text-xs text-warning flex gap-2 mb-3"><AlertTriangle size={14} className="shrink-0" aria-hidden />{warning || "Ce CV ne contient aucun texte lisible : les logiciels de tri des recruteurs risquent de le lire vide."}</p>}
      <div className="grid gap-3 sm:grid-cols-2">{field("keywords", "Mots-clés (séparés par des virgules)", "data engineer, python, ETL")}{field("locations", "Villes ou régions préférées", "Lille, Paris, télétravail")}{field("excludes", "Mots à exclure", "commercial, 2 mois")}
        <div className="grid grid-cols-2 gap-3">{field("startDate", "Début", "mars 2027")}{field("duration", "Durée (mois)", "6")}</div></div>
      <div className="flex justify-end mt-3"><button className="btn btn-sm btn-primary" disabled={busy}>Enregistrer le profil</button></div></form>
    <AnswerBank />
    <AutoAgent kept={queue.length} titleOf={(id) => (offers ?? []).find((o) => o.id === id)?.title ?? "Offre"} onChanged={reload} />
    <CoverLetter hasCv={!!cvName && saved?.cvReadable !== false} prefill={letterFor} />
    <SpontaneousApply fromEmail={saved?.fromEmail ?? ""} onFromEmail={async (v) => { await api("jobs.saveProfile", { fromEmail: v }); reloadProfile(); }} />
    <section className="card p-4 mt-4" aria-label="Entreprises suivies">
      <div className="flex items-center gap-3 flex-wrap"><h2 className="text-[15px] font-semibold">Entreprises suivies</h2><span className="text-xs text-muted">Stages en France, vérifiés une fois par jour tant que l'application est ouverte.</span>
        <button type="button" className="btn btn-sm ml-auto" disabled={collecting || !companies?.length} onClick={() => void collect()}><RefreshCw size={14} className={collecting ? "animate-spin" : ""} />{collecting ? "Recherche…" : "Actualiser les offres"}</button></div>
      <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); if (careers.trim()) void follow(careers.trim()); }}><input className="input flex-1" aria-label="Adresse de la page carrières" placeholder="https://jobs.lever.co/entreprise (Greenhouse, Lever, Ashby, SmartRecruiters)" value={careers} onChange={(e) => setCareers(e.target.value)} /><button className="btn btn-primary" disabled={busy || !careers.trim()}><Plus size={14} />Suivre</button></form>
      <div className="flex gap-1.5 flex-wrap mt-2">{(() => { const left = SUGGESTED.filter(([, url]) => !companies?.some((c) => url.endsWith("/" + c.token))); return <>{left.length > 1 && <button type="button" className="chip" disabled={busy || collecting} onClick={() => void followAll()}><Plus size={12} aria-hidden />Tout suivre ({left.length} entreprises)</button>}{left.length <= 8 && left.map(([name, url]) => <button key={name} type="button" className="chip" disabled={busy} onClick={() => void follow(url, name)}><Plus size={12} aria-hidden />{name}</button>)}</>; })()}</div>
      {!!companies?.length && <ul className="mt-3 space-y-1">{companies.map((c) => <li key={c.id} className="flex items-center gap-2 text-xs"><span className="font-medium">{c.name}</span><span className={c.lastError ? "text-warning" : "text-muted"}>{c.lastError ?? (c.lastCheckedAt ? `vérifiée ${ago(c.lastCheckedAt)}` : "pas encore vérifiée")}</span><button type="button" className="btn btn-sm btn-ghost ml-auto" aria-label={`Ne plus suivre ${c.name}`} onClick={() => void unfollow(c.id)}><X size={13} /></button></li>)}</ul>}
    </section>
    <div className="flex gap-2 mt-6 flex-wrap" role="tablist" aria-label="Suivi des offres">{TABS.map(([id, label, f]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={`btn btn-sm ${tab === id ? "btn-primary" : ""}`} onClick={() => setTab(id)}>{label}<span className="tnum">{(offers ?? []).filter(f).length}</span></button>)}</div>
    {tab === "kept" && queue.length > 0 && <button type="button" className="btn btn-primary mt-3" disabled={busy} onClick={() => void apply(queue[0]!)}><Send size={14} />Postuler à mes offres retenues ({queue.length}), une par une</button>}
    {!offers ? null : !shown.length ? <EmptyState icon={GraduationCap} title={offers.length ? "Aucune offre dans cette liste" : "Aucune offre pour l'instant"} desc={offers.length ? undefined : "Enregistrez un e-mail d'alerte au format .eml puis importez-le, ou ajoutez une offre en collant son texte."} />
      : <ul className="space-y-3 mt-3" aria-label="Offres">{shown.map((o) => <li key={o.id} className="card p-4">
        <div className="flex items-start gap-3"><CompanyLogo name={o.company} domain={o.domain} size={40} /><span className="tnum shrink-0 w-11 h-9 rounded-lg bg-accent-subtle text-accent grid place-items-center text-[13px] font-semibold" title="Pertinence sur 100, d'après votre profil">{o.score ?? "—"}</span>
          <div className="min-w-0 flex-1"><p className="text-[14px] font-medium break-words">{o.title}</p>
            <p className="text-xs text-muted break-words">{[o.company, o.location, o.source, ago(o.createdAt)].filter(Boolean).join(" · ")}</p>
            <p className="text-2xs text-muted mt-1 break-words">{o.reasons.join(" · ")}</p>
            {o.status === "expired" && <p className="text-2xs text-warning mt-1">Offre fermée : le site indique qu'elle n'est plus disponible.</p>}
            {o.manualOnly && <p className="text-2xs text-muted mt-1 flex gap-1.5 items-center"><Hand size={12} aria-hidden />{o.source} : candidature à envoyer vous-même sur le site.</p>}
            {o.text && <details className="mt-1.5"><summary className="text-xs text-fg2 cursor-pointer">Voir le détail</summary><p className="text-xs text-muted whitespace-pre-wrap break-words mt-1 max-h-64 overflow-auto">{o.text}</p></details>}
            <div className="flex items-center gap-2 mt-3 flex-wrap">
              {o.url && !o.manualOnly && o.status !== "applied" && o.status !== "expired" && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void apply(o)}><Send size={14} />Postuler</button>}
              {o.status !== "expired" && <button className="btn btn-sm" onClick={() => setLetterFor({ offer: { url: o.url, title: o.title, company: o.company, text: o.text }, at: Date.now() })}><PenLine size={14} />Lettre de motivation</button>}
              {o.url && <button className="btn btn-sm" onClick={() => void act(() => api("jobs.open", o.id))}><ExternalLink size={14} />Ouvrir dans mon navigateur</button>}
              {o.status !== "kept" && o.status !== "applied" && o.status !== "expired" && <button className="btn btn-sm" disabled={busy} onClick={() => void status(o.id, "kept")}><Star size={14} />Retenir</button>}
              {o.status !== "applied" && <button className="btn btn-sm" disabled={busy} onClick={() => void status(o.id, "applied")}><Check size={14} />J'ai postulé</button>}
              {o.status !== "dismissed" && o.status !== "applied" && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void status(o.id, "dismissed")}><X size={14} />Écarter</button>}
              {o.status !== "new" && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void status(o.id, "new")}><RotateCcw size={14} />Remettre « À voir »</button>}
              {o.appliedAt && <span className="text-2xs text-muted">Candidature notée le {new Date(o.appliedAt).toLocaleDateString("fr-FR")}</span>}</div></div></div></li>)}</ul>}
    <ApplyPanel offer={applying} onClose={() => setApplying(null)} onApplied={(id) => void applied(id)} />
    <Modal open={adding} onClose={() => setAdding(false)} title="Ajouter une offre" footer={<><button className="btn" onClick={() => setAdding(false)}>Annuler</button><button className="btn btn-primary" disabled={busy || !draft.title.trim()} onClick={() => void add()}>Ajouter</button></>}>
      <div className="space-y-3">{([["title", "Intitulé"], ["company", "Entreprise"], ["location", "Lieu"], ["url", "Lien (facultatif, jamais lu par l'application)"]] as const).map(([k, label]) => <label key={k} className="block"><span className="label">{label}</span><input className="input" value={draft[k]} autoFocus={k === "title"} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} /></label>)}
        <label className="block"><span className="label">Texte de l'offre</span><textarea className="input" rows={6} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} /></label></div></Modal>
  </div></div>;
}

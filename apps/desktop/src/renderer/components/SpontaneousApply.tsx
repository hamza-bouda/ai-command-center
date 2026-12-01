import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, Check, Loader2 } from "lucide-react";
import { api, ago } from "../api"; import { useData } from "../hooks"; import { toast } from "../overlay"; import { useDefaultConfig } from "./AIModelConfiguration";

interface Sent { id: string; email: string; company: string; status: "opened" | "sent"; updatedAt: string }
const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
const EMPTY = { email: "", company: "", contact: "", notes: "", subject: "", body: "" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Candidature spontanée : rédaction, relecture, puis brouillon dans Outlook. L'envoi reste le clic de l'utilisateur dans Outlook. */
export function SpontaneousApply({ fromEmail, onFromEmail }: { fromEmail: string; onFromEmail: (v: string) => Promise<void> }) {
  const [open, setOpen] = useState(false); const [f, setF] = useState(EMPTY); const [from, setFrom] = useState(""); const [writing, setWriting] = useState(false); const [busy, setBusy] = useState(false);
  const { data: sent, reload } = useData<Sent[]>("outreach.list"); const [cfg, , ready] = useDefaultConfig("chat"); const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setFrom(fromEmail); }, [fromEmail]);
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF((cur) => ({ ...cur, [k]: e.target.value }));
  const write = async () => {
    setWriting(true);
    try {
      const prompt = await api("outreach.prompt", { company: f.company, contact: f.contact, notes: f.notes });
      const id = await api("conv.create", { mode: "chat", provider: cfg.provider, model: cfg.model, effort: cfg.effort, title: `Candidature ${f.company}`.slice(0, 60) });
      await api("conv.send", id, prompt, cfg, [], []);
      for (let i = 0; i < 120 && alive.current; i++) {
        await wait(1500);
        const last = (await api("conv.messages", id)).filter((m: any) => m.role === "assistant" && m.status).pop();
        if (!last) continue;
        if (last.status !== "completed") throw new Error("La rédaction a échoué : voyez la conversation dans Chat.");
        const letter = await api("outreach.parse", last.content); setF((cur) => ({ ...cur, subject: letter.subject, body: letter.body })); return;
      }
      if (alive.current) throw new Error("La rédaction prend trop de temps : retrouvez-la dans Chat.");
    } catch (e: any) { toast(errMsg(e), "error"); } finally { setWriting(false); }
  };
  const draft = async () => {
    setBusy(true);
    try {
      await onFromEmail(from.trim());
      const r = await api("outreach.openDraft", f);
      toast(r.account === "missing" ? `Brouillon ouvert, mais le compte ${from} n'est pas dans Outlook : vérifiez le champ « De » avant d'envoyer.` : `Brouillon ouvert dans Outlook avec ${r.attachment}. Relisez puis cliquez sur Envoyer.`, r.account === "missing" ? "error" : "success");
      reload();
    } catch (e: any) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };
  const input = (k: "email" | "company" | "contact" | "subject", label: string, placeholder = "") => <label className="block"><span className="label">{label}</span><input className="input" value={f[k]} placeholder={placeholder} onChange={set(k)} /></label>;
  return <section className="card p-4 mt-4" aria-label="Candidature spontanée">
    <div className="flex items-center gap-3 flex-wrap"><h2 className="text-[15px] font-semibold">Candidature spontanée</h2><span className="text-xs text-muted">Une adresse à la fois. Le message s'ouvre dans Outlook avec votre CV ; c'est vous qui l'envoyez.</span>
      <button type="button" className="btn btn-sm ml-auto" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Fermer" : "Écrire à une entreprise"}</button></div>
    {open && <div className="mt-3 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">{input("email", "Adresse du destinataire", "prenom.nom@entreprise.fr")}{input("company", "Entreprise")}{input("contact", "Personne (facultatif)", "Nom et fonction")}
        <label className="block"><span className="label">Mon adresse Outlook</span><input className="input" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="vous@outlook.com" /></label></div>
      <label className="block"><span className="label">Ce que vous savez de l'entreprise, ou pourquoi elle (facultatif)</span><textarea className="input" rows={2} value={f.notes} onChange={set("notes")} /></label>
      <button type="button" className="btn btn-sm" disabled={writing || !ready || !f.company.trim()} onClick={() => void write()}>{writing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}{writing ? "Rédaction…" : "Rédiger avec l'IA (utilise un peu d'abonnement)"}</button>
      {input("subject", "Objet")}
      <label className="block"><span className="label">Message</span><textarea className="input" rows={10} value={f.body} onChange={set("body")} /></label>
      <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setF(EMPTY)}>Vider</button><button type="button" className="btn btn-primary" disabled={busy || writing || !f.email.trim() || !f.subject.trim() || !f.body.trim()} onClick={() => void draft()}><Send size={14} />Ouvrir dans Outlook</button></div></div>}
    {!!sent?.length && <ul className="mt-3 space-y-1">{sent.map((s) => <li key={s.id} className="flex items-center gap-2 text-xs flex-wrap"><span className="font-medium">{s.company || s.email}</span><span className="text-muted">{s.email} · {s.status === "sent" ? "envoyée" : "brouillon ouvert"} {ago(s.updatedAt)}</span>
      {s.status !== "sent" && <button type="button" className="btn btn-sm btn-ghost ml-auto" onClick={() => void api("outreach.markSent", s.id).then(reload)}><Check size={13} />Je l'ai envoyée</button>}</li>)}</ul>}
  </section>;
}

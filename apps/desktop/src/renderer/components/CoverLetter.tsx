import { useEffect, useRef, useState } from "react";
import { Link2, Sparkles, Loader2, Copy, Check, FileDown, AlertTriangle } from "lucide-react";
import { api } from "../api"; import { toast } from "../overlay"; import { useDefaultConfig } from "./AIModelConfiguration"; import { askOnce } from "./aiDraft";

const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
export interface LetterOffer { url: string; title: string; company: string; text: string }
const EMPTY = { url: "", title: "", company: "", text: "", subject: "", body: "" };

/** Lettre de motivation : lien de l'offre (ou texte collé) + CV déjà ajouté → lettre relue, copiée ou enregistrée en PDF. Rien n'est envoyé. */
export function CoverLetter({ hasCv, prefill }: { hasCv: boolean; prefill?: { offer: LetterOffer; at: number } | null }) {
  const [open, setOpen] = useState(false); const [f, setF] = useState(EMPTY); const [hint, setHint] = useState({ title: "", company: "" }); const [note, setNote] = useState(""); const [reading, setReading] = useState(false); const [writing, setWriting] = useState(false); const [copied, setCopied] = useState(false);
  const [cfg, , ready] = useDefaultConfig("chat"); const alive = useRef(true); const card = useRef<HTMLElement>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // « Lettre de motivation » sur une offre de la liste : la carte s'ouvre avec l'offre déjà remplie.
  useEffect(() => { if (!prefill) return; setF({ ...EMPTY, url: prefill.offer.url, text: prefill.offer.text }); setHint({ title: prefill.offer.title, company: prefill.offer.company }); setNote(prefill.offer.text ? "" : "Cette offre n'a pas de texte enregistré : récupérez-le depuis le lien ou collez-le."); setOpen(true); setTimeout(() => card.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }, [prefill?.at]);
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF((cur) => ({ ...cur, [k]: e.target.value }));
  const read = async () => {
    setReading(true); setNote("");
    try {
      let r = await api("letter.offer", f.url.trim());
      // Site qui refuse la lecture directe (403…) ou page affichée par un script : l'offre s'ouvre dans une fenêtre, comme dans un navigateur.
      if (r.source === "error" || (r.source === "page" && r.note)) { setNote("Le site refuse la lecture directe : l'offre s'ouvre dans une fenêtre, qui se fermera toute seule une fois le texte lu. Si le site demande une vérification, faites-la dans cette fenêtre."); const w = await api("letter.readInWindow", f.url.trim()); if (w.text.length >= r.text.length) r = w; }
      setF((cur) => ({ ...cur, text: r.text || cur.text })); setHint({ title: r.title, company: r.company }); setNote(r.note ?? ""); if (!r.note) toast("Offre récupérée : relisez le texte avant de rédiger.", "success"); }
    catch (e: any) { setNote(errMsg(e)); } finally { setReading(false); }
  };
  const write = async () => {
    setWriting(true);
    try {
      const prompt = await api("letter.coverPrompt", { title: f.title || hint.title, company: f.company || hint.company, text: f.text });
      const answer = await askOnce(prompt, cfg, `Lettre de motivation ${f.company || hint.company || hint.title}`, alive); if (answer === null) return;
      const letter = await api("letter.parse", answer); setF((cur) => ({ ...cur, title: letter.title || cur.title, company: letter.company || cur.company, subject: letter.subject, body: letter.body }));
    } catch (e: any) { toast(errMsg(e), "error"); } finally { setWriting(false); }
  };
  const full = () => [f.subject.trim() && `Objet : ${f.subject.trim()}`, f.body.trim()].filter(Boolean).join("\n\n");
  const copy = () => { void navigator.clipboard?.writeText(full()).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); }, () => toast("Copie impossible : sélectionnez le texte à la main.", "error")); };
  const pdf = async () => { try { const p = await api("letter.savePdf", { subject: f.subject, body: f.body, company: f.company }); if (p) toast(`PDF enregistré : ${p}`, "success"); } catch (e: any) { toast(errMsg(e), "error"); } };
  const input = (k: "url" | "title" | "company", label: string, placeholder = "") => <label className="block"><span className="label">{label}</span><input className="input" value={f[k]} placeholder={placeholder} onChange={set(k)} /></label>;
  return <section ref={card} className="card p-4 mt-4" aria-label="Lettre de motivation">
    <div className="flex items-center gap-3 flex-wrap"><h2 className="text-[15px] font-semibold">Lettre de motivation</h2><span className="text-xs text-muted">Collez le lien d'une offre : la lettre est rédigée d'après l'offre et votre CV, puis copiée ou enregistrée en PDF.</span>
      <button type="button" className="btn btn-sm ml-auto" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Fermer" : "Rédiger une lettre"}</button></div>
    {open && <div className="mt-3 space-y-3">
      {!hasCv && <p role="alert" className="text-xs text-warning flex gap-2"><AlertTriangle size={14} className="shrink-0" aria-hidden />Ajoutez d'abord votre CV (carte « Mon profil ») : la lettre s'appuie dessus.</p>}
      <form className="flex gap-2 items-end" onSubmit={(e) => { e.preventDefault(); if (f.url.trim()) void read(); }}>
        <div className="flex-1">{input("url", "Lien de l'offre", "https://…")}</div>
        <button className="btn" disabled={reading || !f.url.trim()}>{reading ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}{reading ? "Lecture…" : "Récupérer l'offre"}</button></form>
      <p className="text-2xs text-muted">La page est lue une seule fois pour en extraire le texte ; si le site refuse, elle s'ouvre dans une fenêtre le temps de la lecture. LinkedIn, Indeed, Welcome to the Jungle, HelloWork et Glassdoor ne sont jamais lus : collez alors le texte de l'offre.</p>
      {note && <p role="status" className="text-xs text-warning flex gap-2"><AlertTriangle size={14} className="shrink-0" aria-hidden />{note}</p>}
      <label className="block"><span className="label">Texte de l'offre (c'est ce que l'IA lira)</span><textarea className="input" rows={6} value={f.text} onChange={set("text")} placeholder="Missions, profil recherché…" /></label>
      <button type="button" className="btn btn-sm btn-primary" disabled={writing || !ready || !hasCv || f.text.trim().length < 80} onClick={() => void write()}>{writing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}{writing ? "Rédaction…" : "Rédiger la lettre avec l'IA (utilise un peu d'abonnement)"}</button>
      {(f.body || f.subject) && <>
        <div className="grid gap-3 sm:grid-cols-2">{input("title", "Poste (déduit de l'offre par l'IA)")}{input("company", "Entreprise (déduite de l'offre par l'IA)")}</div>
        <label className="block"><span className="label">Objet</span><input className="input" value={f.subject} onChange={set("subject")} /></label>
        <label className="block"><span className="label">Lettre (modifiable)</span><textarea className="input" rows={16} value={f.body} onChange={set("body")} /></label>
        <div className="flex justify-end gap-2 flex-wrap"><button type="button" className="btn" onClick={() => { setF(EMPTY); setHint({ title: "", company: "" }); setNote(""); }}>Vider</button>
          <button type="button" className="btn" disabled={!f.body.trim()} onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copiée" : "Copier le texte"}</button>
          <button type="button" className="btn btn-primary" disabled={!f.body.trim()} onClick={() => void pdf()}><FileDown size={14} />Télécharger en PDF</button></div></>}
    </div>}
  </section>;
}

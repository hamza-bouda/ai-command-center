import { useEffect, useRef, useState } from "react";
import { ArrowUp, Loader2, Asterisk, ClipboardPaste, X } from "lucide-react";
import { api } from "../api"; import { useDefaultConfig, PROVIDER_LABEL, type ProviderId } from "../components/AIModelConfiguration";

const errMsg = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
const MODE_LABEL: Record<string, string> = { chat: "Chat", work: "Work", code: "Code" };
const fenced = (s: string) => { const f = "`".repeat(Math.max(3, (s.match(/`+/g) ?? []).reduce((m, x) => Math.max(m, x.length), 0) + 1)); return `${f}\n${s}\n${f}`; };
interface Decision { mode: "chat" | "work" | "code"; projectId?: string; needsProject?: "choose" | "add" }

/**
 * Lanceur rapide (raccourci global) : une demande, Entrée ; le mode (Chat, Work ou Code) est choisi comme sur l'accueil (règles locales),
 * et le presse-papiers peut être joint d'un clic (jamais lu ni envoyé sans votre action). Fenêtre sans cadre et transparente.
 */
export default function Quick() {
  const [cfg, setCfg, ready] = useDefaultConfig("chat"); const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const ta = useRef<HTMLTextAreaElement>(null);
  const [clip, setClip] = useState<{ chars: number; preview: string } | null>(null); const [useClip, setUseClip] = useState(false); const [dec, setDec] = useState<Decision>({ mode: "chat" }); const seq = useRef(0);
  useEffect(() => { document.documentElement.style.background = "transparent"; document.body.style.background = "transparent"; }, []);
  useEffect(() => { const f = () => { setText(""); setErr(""); setBusy(false); setUseClip(false); setDec({ mode: "chat" }); ta.current?.focus(); api("quick.clipboard").then(setClip).catch(() => setClip(null)); }; f(); window.addEventListener("focus", f); return () => window.removeEventListener("focus", f); }, []);
  useEffect(() => { const t = ta.current; if (t) { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 110) + "px"; } }, [text]);
  useEffect(() => { const n = ++seq.current; if (!text.trim()) { setDec({ mode: "chat" }); return; } const t = setTimeout(() => { let last = ""; try { last = localStorage.getItem("acc.code.project") ?? ""; } catch { /* ok */ } api("intent.route", { text, lastProjectId: last }).then((d: Decision) => { if (n === seq.current) setDec(d); }).catch(() => {}); }, 150); return () => clearTimeout(t); }, [text]);

  const go = async () => {
    const t = text.trim(); if (!t || busy || !ready) return; setBusy(true); setErr("");
    try {
      let msg = t; if (useClip) { const c = await api("quick.clipboardText"); if (c?.trim()) msg += `\n\n[Texte fourni (presse-papiers)]\n${fenced(c)}`; }
      const d: Decision = await api("intent.route", { text: t, lastProjectId: (() => { try { return localStorage.getItem("acc.code.project") ?? ""; } catch { return ""; } })() });
      if (d.mode === "code" && d.needsProject) { await api("app.openHome", t); return; } // pas de projet évident : on continue dans la fenêtre principale
      let c = cfg; const adv = await api("router.advice", cfg.provider); if (adv.recommended && adv.recommended !== cfg.provider) c = { provider: adv.recommended, model: null, effort: null };
      if (d.mode === "work") { const wid = await api("work.create", { title: t.replace(/\s+/g, " ").slice(0, 60), goal: t, provider: c.provider, model: c.model, effort: c.effort }); const w = await api("work.get", wid); await api("conv.send", w.conversation_id, msg, c, [], []); await api("app.openConversation", "work", wid); }
      else { const id = await api("conv.create", { mode: d.mode, submode: d.mode === "code" ? "direct" : undefined, provider: c.provider, model: c.model, effort: c.effort, projectId: d.mode === "code" ? d.projectId : undefined }); await api("conv.send", id, msg, c, [], []); await api("app.openConversation", d.mode, id); }
    } catch (e: any) { setErr(errMsg(e)); setBusy(false); }
  };
  const other: ProviderId = cfg.provider === "claude" ? "codex" : "claude";
  return <div className="h-screen p-3 select-none" onKeyDown={(e) => { if (e.key === "Escape") void api("app.hideQuick"); }}>
    <div className="rounded-[22px] border border-line-strong bg-panel overflow-hidden" style={{ boxShadow: "0 18px 60px rgba(0,0,0,.55)" }}>
      <div className="flex items-start gap-3 px-4 pt-4 pb-2"><Asterisk size={22} strokeWidth={2.5} className="text-accent mt-1 shrink-0" aria-hidden />
        <textarea ref={ta} autoFocus rows={1} className="flex-1 bg-transparent outline-none resize-none text-[16px] leading-7 placeholder:text-muted select-text" placeholder="Que voulez-vous faire ?" aria-label="Votre demande" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void go(); } }} /></div>
      {err && <p role="alert" className="px-4 pb-1 text-xs text-danger">{err}</p>}
      {clip && clip.chars > 0 && <div className="px-4 pb-1"><button type="button" className={`chip max-w-full ${useClip ? "!bg-accent-subtle !text-fg !border-accent" : ""}`} aria-pressed={useClip} data-testid="quick-clip" onClick={() => setUseClip(!useClip)} title="Joindre le contenu actuel du presse-papiers à votre demande"><ClipboardPaste size={13} aria-hidden /><span className="truncate">{useClip ? "Presse-papiers joint" : "Joindre le presse-papiers"} · {clip.chars > 8000 ? "8 000 premiers caractères" : `${clip.chars} caractères`}{!useClip && clip.preview ? ` : « ${clip.preview} »` : ""}</span>{useClip && <X size={12} aria-hidden />}</button></div>}
      <div className="flex items-center gap-2 px-3 pb-3 pt-1"><button type="button" className="chip" onClick={() => setCfg({ provider: other, model: null, effort: null })} title="Changer de fournisseur"><span className={`w-2 h-2 rounded-full ${cfg.provider === "claude" ? "bg-claude" : "bg-codex"}`} />{PROVIDER_LABEL[cfg.provider]}</button>
        <span className="chip" data-testid="quick-mode" title="Mode choisi d'après votre demande">Auto → {MODE_LABEL[dec.mode]}{dec.mode === "code" && dec.needsProject ? " (projet à choisir)" : ""}</span>
        <span className="text-2xs text-muted"><span className="kbd">Entrée</span> envoyer · <span className="kbd">Échap</span> fermer</span>
        <button type="button" aria-label="Envoyer" disabled={!text.trim() || busy || !ready} onClick={() => void go()} className="ml-auto h-9 w-9 rounded-full grid place-items-center bg-[var(--btn-primary)] text-white disabled:bg-raised disabled:text-muted disabled:cursor-not-allowed hover:bg-[var(--btn-primary-hover)] transition-colors">{busy ? <Loader2 size={16} className="animate-spin" /> : <ArrowUp size={18} strokeWidth={2.4} />}</button></div>
    </div></div>;
}

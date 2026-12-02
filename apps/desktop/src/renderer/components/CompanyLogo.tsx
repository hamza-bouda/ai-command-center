import { useEffect, useState } from "react";
import { api } from "../api";

const cache = new Map<string, Promise<string>>();
const PALETTE = ["#4f6df5", "#0f9d8a", "#c2410c", "#9333ea", "#be185d", "#0369a1", "#4d7c0f", "#b45309"];
const colorOf = (s: string) => PALETTE[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length]!;

/** Logo de l'entreprise ; à défaut, son initiale sur une couleur stable, pour distinguer les offres d'un coup d'œil. */
export function CompanyLogo({ name, domain, size = 36 }: { name: string; domain: string; size?: number }) {
  const [src, setSrc] = useState("");
  useEffect(() => { let on = true; setSrc(""); if (!domain) return; let p = cache.get(domain); if (!p) { p = api("logo.get", domain).catch(() => ""); cache.set(domain, p); } void p.then((s) => on && setSrc(s || "")); return () => { on = false; }; }, [domain]);
  const box = { width: size, height: size } as const;
  return src ? <img src={src} alt="" aria-hidden width={size} height={size} className="rounded-lg shrink-0 bg-white object-contain border border-line" style={box} />
    : <span aria-hidden className="rounded-lg shrink-0 grid place-items-center text-white font-semibold" style={{ ...box, background: colorOf(name || "?"), fontSize: size * 0.42 }}>{(name || "?").trim().charAt(0).toUpperCase()}</span>;
}

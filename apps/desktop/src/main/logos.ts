import { app } from "electron";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Logo d'une entreprise : récupéré une seule fois par domaine puis gardé sur le disque. Le domaine seul est envoyé au service d'icônes de Google ; rien d'autre. */
const DOMAIN = /^(?=.{3,80}$)([a-z0-9-]+\.)+[a-z]{2,}$/;
const pending = new Map<string, Promise<string>>();

export function logoFor(domain: string): Promise<string> {
  const d = domain.toLowerCase(); if (!DOMAIN.test(d)) return Promise.resolve("");
  let p = pending.get(d); if (!p) { p = load(d); pending.set(d, p); } return p;
}

async function load(d: string): Promise<string> {
  const dir = join(app.getPath("userData"), "logos"); mkdirSync(dir, { recursive: true }); const file = join(dir, d + ".png"); const none = join(dir, d + ".none");
  if (existsSync(file)) return "data:image/png;base64," + readFileSync(file).toString("base64");
  if (existsSync(none)) return "";
  try {
    const r = await fetch(`https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&url=${encodeURIComponent("https://" + d)}&size=128`, { signal: AbortSignal.timeout(10_000) });
    if (r.status === 404) { writeFileSync(none, ""); return ""; }
    if (!r.ok || !/^image\//.test(r.headers.get("content-type") ?? "")) return "";
    const buf = Buffer.from(await r.arrayBuffer()); if (buf.length < 100 || buf.length > 200_000) return ""; writeFileSync(file, buf); return "data:image/png;base64," + buf.toString("base64");
  } catch { return ""; }
}

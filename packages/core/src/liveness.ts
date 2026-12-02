/** Une offre est-elle encore ouverte ? Interroge l'API publique de la plateforme (Greenhouse, Lever, Ashby, SmartRecruiters), sinon la page elle-même.
 *  « inconnu » (réseau, page illisible) ne ferme jamais une offre : seule une preuve (404, offre absente, texte « n'est plus valable ») le fait. */
export type Liveness = "open" | "closed" | "unknown";
export interface ProbeResult { status: number; text: string; json?: any }
export type Probe = (url: string) => Promise<ProbeResult>;

export const defaultProbe: Probe = async (url) => {
  const r = await fetch(url, { redirect: "follow", headers: { Accept: "application/json,text/html;q=0.9" }, signal: AbortSignal.timeout(15_000) });
  const text = (await r.text()).slice(0, 300_000); let json: any; try { json = JSON.parse(text); } catch { /* page HTML */ }
  return { status: r.status, text, json };
};

/** Phrases par lesquelles les sites annoncent une offre retirée ou pourvue. */
export const CLOSED_TEXT = /no longer (available|open|accepting|valid|active)|n['’]est plus (valable|disponible|ouverte|active)|(job|position|posting|role|offer|vacancy) (has been |is |was )?(filled|closed|expired|removed|withdrawn)|offre (expir[ée]e|cl[ôo]tur[ée]e|retir[ée]e|pourvue)|n['’]existe plus|plus d['’]offre|no (open )?positions? (match|found)|this (job|position|posting) (is not|isn['’]t) available|we couldn['’]t find|page (not found|introuvable)|404/i;

const safeHttps = (u: string): URL | null => { try { const x = new URL(u); return x.protocol === "https:" && !/^(localhost|\[|\d{1,3}(\.\d{1,3}){3}$)/i.test(x.hostname) ? x : null; } catch { return null; } };
const stripTags = (h: string) => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 20_000);

export async function checkOffer(url: string, probe: Probe = defaultProbe, cache: Map<string, Promise<ProbeResult>> = new Map()): Promise<Liveness> {
  const u = safeHttps(url); if (!u) return "unknown";
  const once = (k: string) => { let p = cache.get(k); if (!p) { p = probe(k); cache.set(k, p); } return p; };
  const parts = u.pathname.split("/").filter(Boolean); const host = u.hostname.toLowerCase();
  try {
    let m: RegExpExecArray | null;
    if (/^(job-boards|boards)(\.eu)?\.greenhouse\.io$/.test(host) && parts[1] === "jobs" && /^\d{3,20}$/.test(parts[2] ?? "") && /^[\w-]{1,60}$/.test(parts[0]!)) {
      const r = await once(`https://boards-api.greenhouse.io/v1/boards/${parts[0]}/jobs/${parts[2]}`); return r.status === 404 ? "closed" : r.status === 200 ? "open" : "unknown";
    }
    if (host === "jobs.lever.co" && /^[\w-]{1,60}$/.test(parts[0] ?? "") && /^[0-9a-f-]{36}$/i.test(parts[1] ?? "")) {
      const r = await once(`https://api.lever.co/v0/postings/${parts[0]}/${parts[1]}`); return r.status === 404 ? "closed" : r.status === 200 ? "open" : "unknown";
    }
    if (host === "jobs.ashbyhq.com" && /^[\w.-]{1,60}$/.test(parts[0] ?? "") && /^[0-9a-f-]{36}$/i.test(parts[1] ?? "")) {
      const r = await once(`https://api.ashbyhq.com/posting-api/job-board/${parts[0]}`); if (r.status !== 200 || !Array.isArray(r.json?.jobs)) return "unknown";
      return r.json.jobs.some((j: any) => String(j.id ?? "") === parts[1] || String(j.jobUrl ?? "").includes(parts[1]!)) ? "open" : "closed";
    }
    if (/^(jobs|careers)\.smartrecruiters\.com$/.test(host) && (m = /^([\w-]{1,60})$/.exec(parts[0] ?? "")) && /^\d{6,30}/.test(parts[1] ?? "")) {
      const r = await once(`https://api.smartrecruiters.com/v1/companies/${m[1]}/postings/${/^\d+/.exec(parts[1]!)![0]}`);
      return r.status === 404 ? "closed" : r.status === 200 ? (r.json?.active === false ? "closed" : "open") : "unknown";
    }
    const r = await probe(u.href);
    if (r.status === 404 || r.status === 410) return "closed";
    if (r.status === 200) return CLOSED_TEXT.test(stripTags(r.text).slice(0, 6000)) && stripTags(r.text).length < 3000 ? "closed" : "open";
    return "unknown";
  } catch { return "unknown"; }
}

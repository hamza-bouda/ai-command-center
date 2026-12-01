/** Texte brut à partir du HTML d'une offre ou d'un e-mail. Le résultat est affiché comme du texte, jamais comme du HTML. */
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", ccedil: "ç", ocirc: "ô", icirc: "î", ugrave: "ù", rsquo: "’", ndash: "–", mdash: "—", middot: "·" };
export const unescapeHtml = (s: string) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => { if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m; const n = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m; });
/** `escaped` : le HTML arrive lui-même encodé en entités (Greenhouse). */
export function htmlToText(html: string, escaped = false): string {
  const src = escaped ? unescapeHtml(html) : html;
  return unescapeHtml(src.replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<li\b[^>]*>/gi, "\n• ").replace(/<\/?(br|p|div|ul|ol|tr|table|h\d)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

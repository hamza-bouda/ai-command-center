export const FAILOVER_SETTING = "failover.auto";
/** Détection d'une limite d'abonnement dans le texte d'erreur d'une exécution. */
export const LIMIT_ERROR_RE = /limit|quota|usage/i;
export interface FailoverInput {
  enabled: boolean; mode: string; status: string; errorText: string; lastUserText: string;
  /** Cette exécution est déjà une reprise automatique : jamais de rebond en boucle. */
  alreadyFailingOver: boolean; other: { available: boolean; limited: boolean } | null;
}
export interface FailoverDecision { go: boolean; reason: string }

/**
 * Bascule automatique vers l'autre fournisseur, volontairement étroite : réglage activé par l'utilisateur, Chat seulement
 * (aucun outil, rien à défaire), sans pièce jointe (leur contenu n'est pas conservé), une seule fois, autre fournisseur utilisable.
 * Work et Code gardent la bascule manuelle : un agent a pu modifier des fichiers avant l'échec.
 */
export function decideFailover(i: FailoverInput): FailoverDecision {
  if (!i.enabled) return { go: false, reason: "réglage désactivé" };
  if (i.status !== "failed" || !LIMIT_ERROR_RE.test(i.errorText)) return { go: false, reason: "pas une limite d'abonnement" };
  if (i.mode !== "chat") return { go: false, reason: "réservé au Chat" };
  if (/📎|🖼/.test(i.lastUserText)) return { go: false, reason: "message avec pièce jointe" };
  if (i.alreadyFailingOver) return { go: false, reason: "déjà basculé une fois" };
  if (!i.other || !i.other.available || i.other.limited) return { go: false, reason: "l'autre fournisseur n'est pas utilisable" };
  return { go: true, reason: "ok" };
}

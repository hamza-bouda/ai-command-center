# 05 — Bascule automatique à la limite

## Problème
Quand Claude ou Codex atteint sa limite d'abonnement, la conversation s'arrête avec un message ; l'utilisateur doit changer de fournisseur à la main et renvoyer son message. Le routeur et la bannière détectaient déjà la limite, et le changement de fournisseur transmet déjà le contexte : ce qui manquait est le renvoi automatique et un consentement unique.

## Comportement
- Réglage (Paramètres › Application) **désactivé par défaut** : « Basculer automatiquement vers l'autre fournisseur quand la limite est atteinte (Chat) ».
- Activé : si une réponse de Chat échoue pour limite d'abonnement et que l'autre fournisseur est connecté par abonnement et non limité, le dernier message est renvoyé **une seule fois** à l'autre fournisseur (contexte de la conversation transmis comme pour un changement manuel). Une notification et une entrée d'historique le tracent.

## Règles (décision pure et testée : `failover.ts`)
- Chat uniquement : Work et Code gardent la bascule manuelle, car un agent a pu modifier des fichiers avant l'échec.
- Pas de bascule si le message avait une pièce jointe ou une image (leur contenu n'est pas conservé).
- Jamais de boucle : une reprise automatique qui échoue à son tour s'arrête là.
- Aucune limite n'est contournée : l'autre abonnement est utilisé, pas une clé API.

## Hors périmètre
Bascule avant l'envoi d'après le quota mesuré ; retour automatique au fournisseur initial ; Work/Code.

## Critères d'acceptation
13 tests de décision ; 5 tests d'intégration avec faux fournisseurs (désactivé, nominal, anti-boucle, Code, pièce jointe) ; bout en bout sur le réglage.

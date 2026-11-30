# 02 — Missions : une vue unique

## Problème
Sessions, Tâches, Orchestrateur, Workflows, Comparaison : l'utilisateur doit savoir dans quelle page chercher ce qu'il a lancé, et chaque page a son propre vocabulaire d'état.

## Décision d'architecture
**Aucune table n'est fusionnée** (192+ tests et des pages entières en dépendent). La « mission » est une **vue** qui agrège les conversations (Chat, Work, Code direct) et les orchestrations multi-agents, avec un état commun : *Il faut vous*, *En cours*, *Échec*, *Terminé*, *Pas encore lancé*.

## Comportement
- Page **Missions** (barre latérale) : liste unifiée, ce qui demande l'utilisateur d'abord, filtrable par état ; chaque ligne ouvre la page d'origine.
- **Plan multi-agents** (conversations Code d'un projet) : après confirmation, un agent Orchestrateur propose un plan à partir d'un résumé de la conversation (demande initiale, dernière précision, dernier état) ; l'utilisateur relit et approuve le plan comme d'habitude. La conversation d'origine reste intacte.
- « Enregistrer comme routine » existe déjà dans l'orchestrateur (« Enregistrer comme workflow ») ; la vue y renvoie.

## Règles
- Escalade refusée avec un message clair : conversation introuvable, hors Code, sans projet, ou vide.
- L'escalade consomme un peu d'abonnement (le planificateur) : confirmation explicite.
- Les anciennes pages restent accessibles et inchangées.

## Hors périmètre
Escalade depuis Chat/Work (pas de projet) ; fusion des tables ; déplacement des anciennes pages sous « Avancé » ; reprise automatique du contexte des fichiers modifiés dans le plan.

## Critères d'acceptation
10 tests (états, exclusions, tri, filtre, jetons, liens, escalade et refus) ; bout en bout : une conversation créée apparaît dans Missions avec son état.

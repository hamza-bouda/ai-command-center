# 06 — Boîte « À valider »

## Problème
Ce qui attend une décision humaine est éparpillé : approbations Codex dans la session, portes d'orchestration dans l'orchestrateur, plans à approuver, changements isolés dans Git. Un agent peut attendre longtemps sans que l'utilisateur le sache.

## Comportement
- Page **À valider** (barre latérale, avec compteur) : une liste unique, du plus ancien au plus récent.
- Quatre types : approbation d'agent (Autoriser / Refuser), étape d'orchestration à autoriser (Autoriser / Refuser), plan à valider (ouvrir et relire), changements d'un worktree à relire (ouvrir Git).
- L'accueil affiche un bandeau « N éléments attendent votre décision » quand la liste n'est pas vide.

## Règles
- Aucune nouvelle logique de décision : les boutons appellent les mêmes méthodes que les pages d'origine (`approval.resolve`, `orch.resolveGate`).
- Un plan ou une fusion n'est jamais approuvé d'un clic depuis la boîte : l'utilisateur doit les relire.
- Les approbations d'exécutions terminées, les portes d'orchestrations annulées, les worktrees fusionnés ou encore en cours de travail n'apparaissent pas.

## Hors périmètre
Notification système dédiée ; regroupement par projet ; « ignorer » un élément.

## Critères d'acceptation
8 tests SQL (chaque type, exclusions, tri, plafond, troncature) ; bout en bout : page vide, entrée de navigation, méthode IPC.

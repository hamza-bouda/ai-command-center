# 03 — Équipe d'agents suggérée

## Problème
Le mode assisté de l'orchestrateur sait déjà faire proposer un plan (avec les bons rôles) par un agent, mais il fallait savoir qu'il existe, quitter l'accueil et formuler l'objectif à nouveau. Une demande large partait en conversation simple, avec un seul agent.

## Comportement
- Dans l'entrée Auto, quand le message est routé vers Code (projet connu) et qu'il est **large**, une carte propose « une équipe d'agents irait plus vite » avec les rôles suggérés (Architecte, Backend, Frontend, Testeur QA, Reviewer…) et la raison (demande longue, plusieurs points, plusieurs domaines, grande ampleur).
- **Préparer un plan d'équipe** : un agent Orchestrateur propose le plan à partir du message (les rôles suggérés sont joints comme conseil) ; l'utilisateur est emmené sur l'orchestrateur, relit, modifie et approuve. **Rien ne s'exécute avant cette approbation.**
- **Rester en conversation simple** écarte la carte (pour ce message).

## Règles (locales, aucun token pour décider : `team.ts`)
- Score ≥ 3 parmi : longueur, 3 points ou plus, plusieurs domaines (données, serveur, interface, sécurité, déploiement), mots de grande ampleur (refonte, de bout en bout, migration…), étapes décrites.
- Une petite demande n'est jamais concernée. Maximum 7 rôles ; architecte, QA et reviewer sont conservés en priorité ; tous les rôles existent dans les modèles d'agents.
- Seule la préparation du plan consomme de l'abonnement, après un clic explicite.

## Hors périmètre
Choix automatique du nombre d'agents en parallèle ; lancement sans relecture ; suggestion en Chat/Work.

## Critères d'acceptation
12 tests (petites demandes, refonte, liste de points, plafond, existence des rôles, indication) ; bout en bout : pas de carte pour une petite demande, carte avec rôles pour une grande, fermeture.

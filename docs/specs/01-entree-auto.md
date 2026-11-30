# 01 — Entrée unique « Auto »

## Problème
Pour démarrer, l'utilisateur doit choisir un mode (Chat, Work, Code), un fournisseur, un modèle et un effort. C'est un travail d'expert avant même d'écrire la première phrase.

## Comportement
- L'accueil affiche un champ « Que voulez-vous faire ? » (pièces jointes et images possibles).
- Pendant la frappe, une pastille indique la décision : « Auto → Chat · Claude ». Un clic permet de forcer Chat, Work ou Code (et, en Code, le projet).
- À l'envoi, la conversation (ou le travail) est créée dans le mode choisi et le message est envoyé ; l'application ouvre la page correspondante.
- Les trois cartes de mode restent, en liens secondaires.

## Règles de routage (locales, aucun appel IA, aucun token consommé)
1. Mode forcé par l'utilisateur : toujours respecté.
2. Un projet enregistré est nommé dans le message, ou un chemin de fichier de code / une trace d'erreur est présent, ou une demande d'action sur du code (corriger un bug, refactorer, implémenter, commit, tests…) → **Code**. Le projet vient du nom cité, sinon du dernier utilisé, sinon du seul existant ; s'il y en a plusieurs sans indice, l'utilisateur choisit dans la pastille ; s'il n'y en a aucun, on propose d'en ajouter un.
3. Un document joint (hors images) ou le mot « livrable » → **Work**.
4. Sinon → **Chat**.
- Fournisseur : celui par défaut du mode ; s'il est limité ou indisponible, celui que recommande `routerAdvice`. Jamais de contournement d'abonnement.

## Hors périmètre
Classification par IA ; choix automatique du modèle/effort (on garde le défaut du mode) ; transfert de pièces jointes comme sources Work (elles sont injectées au message).

## Critères d'acceptation
- Table de routage testée (vitest) : au moins 20 cas dont les ambiguïtés.
- La pastille se met à jour en moins de 300 ms sans appel réseau ni consommation.
- Forcer un mode ou un projet change la destination.
- Code sans projet n'échoue pas : un choix est proposé.

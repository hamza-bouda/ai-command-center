# 09 — Catalogue de connecteurs

## Problème
Ajouter un serveur MCP demande de connaître sa commande ou son URL, son transport et ses arguments : un travail de développeur qui empêche de brancher Notion, GitHub ou un navigateur.

## Comportement
- Bouton **Catalogue de connecteurs** (MCP et Skills) : 9 connecteurs par catégorie (Notion, Linear, GitHub, Sentry, Context7, navigateur Playwright, lecture de pages web, mémoire, dossier partagé).
- **Ajouter** crée le serveur avec les bons paramètres et les bons modes, puis **teste la connexion pour de vrai** et affiche le résultat (nombre d'outils, ou la marche à suivre : « Se connecter » pour la connexion officielle de l'agent).
- Dossier partagé : demande le dossier (un seul) avant d'ajouter.

## Règles
- Aucun secret n'est saisi ni stocké ici : les services en ligne passent par la connexion officielle de Claude/Codex (déjà gérée).
- Le Chat n'est jamais activé d'office (ses outils deviendraient disponibles) ; modes proposés : Code, parfois Work.
- Les serveurs locaux annoncent leur prérequis (Node.js ou Python/uv) ; une valeur saisie commençant par « - » est refusée (injection d'option).
- Les adresses viennent de la documentation publique des éditeurs, non vérifiées par un appel réel dans ce dépôt : le test de connexion est le juge, et un échec est affiché tel quel.
- Gmail, Google Drive et autres sans adresse officielle vérifiée sont volontairement absents (message dans la fenêtre).

## Hors périmètre
Catalogue distant mis à jour automatiquement ; saisie de clés d'API ; installation des prérequis (Node, uv).

## Critères d'acceptation
6 tests (unicité, formes valides, aucun Chat, conversion de configuration, refus des saisies, acceptation par le gestionnaire d'extensions pour chaque connecteur) ; bout en bout : le catalogue s'ouvre et liste les connecteurs.

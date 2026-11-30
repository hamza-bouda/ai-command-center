# 08 — Lanceur rapide : routage et presse-papiers

## Problème
Le lanceur global existait déjà (raccourci, fenêtre sans cadre) mais il ne savait faire que du Chat, et il fallait recopier à la main le texte à traiter.

## Comportement
- Le lanceur choisit le mode comme l'accueil (« Auto → Chat / Work / Code », mêmes règles locales). Work crée un travail ; Code utilise le projet cité, le dernier utilisé ou le seul projet.
- Code sans projet évident : la demande est transmise à la fenêtre principale (l'accueil, message prérempli) pour choisir le projet, au lieu d'échouer.
- Si le presse-papiers contient du texte, une pastille « Joindre le presse-papiers · N caractères » apparaît ; un clic l'ajoute à la demande dans un bloc de code balisé (8 000 caractères maximum).

## Règles de confidentialité
- Le contenu du presse-papiers n'est lu en entier **que si vous cliquez** la pastille ; avant, seul un aperçu de 60 caractères est affiché dans le lanceur, qui est local à la machine.
- Rien n'est envoyé à un modèle sans votre validation (Entrée).
- Fournisseur : celui par défaut ; s'il est limité, celui que recommande le routeur.

## Hors périmètre
Capture automatique du texte sélectionné (simuler Ctrl+C dans une autre application est trop intrusif : copiez d'abord) ; fichiers déposés dans le lanceur ; choix du projet dans le lanceur.

## Critères d'acceptation
Bout en bout : mesures du presse-papiers plafonnées ; le lanceur affiche Chat, Work puis Code selon la demande. Le routage lui-même est couvert par les 24 tests de la spécification 01.

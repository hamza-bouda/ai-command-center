# 04 — Galerie de recettes

## Problème
Même avec l'entrée Auto, la page blanche reste un frein : l'utilisateur ne sait pas quoi demander, ni comment formuler une demande efficace.

## Comportement
- Sous l'entrée Auto, une galerie de recettes filtrable par catégorie (Documents, Écrire, Analyser, Apprendre, Code, Mes recettes).
- Un clic sur une recette : si elle a des champs (sujet, public…), une fenêtre les demande ; puis le message est **préparé dans la zone de saisie** avec le bon mode. Rien n'est envoyé sans validation (aucune consommation surprise).
- Une recette qui demande un document ou un projet l'indique sur sa carte et dans la ligne d'aide.
- « Enregistrer comme recette » (apparaît dès qu'un message fait 10 caractères) conserve le message et son mode dans « Mes recettes » ; suppression confirmée.

## Règles
- 12 recettes livrées (logique en `packages/core/src/recipes.ts`, testée). Chaque recette de code exige un projet, chaque recette « document » est en Work.
- Les recettes personnelles sont stockées localement (réglage `recipes.custom`), 30 maximum, validées à la lecture (le mal formé est ignoré).
- Aucun appel IA pour préparer une recette.

## Hors périmètre
Champs à variables dans les recettes personnelles (le message est enregistré tel quel) ; partage/import de recettes ; recettes qui joignent automatiquement un document.

## Critères d'acceptation
- Tests : intégrité des recettes, remplissage des champs, routage cohérent avec le mode de chaque recette, lecture robuste des recettes personnelles.
- Bout en bout : clic sur une recette → texte et mode préparés ; recette à champs → fenêtre puis texte rempli.

# 10 — Résumé de fin de mission

## Problème
À la fin (ou à l'arrêt) d'une mission, il faut ouvrir plusieurs pages pour savoir ce qui est fait, ce qui reste, quels fichiers ont changé, ce que cela a coûté, et quoi faire ensuite.

## Comportement
Bouton **Résumé** sur chaque ligne de la page Missions → panneau avec :
- une phrase de situation (« 2 étapes sur 3 faites, le reste demande votre attention ») ;
- **Fait** / **Reste à faire** (étapes, autorisations en attente, dernier échec) ;
- **Fichiers touchés** (journal des modifications détectées) ;
- exécutions, tokens, équivalent API et durée **mesurés** ;
- **actions** : Ouvrir/Reprendre la conversation ; pour une orchestration : Reprendre (en pause), Relancer une étape bloquée (3 max), Arrêter la mission (confirmé), Ouvrir (rapport, enregistrement en workflow).

## Règles
- Aucune donnée inventée : tout vient des tables existantes ; coût absent si non chiffré.
- **« Annuler tout » n'existe pas** : l'application ne peut pas défaire des fichiers déjà modifiés ; le panneau le dit (note) et renvoie vers Git. « Arrêter » annule seulement ce qui est en cours.
- Les actions réutilisent les appels existants (`orch.resume`, `orch.retryTask`, `orch.cancel`).

## Hors périmètre
Résumé rédigé par une IA (consommerait des tokens) ; retour arrière des fichiers ; résumé des comparaisons et workflows isolés.

## Critères d'acceptation
13 tests (conversation vide/terminée/échec/en cours/Work, orchestration terminée/partielle/porte/annulée, agrégats, plafonds) ; bout en bout : le panneau s'ouvre et affiche l'état d'une mission jamais lancée.

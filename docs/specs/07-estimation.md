# 07 — Estimation avant lancement

## Problème
L'utilisateur lance une tâche sans savoir si elle est légère ou si elle risque d'épuiser sa fenêtre d'abonnement (5 h / 7 jours).

## Comportement
- Sous l'entrée Auto, dès qu'un message est saisi : « ≈ 12 k tokens (souvent 8 k à 20 k), équivalent API ≈ $0.05 d'après vos 12 dernières exécutions. Claude : 30 % de la fenêtre utilisée. »
- Avertissement (orange) si la fenêtre est utilisée à 85 % ou plus, ou à 60 % pour une tâche habituellement lourde.
- Fournisseur limité : message clair et, si l'utilisateur n'a rien forcé, estimation pour le fournisseur qui sera réellement utilisé.

## Règles
- Estimation **uniquement** d'après l'historique mesuré du même mode et du même fournisseur (30 dernières exécutions terminées, quartiles, médiane). Sans historique : « Pas encore d'historique », jamais de chiffre inventé. Moins de 5 exécutions : annoncé comme peu fiable.
- Les USD sont des équivalents au tarif API public, non facturés ; absents si moins de la moitié des exécutions est chiffrée.
- Aucun appel IA, aucun token consommé pour estimer.

## Hors périmètre
Conversion tokens → pourcentage de quota (la capacité de la fenêtre n'est pas exposée par les fournisseurs) ; estimation selon la longueur du message ; estimation d'une orchestration multi-agents.

## Critères d'acceptation
12 tests (calcul, fenêtre de 30, additions par exécution, USD, messages) ; bout en bout : message saisi → ligne d'estimation affichée.

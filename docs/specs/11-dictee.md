# 11 — Dictée vocale

## Statut : bloqué techniquement, contournement documenté

La reconnaissance vocale intégrée à Electron échoue (erreur réseau, testée : le service de reconnaissance de Chromium n'est pas disponible dans Electron). Il n'existe pas de dictée locale embarquée sans installer un modèle de plusieurs centaines de Mo, ce qui sort du périmètre « simplifier ».

## Ce qui est fait
- Bouton **Dicter** (micro) dans la zone de saisie : place le curseur dans la zone de texte et rappelle d'appuyer sur **Windows + H** (dictée de Windows, locale et sans compte), qui écrit directement dans le champ.
- Le bouton ne prétend pas enregistrer : il le dit dans son infobulle.

## Pistes écartées
- Reconnaissance Chromium/Web Speech : testée, ne fonctionne pas.
- Simuler la touche Windows + H depuis l'application : impossible sans outil externe.
- Modèle local de transcription (type Whisper) : lourd, à décider séparément.

## Critères d'acceptation
Bout en bout : le bouton est présent, accessible (nom explicite) et ne casse pas l'audit d'accessibilité.

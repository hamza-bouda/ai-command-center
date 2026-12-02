# 12 — Candidatures de stage

## État
- **Étape 1 codée** (page « Stages ») : profil et CV, import `.eml` ou offre collée, dédoublonnage, tri local sans token, suivi (à voir, retenue, envoyée, écartée). La lecture des alertes n'a été essayée que sur des e-mails fabriqués : à ajuster sur de vraies alertes.
- **Étape 2 codée** (2026-12-01) : « Entreprises suivies » via les API publiques de Greenhouse, Lever, Ashby et SmartRecruiters ; stages en France seulement ; une collecte par jour tant que l'application est ouverte. Autres pages carrières, France Travail et lecture de boîte e-mail : pas faits.
- Welcome to the Jungle : ses CGU (version du 27 avril 2026, section 10) interdisent robots et extraction automatisée. Bloqué, comme LinkedIn, Indeed, Glassdoor ; HelloWork aussi, faute de lecture de ses conditions.
- Étapes 3 et 4 (bouton « Postuler ») : pas commencées. Un essai du remplissage par agent sur un faux site vient d'abord.

## Problème
Chercher chaque jour les offres de stage sur de nombreux sites, trier, rédiger et remplir les mêmes formulaires prend des heures.

## Décisions prises
- Zone : France. Sources visées : LinkedIn, Indeed, Glassdoor, Welcome to the Jungle, HelloWork, sites d'entreprises et autres sites de stages.
- **Chaque envoi est validé par l'utilisateur** (dans « À valider », un par un ou par lot).

## Limites à connaître
- « N'importe quel site » n'est pas garanti : connexion obligatoire, captcha, formulaire en plusieurs étapes. Dans ces cas l'agent s'arrête et rend la main. Aucun contournement de captcha.
- LinkedIn : son aide officielle interdit les logiciels tiers qui collectent ou automatisent l'activité sur le site. Valider avant l'envoi n'y change rien si c'est un robot qui navigue ou remplit.
- Indeed et Glassdoor : interdiction rapportée par une source secondaire seulement, non confirmée dans leurs conditions officielles. Traités comme LinkedIn tant que ce n'est pas vérifié.
- Welcome to the Jungle : la charte d'utilisation (destinée aux clients) ne parle pas des robots ; les CGU, non lues, restent à vérifier.
- HelloWork : conditions côté candidat non trouvées. Aucune automatisation avant lecture.

## Méthode par source
| Source | Collecte | Candidature |
|---|---|---|
| LinkedIn, Indeed, Glassdoor | Fichiers `.eml` d'alertes déposés dans l'application, ou texte de l'offre collé | Lettre et réponses préparées ; **l'utilisateur remplit et envoie** |
| Welcome to the Jungle, HelloWork | Fichiers d'alerte ou texte collé ; automatisation seulement si les conditions le permettent | Idem tant que non vérifié |
| France Travail | API « Offres d'emploi » (licence à accepter, identifiants) ; part de stages à mesurer | Selon l'offre |
| Sites d'entreprises | Liste d'entreprises fournie ; pages carrières lues chaque jour | Formulaire rempli par l'agent, envoi après validation, si le site ne l'interdit pas |

La bonne alternance a une API gratuite mais vise l'apprentissage : hors périmètre pour des stages.

## E-mails et identifiants
- L'application n'a aujourd'hui **aucun accès à une boîte e-mail** (aucun code IMAP, Outlook ou Gmail). Étape 1 : dépôt de fichiers `.eml` ou texte collé. La collecte des grands sites n'est donc **pas automatique chaque jour** ; la lecture de boîte reste une décision à prendre.
- L'application n'a **pas de coffre à identifiants**. L'API France Travail en exige : soit on ajoute un stockage chiffré par Windows (`safeStorage` d'Electron), exception à la règle « aucun secret », soit on se passe de cette source. À décider.

## Comportement
1. **Profil de candidature** : CV (PDF ou Word, converti localement), domaine, villes, télétravail, date de début, durée, langues, mots à exclure. Réponses types aux questions fréquentes (convention de stage, disponibilité, autorisation de travail).
2. **Collecte quotidienne** (automatisation) : sans doublon d'un jour à l'autre. L'application doit être ouverte ; une échéance manquée est rattrapée au démarrage si l'option est activée.
3. **Tri** : filtre local d'abord (aucun token), puis notation par un modèle des meilleures offres seulement, avec plafond quotidien.
4. **Préparation** : lettre et réponses par offre, à partir du CV et du profil uniquement.
5. **Validation** : l'offre, la lettre, les réponses et une capture du formulaire rempli apparaissent dans « À valider ».
6. **Envoi** après accord, puis suivi : nouvelle, notée, préparée, approuvée, envoyée, échec, écartée.

## Règles
- Aucune information inventée (diplôme, expérience, niveau de langue). Champ sans réponse connue : la question est posée à l'utilisateur.
- LinkedIn, Indeed, Glassdoor : liste de domaines bloqués **dans le code**, vérifiée avant toute requête et toute action du navigateur (redirections comprises). Leurs pages ne sont jamais lues ni pilotées par l'application ou l'agent ; seul l'utilisateur peut ouvrir un lien, d'un clic, dans son propre navigateur.
- Aucun mot de passe saisi ni stocké : la connexion aux sites est faite par l'utilisateur.
- Un envoi approuvé ne vaut que pour le contenu montré. Si le formulaire change, nouvelle validation.
- Le texte des offres et des pages est une donnée, jamais une instruction pour l'agent.
- Jamais deux candidatures à la même offre.

## Livraison, un commit par étape
1. Profil, import par alertes ou lien, dédoublonnage, tri, suivi.
2. Collecte quotidienne (API, pages carrières).
3. Lettres et réponses, passage par « À valider ».
4. Remplissage assisté des sites d'entreprises (navigateur Playwright).

## Hors périmètre
Contournement de captcha ou d'anti-robot ; messages automatiques aux recruteurs. (Décision de l'utilisateur du 2026-12-02 : l'envoi sans validation par candidature est permis en « mode automatique », voir plus bas.)

## Critères d'acceptation
Tests unitaires : dédoublonnage, filtre local, états, refus d'envoi sans approbation, refus d'un domaine bloqué. Bout en bout sur un **faux site d'offres local** : aucune candidature réelle envoyée par les tests.

## À fournir
CV ; domaine, villes, date de début, durée ; liste d'entreprises visées ; messagerie qui reçoit les alertes ; décision sur les identifiants France Travail.

## Sources (recherche du 2026-11-30)
- https://www.linkedin.com/help/linkedin/answer/a1341387
- https://blog.fastapply.co/which-job-boards-allow-auto-apply-2026 (secondaire, éditeur d'un outil de candidature)
- https://www.data.gouv.fr/dataservices/api-offres-demploi
- https://www.data.gouv.fr/dataservices/api-la-bonne-alternance
- https://www.welcometothejungle.com/fr/pages/acceptable-use-policy

## Candidature spontanée (2026-12-01)
- Une adresse fournie par l'utilisateur ; jamais devinée ni collectée. Lettre rédigée par un modèle (conversation Chat) à partir du texte du CV et des notes, relue et modifiable.
- « Ouvrir dans Outlook » crée un brouillon dans Outlook classique avec le CV joint. **Le code n'envoie jamais** : l'envoi est le clic de l'utilisateur.
- Un destinataire à la fois, 10 nouveaux par jour au plus, pas de renvoi à une adresse marquée envoyée.
- Non essayé en réel : l'ouverture du brouillon dans Outlook et la rédaction par le modèle.

## Postulation par formulaire
Aucune API de candidature n'est ouverte aux candidats (Greenhouse et Lever exigent la clé de l'employeur). Seule voie : remplissage dans un navigateur, avec validation avant envoi (choix de l'utilisateur).

### Postulation assistée (codée, 2026-12-01)
- « Postuler » (offres hors sites bloqués) ouvre le site dans une fenêtre isolée : sans preload, bac à sable, permissions, fenêtres surgissantes et téléchargements refusés.
- « Remplir cette page » : identité, liens et réponses retenues ; CV joint. **Aucun clic, aucun envoi** par le code. Aucun modèle, aucun abonnement.
- Toujours laissés à l'utilisateur : cases à cocher, boutons radio, listes personnalisées. Questions sensibles (salaire, visa, diversité, consentement) : jamais remplies d'office ni mémorisées.

Essai en lecture seule sur de vrais formulaires (champs reconnus, rien rempli ni envoyé) :
| Plateforme | Reconnus | CV | Restent |
|---|---|---|---|
| Greenhouse (Dataiku) | prénom, nom, e-mail, téléphone, LinkedIn, GitHub | reconnu | pays, ville (listes), visa, genre, questions de l'entreprise |
| Ashby (Alan) | nom, e-mail, lieu, téléphone, LinkedIn, GitHub | reconnu | 4 questions libres |
| SmartRecruiters (Ubisoft) | prénom, nom, e-mail (x2), téléphone, LinkedIn | **non reconnu** | ville (liste), 1 question |

Non essayé : le remplissage et la pièce jointe sur un vrai site (vérifiés sur un faux formulaire local seulement).

### Essai réel du remplissage (2026-12-02)
Lever (Malt), identité fictive, rien cliqué ni envoyé : nom complet, e-mail, téléphone, LinkedIn remplis ; CV joint (`resume`). Cases et boutons radio non touchés (6 questions laissées à l'utilisateur dont consentement et salaire). Ville (« location ») non remplie faute de ville dans le profil. Commande : `node tools/e2e/real.mjs apply_real <url du formulaire>`. Greenhouse (Dataiku) : prénom, nom, prénom d'usage, e-mail, téléphone, LinkedIn remplis, CV joint ; pays, ville, visa, salaire, consentement restent à l'utilisateur. Ashby (Alan) : nom, e-mail, téléphone, LinkedIn remplis, CV joint ; 4 questions libres restent. SmartRecruiters (Devoteam) : le formulaire est à l'adresse « Je suis intéressé(e) » (lien simple, `/oneclick-ui/…`), pas sur la page de l'offre. Prénom, nom, e-mail (x2), téléphone, LinkedIn remplis ; CV joint. Le CV n'était pas reconnu car son champ est dans un composant web au libellé générique (« Choisissez un fichier… ») : le code lit maintenant l'attribut `data-test` du composant et écarte la zone « postuler avec un CV ». Reste : ville, question libre. Limite du contrôle : la lecture des valeurs de Greenhouse ne les montre pas (champs sans nom), seul le décompte du script les atteste.

SmartRecruiters : « Postuler » ouvre directement le formulaire. À la collecte, l'adresse du formulaire est construite avec l'identifiant public (uuid) de l'annonce ; pour une offre déjà collectée, elle est retrouvée à l'ouverture par une requête à l'API publique (repli sur la page de l'offre si elle échoue). Essai réel : page d'offre Devoteam → formulaire ouvert, champs remplis, CV joint.

### Réponses types et essais Outlook / lettre (2026-12-02)
- **Réponses types** (page Stages) : écrites une fois, reprises dans chaque formulaire pour les champs texte et les listes dont la question correspond (début, durée, autorisation de travail, visa, salaire, déménagement, source, pays, convention, anglais, motivation). Une réponse écrite là est un choix explicite : elle sert aussi pour salaire, visa et autorisation. **Jamais** : consentement, données personnelles, diversité (genre, origine, handicap, naissance) ; cases et boutons radio et listes personnalisées restent à l'utilisateur (le code ne clique pas).
- Essai réel (identité fictive, rien envoyé) : Ashby (Alan) remplit début et deux questions de motivation ; Greenhouse (Dataiku) remplit le salaire.
- **Outlook classique** (essai réel) : le script crée, enregistre et affiche un brouillon avec pièce jointe, sans l'envoyer. Un brouillon d'essai est resté dans « Brouillons » et n'a pas pu être supprimé par l'API (à retirer à la main).
- **Lettre** (essai réel avec un CV fictif) : 150 mots, objet présent, aucun crochet, uniquement des faits du CV. Commande : `node tools/e2e/real.mjs letter <cv.docx>`.

## Agent automatique (2026-12-02, décision de l'utilisateur)
L'utilisateur valide en **retenant** les offres ; l'agent remplit, répond, clique et envoie. Le mode est désactivé par défaut et s'active d'un interrupteur.
- **Garde-fous** : interrupteur et plafond quotidien (15, 40 au plus) ; jamais deux fois la même offre ; « envoyée » seulement sur une page de confirmation ; pas de renvoi si l'envoi n'est pas confirmé ; captures de la page avant l'envoi (dossier `applications` des données de l'application) ; LinkedIn, Indeed, Glassdoor toujours exclus.
- **Réponses** : modèle de l'utilisateur, à partir du CV, du profil, des réponses types et du descriptif de l'offre seulement ; JSON strict, `null` si incertain. Une question obligatoire sans réponse sûre met l'offre « à finir » et ouvre la fenêtre. Les réponses libres sont retenues pour la suite.
- **Cases** : seule la case de consentement obligatoire à cette candidature est cochée ; marketing et « opportunités futures » jamais. **Diversité** : « ne pas répondre » si l'option existe, sinon l'offre est mise de côté.
- **Captcha** : jamais contourné ; l'offre passe « à finir » et l'utilisateur le résout dans la fenêtre.
- **Essais** : bout en bout sur un faux site local (deux étapes, radios, liste personnalisée, consentement, captcha factice, envoi non confirmé, plafond). Sur de vrais sites (Lever, Greenhouse, Ashby) : remplissage et décision jusqu'au bouton d'envoi **sans cliquer dessus**. Greenhouse (Dataiku) arrive au bouton « Apply » sans rien à finir ; Lever (Malt) et Ashby (Alan) s'arrêtent sur des questions que le CV ne permet pas de trancher, comme prévu. Aucun envoi réel n'a été essayé : ce serait une candidature fictive à un vrai employeur.
- **Non vérifié** : envoi réel sur un vrai site, comportement des captchas invisibles (Lever, Greenhouse) au moment de l'envoi.

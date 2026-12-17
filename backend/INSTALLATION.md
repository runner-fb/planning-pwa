# Beauregard · Livraison de développement

La livraison correspond à l’interface du dépôt runner-fb/planning-pwa et au serveur Google Apps Script distinct. Le serveur lit les bénévoles, les affectations et les accès de l’édition existante. Les instantanés publiés, réponses par journée et journaux de relève utilisent le stockage par générations et le verrou de ce serveur.

## Raccordement hors ligne

Le correctif d’interface s’applique sur une branche de travail du dépôt avec `git am /chemin/Beauregard-parcours.patch`. Le point de départ est l’arbre GitHub `158579c341acbb2f88e2444ab3bea3563da78b3b`. Une nouvelle publication Pages requiert une décision séparée.

Le correctif serveur correspond au projet Google Apps Script Beauregard Runner 2027. Conserve une copie privée du projet complet, avec son manifeste et ses modules métier. Depuis la branche de recette, applique le correctif à cette copie avec `python3 backend/preparer_copie.py /chemin/export /chemin/nouveau-dossier`. Le programme s’arrête si les lignes à raccorder ont divergé.

Pour exécuter les tests d’accès hors ligne, pointe la variable RUNNER_APPS_SCRIPT_CODE vers le fichier Code.gs de la copie ainsi préparée.

## Configuration avant la phase de tests autorisée

Utilise un projet Apps Script et un classeur de test distincts, avec des identités fictives, une boîte de réception de test et des propriétés propres. L’interface de test doit cibler son URL Apps Script via config.js. Configure V2_SPREADSHEET_ID, V2_SALT et les paramètres historiques de l’édition dans cette copie. Renseigne l’URL de l’application de test dans la configuration de l’édition. Le mode test local dans l’interface reste en mémoire et utilise des identités fictives.

- RUNNER_SECRET contient un secret aléatoire de 32 octets minimum encodé en base64, propre au projet. Stocke-le dans les propriétés du script.
- RUNNER_ENV vaut test. RUNNER_TEST_SHEET_ID doit identifier le même classeur isolé que V2_SPREADSHEET_ID. RUNNER_TEST_ADDRESSES contient uniquement les boîtes de test autorisées, séparées par une virgule. Utilise des domaines et des boîtes de test sous ton contrôle.
- Après autorisation, installe le déclencheur avec installRunnerJobs dans la copie de test. L’expéditeur utilise le compte du déclencheur et son quota MailApp. Une transmission au statut « À vérifier » signale une remise incertaine et évite un renvoi aveugle.
- Pour une future exploitation, l’activation des e-mails nécessite RUNNER_ENV=production et RUNNER_MAIL_ENABLED=true. Ces paramètres sont réservés au projet de production après accord distinct.

## Notifications push facultatives

Le relais Node fourni dans backend/push utilise web-push. Il nécessite un hébergement HTTPS, un environnement Node 20 ou plus, une paire de clés VAPID, une adresse de contact et un secret partagé. Les paramètres du relais sont RELAY_SECRET, VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY et éventuellement PORT. Le projet Apps Script utilise RUNNER_PUSH_URL (URL HTTPS finissant par /notify), RUNNER_PUSH_SECRET et RUNNER_VAPID_PUBLIC. Utilise des secrets, un relais et des abonnements séparés en test. Sans ce raccordement, les e-mails et les demandes dans l’application gardent leur fonctionnement. Le code du relais est livré sans réservation d’hébergement.

## Retour en arrière

Conserve le commit de départ, la révision Apps Script, les propriétés et une copie du classeur avant toute installation future. Les archives de planning sont additives. En cas de retour à la version précédente, suspends les déclencheurs de la nouvelle version, replace les sources et le déploiement sur la révision enregistrée et garde une copie de l’état courant. Une restauration de classeur peut faire perdre les saisies intervenues depuis la sauvegarde et nécessite une réconciliation. Pour retirer le correctif sur la branche de travail, utilise git revert sur son commit.

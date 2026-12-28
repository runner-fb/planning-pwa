# Notifications de Runner

Les choix sont rattachés à la session Runner sur cet appareil et à l’édition du festival. Les bénévoles peuvent choisir le planning, les messages importants et les rappels de shift. Les référents ont aussi les blocages du parc. Les administrateurs reçoivent les messages qui les concernent et les blocages. La source Véhicules existante est utilisée en lecture seule.

Dans le projet Apps Script privé, ajouter RunnerPush.gs, renseigner les deux fonctions de configuration décrites en tête du fichier et déclarer l’action runnerPush après vérification de la session, sous verrou. Exécuter installerAlertesRunner une fois, puis déployer une nouvelle version sur l’URL existante. Les clés et les abonnements restent dans les propriétés du projet. Les essais ne diffusent aucune alerte à l’équipe.

Le déclencheur s’exécute toutes les cinq minutes. Pour arrêter les vérifications, supprimer le déclencheur runnerPushPulse55_ et la propriété BG55_READY. Conserver BG55_VAPID pour les abonnements existants.

## Maintenance

Pour reconstruire uniquement le module Web Push inclus à la fin de RunnerPush.gs, exécuter ces commandes depuis ce dossier dans une copie de travail.

```sh
npm install --no-save --no-package-lock @noble/curves@1.9.7 @noble/ciphers@1.3.0 @noble/hashes@1.8.0 esbuild@0.25.12
node build.cjs
node --test ../../tests/notifications.test.cjs
```

Publier le fichier .gs reconstruit dans le projet privé en conservant sa configuration. Le fichier protocol.mjs est la source du module. Les licences des dépendances sont jointes dans RunnerPush.gs.

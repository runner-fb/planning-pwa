# Relève Runner — raccordement serveur

Le fichier RunnerHandover.gs contient le même moteur métier que js/handover.js,
puis un adaptateur pour le backend existant. Le code ne remplace pas Code.gs.

Dans le projet Apps Script Beauregard Runner 2027 :

1. Ajouter RunnerHandover.gs et RunnerDuties.gs au même projet. Dans la remise à zéro de l’édition, réinitialiser aussi les propriétés runnerDuties, runnerDutyDays et runnerBrunches de la configuration à des tableaux vides.
2. Au début de `function mutate_(s, u, action, d, op) {` dans Code.gs, ajouter :

```js
  if (action === "runnerBrunch") return runnerBrunch69_(s, u, d, op);
  if (action === "runnerDuty") return runnerDuty58_(s, u, d);
  if (action === "runnerRelief") return runnerRelief_(s, u, d, op);
```

3. Enregistrer puis mettre à jour le déploiement existant, en conservant son URL
   et ses droits. Le frontend ne doit être fusionné dans main qu'après cette étape.

L'action utilise le verrou, la déduplication par opId et la sauvegarde déjà
présents dans l'API. Les deux états d'une relève sont préparés/validés avant
insertion. Ils restent dans la collection terrain et portent l'auteur, l'heure,
le dernier rôle, la personne relevée ou remplaçante et le véhicule.

Un conflit détecté bloque l'action locale. Le référent compare l'état synchronisé,
puis peut annuler cette action rejetée et saisir sa décision. Aucune action ne
remplace automatiquement un état concurrent.

Les permanences sont enregistrées par l’administration dans le brouillon. Lors
de la publication, leurs identifiants réservés commencent par ref58-. Elles
sont exclues des relèves, des simulations et du formulaire de disponibilités.
Les rappels et validations consultent la version publiée, y compris les horaires
commençant avant 06 h qui appartiennent à la nuit du jour choisi.

## Formulaires et notifications de la version 68

Dans Code.gs, utiliser RunnerForms.gs (ou sa fonction intégrée) à la place du délai de grâce. À la construction de la réponse, passer les choix à `runnerChoices68_(s,p,d.choices,action==="adminFormSubmit")` puis conserver le contrôle `BG.formIssues`. Dans `runnerQuestionLabels59_`, ajouter `brunch` aux libellés facultatifs pour les anciens clients. La propriété `brunchAvailable` appartient à la réponse du jour. Elle ne modifie ni les deux choix, ni les affectations.

Déployer aussi RunnerPush.gs en conservant les deux fonctions privées du projet, le déclencheur et les clés déjà en service. Les appareils mis à jour envoient `deviceAlerts:true`. En dehors d’une session, seuls les messages importants et urgents adressés à toute l’équipe sont admis. Le jeton de session ne figure jamais dans une notification.

## Brunchs supplémentaires

Dans Code.gs, la fonction `view_` doit exécuter `delete out.config.runnerBrunches;` après le retour de la vue admin et avant les autres vues, y compris Véhicules.

Le modèle partagé RunnerBrunch se trouve dans RunnerDuties.gs et js/runner-planning.js.
Les brouillons restent réservés aux administrateurs et ne sont jamais intégrés aux
simulations ni à une publication ordinaire. Chaque brunch se publie séparément
depuis Organiser → Brunchs après la première publication du planning. Le serveur
reprend le dernier planning communiqué et conserve son stade de publication.
Les identifiants br69- distinguent ces créneaux des relèves des véhicules.

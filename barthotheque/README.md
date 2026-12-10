# Barthothèque — étude autonome V1.1

Contenu : `index.html`, `style.css`, `app.js`, `films.json`. **Aucune modification de Heurist**.

## Essai sur Mac

Pour consulter le mur et les notices, **ouvrir directement `index.html` par double-clic** : les dix films sont désormais également intégrés à la page, sans `fetch()` local. Pour tester les vidéos dans de meilleures conditions, utiliser `OUVRIR-BARTHOTHEQUE.command` afin de lancer `http://localhost:8765/`.

## État

- **Opérationnel (d'après export)** : 10 films réels, images originales `?file=...`, repli miniature `?thumb=...`, titres/réalisateurs/dates, recherche, mur libre, notices, boutons YouTube intégrés (selon règles du lecteur et de l'hébergement).
- **À valider sur l'hébergement HTTPS** : lecture des extraits (l'ouverture localhost ne garantit pas la lecture), accès aux images et CORS côté Heurist.
- **Non encore connecté** : actualisation en direct depuis l'API, fiches liées. Les films viennent de l'export du 10 décembre 2026 ; ils ne se mettent pas à jour automatiquement.

## Fiches liées

Le Smarty existant utilise `getLinkedRecords($r).linkedfrom`. La documentation Heurist indique `{"linkedto":"ID"}` pour récupérer les enregistrements qui pointent vers un ID. **L'URL exacte du service de recherche et ses droits d'accès doivent être vérifiés avant intégration**. Aucun résultat n'est simulé.

En attendant, on peut fournir un fichier `fiches-liees.json` de la forme :

```json
{
  "3367": [ {"title": "Titre d'une fiche réellement liée", "summary":"Son résumé"} ]
}
```

Ou un export JSON des fiches où les pointeurs vers les films figurent dans `details`; le code tentera de les retrouver. Ce mode reste à valider sur un véritable export des fiches.

## Suite

1. Publier ces quatre fichiers dans un dossier GitHub `barthotheque/` sur une branche de test.
2. Tester les iframes YouTube sur HTTPS avec un `Referer` ; ne pas chercher à contourner les restrictions par proxy.
3. Vérifier l'API publique Heurist et implémenter `linkedto:ID` dans un module de données dédié ; ne pas modifier le mur.
4. Ajouter les enregistrements types 70 et 107 après réception des exports et identification des champs.

Ne pas utiliser les titres « Livres » et « Musiques » pour présenter des collections fictives : leurs boutons restent désactivés tant que les données ne sont pas branchées.

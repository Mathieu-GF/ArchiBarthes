# ArchiBarthes — Atlas des lieux V1 TEST

Créer un dossier `atlas/` dans le dépôt GitHub Pages et y placer index.html, style.css, app.js, lieux.json. Le script build.py est facultatif (conversion locale des exports). L'interface ne nécessite pas de serveur applicatif ni de clé API. Leaflet, MarkerCluster et les tuiles CARTO sont chargés en ligne ; leur disponibilité et conditions d'utilisation doivent être vérifiées avant publication définitive.

Données : XML lieux du 17/12/2026, relations explicites du corpus public des fiches du 14/12/2026 (champ 9-78). Seules les notices publiques sont incluses. Les lieux sans pays ne sont pas attribués arbitrairement à un territoire : Tous les lieux permet de les consulter et de voir les trajets. Les notices sans géométrie restent dans l'index. Les descriptions sont affichées en texte simple pour cette V1 ; les images sont servies par Heurist ou par leurs URL originales. Vérifier les droits de réutilisation des illustrations avant ouverture publique. Les liens fiches utilisent ../fiches/#fiche=ID (format de V1.4.8). Synchronisation automatique et lecteur central des fiches à intégrer ultérieurement.

Régénération locale : `python build.py export_lieux.xml export_fiches.xml` (accepte aussi la copie XML du navigateur utilisée précédemment). Ne pas publier les exports bruts contenant des notices non publiques. version 17 décembre 2026.

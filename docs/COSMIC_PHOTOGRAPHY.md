# Hollved — Cosmic Photography

Projet initialisé le 18 décembre 2026 pour obtenir des fonds d’écran et préparer de futurs tirages à partir des compositions de Hollved.

## Dépôts et base

- Fork de travail : https://github.com/Ordajeannin/hollved_photo
- Référence de lecture : https://github.com/hsimonfroy/hollved
- Base analysée : `4dfdfa6221dc3ffd96aff2f35a292a7cf8905bae` (identique dans le fork à l’initialisation).
- Branche locale : `cosmic-photography`.
- L’URL d’envoi du remote `upstream` est désactivée localement. `origin` pointe vers le fork.

## Utiliser cette première version

1. Dans le dossier du projet : `npm ci`, puis `npm start`.
2. Ouvrir http://127.0.0.1:8082 et sélectionner un catalogue.
3. Attendre la fin du chargement des éléments souhaités et composer la vue.
4. Ouvrir **Cosmic Photography** en bas à droite.
5. Exporter le PNG : 3456 × 2234 par défaut, ou dimensions personnalisées.
6. **Sauvegarder la composition** télécharge un JSON. Pour le restaurer, ouvrir le même catalogue et sélectionner ce fichier.

L’interface n’apparaît jamais dans le PNG. Les éléments astronomiques activés, dont le radar et les noms, font partie de la scène et sont conservés. Désactiver Radar pour une photographie sans repères.

Le format d’origine est conservé intégralement. Un format de sortie différent ajoute des marges noires centrées. Une composition restaurée garde aussi son cadrage lorsque la fenêtre change de dimensions. **Adapter au format de la fenêtre** permet de composer de nouveau dans le format courant.

## Ce qui est implémenté

- Export direct du rendu Three.js, avec les passes HDR, conversion de luminance et superpositions existantes.
- Préréglage Retina et tailles entières personnalisables, sans agrandissement d’une capture déjà calculée.
- Taille des sprites multipliée par l’échelle de sortie ; flux sous-pixel et seuils de visibilité évalués dans le cadre logique d’origine.
- Contrôle des limites GPU et d’un budget de 32 × 1024² pixels avant allocation ; vérification du framebuffer et de la perte de contexte.
- Remise en place de la surface de rendu dans un bloc `finally`, y compris en cas d’échec.
- Sauvegarde JSON versionnée de la caméra, focale, cadre, mode de navigation, pivot/rayon/axe, vitesse, catalogues visibles et époque solaire. Les coordonnées gardent leur précision numérique, sans passer par l’URL arrondie.
- Enregistrement et vérification de la palette, des comptages et des constantes de conversion lumineuse lors de la restauration.
- Échantillonnage des galaxies locales déterministe par identifiant, pour éviter un nouveau grain aléatoire à chaque chargement.
- Résolutions des dépendances verrouillées et licences de la police existante jointes.

## Vérifications

Voir [les résultats et le périmètre des tests](VALIDATION.md). Les mêmes scénarios sont exercés sur le serveur de développement et sur le build statique.

## Suite progressive

1. Valider visuellement DESI, CMB, galaxies locales, étoiles, planètes et repères dans Safari sur le Mac de l’utilisateur. Les contrôles automatisés actuels portent d’abord sur les relevés de galaxies.
2. Ajouter un suivi explicite du chargement et des erreurs de toutes les ressources auxiliaires. Le chargement du catalogue principal ne garantit pas que toutes les textures sont arrivées.
3. Archiver les données ou leurs empreintes avec les compositions pour assurer leur reproductibilité à long terme. Le JSON ne contient pas les données astronomiques.
4. Prototype de rendu par tuiles avec recouvrement, tests des points aux bords, projection et effets d’écran. Ne pas annoncer 16K avant ces vérifications.
5. Contrôle colorimétrique pour le tirage (écran, épreuve, profil et chaîne de l’imprimeur). Pas de TIFF, HDR ou CMJN à ce stade.
6. Traiter les alertes de dépendances héritées dans une évolution dédiée, puis envisager un déploiement uniquement sur le fork.

Aucune composition de l’ancien onglet Safari n’a été récupérée : cette version permet d’en créer et d’en conserver de nouvelles.

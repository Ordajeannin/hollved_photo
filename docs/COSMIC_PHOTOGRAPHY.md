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
5. Choisir Retina (3456 × 2234), le tirage 90 × 60 cm à 300 ppp (10630 × 7087) ou des dimensions personnalisées, puis exporter le PNG. Les grands formats utilisent automatiquement les tuiles.
6. **Sauvegarder la composition** télécharge un JSON. Pour le restaurer, ouvrir le même catalogue et sélectionner ce fichier.

Dans **Rendu**, les curseurs changent l’aperçu en direct. **Luminosité des filaments** agit sur les tons faibles et moyens de la scène HDR. **Taille des points** agit sur les catalogues, les étoiles et les galaxies représentées par des points. La taille descend à 10 %. Si le point devient plus petit que le minimum du GPU, sa lumière est atténuée dans le pixel restant. **Luminosité par catalogue** permet d’ajuster de 0 à 200 % chaque relevé et son nuancier identifie sa couleur. **Avant** et **Après** comparent le rendu d’origine et celui avec les réglages, sur la même vue. Le PNG reprend la version affichée. La sauvegarde conserve les réglages et la restauration affiche **Après**. Dans les compositions plus anciennes, les nouveaux curseurs commencent à 100 %.

L’interface n’apparaît jamais dans le PNG. Les éléments astronomiques activés, dont le radar et les noms, font partie de la scène et sont conservés. Désactiver Radar pour une photographie sans repères.

Par défaut, le format d’origine est conservé intégralement. **Cadrer pour le tirage 90 × 60 cm** sélectionne le préréglage et assombrit la zone hors cadre dans la vue. La navigation reste disponible et le PNG est recadré à l’intérieur du cadre. Ce choix est enregistré dans les compositions. Un format de sortie différent ajoute des marges noires centrées. Une composition restaurée garde aussi son cadrage lorsque la fenêtre change de dimensions. **Adapter au format de la fenêtre** permet de composer de nouveau dans le format courant.

## Ce qui est implémenté

- Export direct du rendu Three.js, avec les passes HDR, conversion de luminance et superpositions existantes.
- Préréglage Retina et tailles entières personnalisables, sans agrandissement d’une capture déjà calculée.
- Taille des sprites multipliée par l’échelle de sortie ; flux sous-pixel et seuils de visibilité évalués dans le cadre logique d’origine.
- Contrôle des limites GPU, du framebuffer et de la perte de contexte. Les formats au-delà du budget direct utilisent des tuiles avec recouvrement, jusqu’à 160 millions de pixels et 20 000 pixels par côté. Le PNG de tirage est encodé par bandes avec une indication de densité de 300 ppp pour le préréglage.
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
4. Vérifier les temps d’export, la mémoire et les raccords sur les scènes les plus lourdes dans Safari.
5. Contrôle colorimétrique pour le tirage (écran, épreuve, profil et chaîne de l’imprimeur). Pas de TIFF, HDR ou CMJN à ce stade.
6. Envisager un déploiement sur le fork une fois les vérifications terminées.

Aucune composition de l’ancien onglet Safari n’a été récupérée : cette version permet d’en créer et d’en conserver de nouvelles.

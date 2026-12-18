# Vérification des limites techniques — 18 décembre 2026

## Architecture observée

`src/galaxy/render/engine.js` gère Three.js/WebGL, la caméra perspective (champ vertical 70°), une scène HDR, une conversion de luminance de type Reinhard généralisé, puis une scène de labels. Les planètes ont une passe séparée après la conversion. Il n’y a pas de bloom multi-passe observé dans ce moteur.

Les catalogues sont des nuages de points Float16 à mélange additif. Leurs couleurs viennent des métadonnées des traceurs. Le calcul de taille comporte des seuils sous-pixel : modifier seulement la taille du canvas altérerait la photographie. La version photographique conserve les seuils dans le cadre logique puis augmente la taille raster des points.

Le PNG est copié immédiatement après un rendu complet, avant que WebGL puisse abandonner le buffer. Aucun besoin d’activer en permanence `preserveDrawingBuffer`. Le rendu et la copie se font sans étape asynchrone intermédiaire ; l’encodage intervient après restauration de la surface interactive.

## Résolution et mémoire

- Retina : 3456 × 2234, soit 7 720 704 pixels. Ordre de grandeur supplémentaire d’environ 147 Mio pour les surfaces de travail, hors scène et surcoûts du navigateur.
- Budget du rendu direct : 33 554 432 pixels. 7680 × 4320 est dans ce budget si le GPU accepte ces dimensions ; cela ne constitue pas une garantie de mémoire disponible.
- Les dimensions sont aussi plafonnées par `MAX_TEXTURE_SIZE`, `MAX_RENDERBUFFER_SIZE` et `MAX_VIEWPORT_DIMS` relevés sur le contexte actif.
- La plage `ALIASED_POINT_SIZE_RANGE` est consultable via `exportLimits()`. Les très gros sprites peuvent atteindre cette limite matérielle. Ce premier export ne remplace pas ces points par des quads.
- Le rendu HDR est en demi-flottants lorsque les extensions nécessaires sont disponibles ; sinon l’upstream utilise un buffer 8 bits, avec une fidélité moindre.
- La limite de pixels est préventive. La mémoire réellement disponible, le navigateur, les textures et les catalogues peuvent imposer une limite plus basse. Une perte de contexte peut nécessiter un rechargement.

## Très haute définition

Les exports qui dépassent le budget direct ou les dimensions d’une seule surface passent automatiquement en rendu par tuiles. La taille totale est plafonnée à 20 000 pixels par côté et 160 millions de pixels. Cela couvre le préréglage 90 × 60 cm à 300 ppp et les dimensions 16K UHD (15 360 × 8 640), sous réserve du navigateur et des ressources disponibles.

La projection de chaque tuile découpe le cadre complet. Les points gardent la taille qu’ils auraient sur le cadre entier. Le recouvrement est calculé d’après la taille maximale des points sur le GPU et supprimé à l’assemblage. Les labels sont disposés dans le cadre complet. La passe du système solaire utilise le même découpage.

Les bandes RGB sont envoyées à `CompressionStream` au fur et à mesure. Un fichier de tirage de 10630 × 7087 représenterait environ 216 Mio de pixels RGB bruts. Une seule bande de lecture est nécessaire à la fois, soit au plus 32 Mio de données RGB à cette largeur pour 1024 lignes, avec en plus les surfaces WebGL, le tampon de lecture d’une tuile et le PNG compressé conservé jusqu’au téléchargement. Le rendu peut être plus lent avec plusieurs millions de galaxies, car chaque tuile dessine de nouveau les catalogues visibles.

La navigation ou l’arrivée de ressources en cours de calcul entraîne un arrêt si la scène change entre deux bandes. L’export peut aussi être annulé depuis le panneau. Le PNG de tirage utilise le profil standard sRGB et écrit une densité de 300 ppp pour le préréglage 90 × 60 cm.

## Fidélité et reproductibilité

Le fichier reste un PNG 8 bits par canal après conversion lumineuse, adapté au fond d’écran. Aucun export HDR linéaire, TIFF 16 bits, profil d’impression ou conversion CMJN n’est annoncé. Les couleurs doivent être vérifiées dans la chaîne d’impression. Le grain et le raster peuvent varier légèrement selon le GPU et le navigateur.

Le JSON conserve les paramètres, la palette et les comptages, pas les binaires ni leurs empreintes. La source distante peut évoluer sans changer ces métadonnées. Les ressources auxiliaires arrivent de façon asynchrone ; attendre leur affichage avant d’exporter. La restauration refuse un autre catalogue, une source différente, une palette différente ou des constantes lumineuses différentes.

## Dépendances héritées

Les six alertes héritées ont été corrigées par les mises à jour de React Router DOM (7.18.8) et Webpack Dev Server (6.4.1). `npm audit` ne signale plus d’alerte sur les dépendances verrouillées. Le nouveau serveur de développement demande Node.js 22.15 ou plus récent et écoute uniquement sur 127.0.0.1.

# Vérification des limites techniques — 18 décembre 2026

## Architecture observée

`src/galaxy/render/engine.js` gère Three.js/WebGL, la caméra perspective (champ vertical 70°), une scène HDR, une conversion de luminance de type Reinhard généralisé, puis une scène de labels. Les planètes ont une passe séparée après la conversion. Il n’y a pas de bloom multi-passe observé dans ce moteur.

Les catalogues sont des nuages de points Float16 à mélange additif. Leurs couleurs viennent des métadonnées des traceurs. Le calcul de taille comporte des seuils sous-pixel : modifier seulement la taille du canvas altérerait la photographie. La version photographique conserve les seuils dans le cadre logique puis augmente la taille raster des points.

Le PNG est copié immédiatement après un rendu complet, avant que WebGL puisse abandonner le buffer. Aucun besoin d’activer en permanence `preserveDrawingBuffer`. Le rendu et la copie se font sans étape asynchrone intermédiaire ; l’encodage intervient après restauration de la surface interactive.

## Résolution et mémoire

- Retina : 3456 × 2234, soit 7 720 704 pixels. Ordre de grandeur supplémentaire d’environ 147 Mio pour les surfaces de travail, hors scène et surcoûts du navigateur.
- Limite de cette version : 33 554 432 pixels, soit environ 32 mégapixels. 7680 × 4320 est dans ce budget si le GPU accepte ces dimensions ; cela ne constitue pas une garantie de mémoire disponible.
- Les dimensions sont aussi plafonnées par `MAX_TEXTURE_SIZE`, `MAX_RENDERBUFFER_SIZE` et `MAX_VIEWPORT_DIMS` relevés sur le contexte actif.
- La plage `ALIASED_POINT_SIZE_RANGE` est consultable via `exportLimits()`. Les très gros sprites peuvent atteindre cette limite matérielle. Ce premier export ne remplace pas ces points par des quads.
- Le rendu HDR est en demi-flottants lorsque les extensions nécessaires sont disponibles ; sinon l’upstream utilise un buffer 8 bits, avec une fidélité moindre.
- La limite de pixels est préventive. La mémoire réellement disponible, le navigateur, les textures et les catalogues peuvent imposer une limite plus basse. Une perte de contexte peut nécessiter un rechargement.

## Très haute définition

Le rendu par tuiles est différé. Une simple utilisation de `setViewOffset` ne suffit pas : la projection influe sur la taille des points, les points dont le centre tombe hors d’une tuile peuvent disparaître même si leur sprite la recouvre, et les labels/passes solaires doivent utiliser un cadre commun. Il faudra du recouvrement, un recadrage des bordures, un calcul de taille indépendant de la projection de tuile et une comparaison avec l’export direct.

Les tuiles peuvent réduire la mémoire du framebuffer, mais pas la mémoire des catalogues, des textures, de l’image assemblée et de l’encodage. Pour dépasser les limites du canvas, envisager aussi un encodage PNG progressif hors canvas.

## Fidélité et reproductibilité

Le fichier reste un PNG RGBA 8 bits après conversion lumineuse, adapté au fond d’écran. Aucun export HDR linéaire, TIFF 16 bits, profil d’impression ou conversion CMJN n’est annoncé. Les couleurs doivent être vérifiées dans la chaîne d’impression. Le grain et le raster peuvent varier légèrement selon le GPU et le navigateur.

Le JSON conserve les paramètres, la palette et les comptages, pas les binaires ni leurs empreintes. La source distante peut évoluer sans changer ces métadonnées. Les ressources auxiliaires arrivent de façon asynchrone ; attendre leur affichage avant d’exporter. La restauration refuse un autre catalogue, une source différente, une palette différente ou des constantes lumineuses différentes.

## Dépendances héritées

Le contrôle `npm audit` sur l’installation verrouillée a signalé 6 dépendances concernées : 3 modérées, 2 élevées et 1 critique. Les chaînes concernent `react-router`/`react-router-dom` et `webpack-dev-server`/`sockjs`/`uuid`/`websocket-driver`. Les correctifs proposés automatiquement impliquent des changements de version majeure. Aucune mise à jour forcée n’a été appliquée dans cette première étape.

Le serveur de développement écoute désormais uniquement sur 127.0.0.1, avec contrôle du nom d’hôte. Cela réduit son exposition sans constituer une correction des dépendances. Les mises à niveau et leurs tests restent à faire avant un déploiement public de développement. Le build statique n’embarque pas le serveur de développement, mais garde ses propres dépendances d’exécution.

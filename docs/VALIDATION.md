# Validation du premier incrément — 18 décembre 2026

- `npm test` : 6 contrôles de dimensions, budget mémoire, échantillonnage et validation des sauvegardes.
- `npm run test:browser` : 2 scénarios Chromium réussis, avec des catalogues synthétiques reproductibles utilisant le vrai moteur HDR et ses shaders.
- `npm run test:production` : les mêmes 2 scénarios réussissent sur le build statique compilé.
- Scénarios : export 3456 × 2234 non noir, deuxième PNG identique, export personnalisé, restauration du canvas interactif, sauvegarde puis déplacement puis restauration donnant le même PNG, restauration après changement du format de fenêtre, rejet d’un JSON incorrect ou d’une résolution excessive, récupération après un framebuffer incomplet simulé.
- Essai réseau supplémentaire : vrais catalogues CfA1 + CfA2, 19 255 galaxies, PNG 3456 × 2234, 12 808 pixels non noirs, aucune erreur JavaScript. Les ressources auxiliaires ont été volontairement désactivées pour limiter ce contrôle aux relevés et leurs couleurs.
- Le build produit des avertissements de taille de bundle (environ 1,3 Mio), sans erreur de compilation.

## Correction du build

Avec les dépendances résolues ici, le minificateur JavaScript par défaut de Webpack 5.114.0 produisait une racine React vide sur le serveur statique, alors que le mode développement fonctionnait. Le défaut disparaissait sans minification. La configuration de production utilise maintenant explicitement l’implémentation Terser de `minimizer-webpack-plugin`, avec compression désactivée et réduction des noms/espaces conservée. Le contrôle statique automatise désormais ce cas.

## Vérifications encore nécessaires

Safari et les limites matérielles réelles du Mac n’ont pas été testés. Les vues rapprochées des galaxies locales, étoiles, CMB, planètes et repères ne sont pas couvertes par les essais de rendu de ce premier incrément. La fidélité absolue entre GPU et la chaîne colorimétrique de tirage restent à vérifier. À ce stade, le rendu par tuiles n’était pas encore couvert.

## Export pour les tirages

`npm audit` est passé de six alertes à zéro après la mise à jour des deux dépendances concernées. Les six tests unitaires et les cinq scénarios Chromium passent. Les scénarios Chromium ont été exécutés sur le serveur de développement et sur la version statique compilée.

Sur le catalogue synthétique, les PNG direct et par tuiles en 3456 × 2234 ont donné les mêmes pixels après décodage, marges comprises. Les PNG 10630 × 7087 et 15360 × 8640 ont été vérifiés en décompressant toutes leurs lignes. Le premier contient la densité de 300 ppp.

Sur la version compilée avec 19 255 galaxies des catalogues CfA1 et CfA2, le fichier 10630 × 7087 a été produit et décompressé intégralement. Cet essai a utilisé Chromium et les seuls relevés de galaxies. Safari et les couches auxiliaires ne sont pas couverts par cette validation.

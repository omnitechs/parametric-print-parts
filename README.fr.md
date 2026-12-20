# Concevoir des pièces paramétriques

[English](README.md) · [Nederlands](README.nl.md) · [Deutsch](README.de.md) · [Français](README.fr.md)

Générez du code OpenSCAD et des recettes JSON à partir de douze modèles configurables.

## Créer une boîte

Installez Node.js 24 et OpenSCAD. Affichez les modèles et les valeurs par défaut, puis créez une boîte.

```sh
npm ci
npm start
npm start -- storage-box --defaults
npm start -- storage-box
```

Ouvrez `out/storage-box.scad` dans OpenSCAD, appuyez sur F6, vérifiez les dimensions et exportez en STL. Le JSON voisin contient la recette.

Enregistrez les valeurs par défaut dans un objet JSON en UTF-8. Modifiez une cote en millimètres et lancez `npm start -- storage-box my-box.json`. Seules les valeurs fournies changent. Gardez l’entrée séparée, car chaque exécution remplace les deux sorties.

## Douze modèles

Boîte, organiseur de tiroir, porte-outil, guide-câble, bouton, adaptateur, boîtier électronique, gabarit, plaque nominative, vase, forme libre et lithophanie.

Consultez les [modèles](templates/) pour les valeurs, limites et géométries. Une carte de hauteur est parfois nécessaire. Vérifiez le jeu, les parois et l’orientation sur votre imprimante. La résistance mécanique n’est pas garantie.

## Tests en local

Après installation, lancez les tests à la racine du projet.

```sh
npm test
npm start -- storage-box
```

## Origine et documentation

Développé par [OmniTechs](https://omnitechs.nl/fr) aux Pays-Bas. [Consulter le guide](https://omnitechs.nl/fr/conception-pour-impression-3d-logiciel-regles-de-conception)

[Versions](https://github.com/omnitechs/parametric-print-parts/releases) · [Contribuer](CONTRIBUTING.md) · [Citer ce logiciel](CITATION.cff) · [Licence MIT](LICENSE)

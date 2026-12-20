# Parametrische onderdelen ontwerpen

[English](README.md) · [Nederlands](README.nl.md) · [Deutsch](README.de.md) · [Français](README.fr.md)

Genereer OpenSCAD-code en JSON-recepten uit twaalf instelbare sjablonen.

## Een doos maken

Installeer Node.js 24 en OpenSCAD. Bekijk de sjablonen en standaardwaarden en maak een doos.

```sh
npm ci
npm start
npm start -- storage-box --defaults
npm start -- storage-box
```

Open `out/storage-box.scad` in OpenSCAD, druk op F6, controleer de maten en exporteer als STL. De JSON ernaast bevat het recept.

Bewaar de standaardwaarden als JSON-object in UTF-8. Wijzig een maat in millimeters en voer `npm start -- storage-box my-box.json` uit. Alleen opgegeven waarden wijzigen. Bewaar de invoer apart, want opnieuw uitvoeren vervangt beide uitvoerbestanden.

## Twaalf sjablonen

Opbergdoos, ladeverdeler, gereedschapshouder, kabelgeleider, knop, adapter, elektronicabehuizing, mal, naamplaat, vaas, vrije vorm en lithofaan.

Bekijk de [sjablonen](templates/) voor invoer, grenzen en geometrie. Soms is een hoogtekaart nodig. Controleer speling, wanddikte en oriëntatie op je printer. De belastbaarheid is niet vastgesteld.

## Lokaal testen

Voer na de installatie deze opdrachten uit in de hoofdmap van het project.

```sh
npm test
npm start -- storage-box
```

## Herkomst en documentatie

Ontwikkeld door [OmniTechs](https://omnitechs.nl/) in Nederland. [Lees de handleiding](https://omnitechs.nl/kennisbank/ontwerpen-voor-3d-printen)

[Versies](https://github.com/omnitechs/parametric-print-parts/releases) · [Bijdragen](CONTRIBUTING.md) · [Citeren](CITATION.cff) · [MIT-licentie](LICENSE)

# Parametrische Bauteile entwerfen

[English](README.md) · [Nederlands](README.nl.md) · [Deutsch](README.de.md) · [Français](README.fr.md)

Erzeuge OpenSCAD-Code und JSON-Baupläne aus zwölf anpassbaren Vorlagen.

## Eine Box erstellen

Installiere Node.js 24 und OpenSCAD. Liste Vorlagen und Standardwerte auf und erzeuge eine Box.

```sh
npm ci
npm start
npm start -- storage-box --defaults
npm start -- storage-box
```

Öffne `out/storage-box.scad` in OpenSCAD, drücke F6, prüfe die Maße und exportiere als STL. Die JSON-Datei daneben enthält den Bauplan.

Speichere die Standardwerte als JSON-Objekt in UTF-8. Ändere ein Maß in Millimetern und starte `npm start -- storage-box my-box.json`. Nur angegebene Werte werden ersetzt. Sichere die Eingabe separat, da jeder Lauf beide Ausgabedateien ersetzt.

## Zwölf Vorlagen

Box, Schubladeneinsatz, Werkzeughalter, Kabelführung, Knopf, Adapter, Elektronikgehäuse, Vorrichtung, Namensschild, Vase, freie Form und Lithophanie.

Die [Vorlagen](templates/) zeigen Eingaben, Grenzen und Geometrie. Manchmal ist eine Höhenkarte nötig. Prüfe Spiel, Wandstärke und Ausrichtung am Zieldrucker. Es gibt keinen Tragfähigkeitsnachweis.

## Lokal testen

Führe die Tests nach der Installation im Projektverzeichnis aus.

```sh
npm test
npm start -- storage-box
```

## Herkunft und Dokumentation

Entwickelt von [OmniTechs](https://omnitechs.nl/de) in den Niederlanden. [Zum Leitfaden](https://omnitechs.nl/de/konstruieren-fuer-den-3d-druck-software-konstruktionsregeln)

[Versionen](https://github.com/omnitechs/parametric-print-parts/releases) · [Mitmachen](CONTRIBUTING.md) · [Zitieren](CITATION.cff) · [MIT-Lizenz](LICENSE)

# Parametric print parts

[English](README.md) · [Nederlands](README.nl.md) · [Deutsch](README.de.md) · [Français](README.fr.md)

Generate OpenSCAD source and JSON design recipes from twelve configurable part families.



## Design a part locally

Install Node.js 24 and OpenSCAD. List the template IDs, inspect the defaults and create a box:

```sh
npm ci
npm start
npm start -- storage-box --defaults
npm start -- storage-box
```

Open `out/storage-box.scad` in OpenSCAD. Press F6 and export STL after reviewing the dimensions. The adjacent JSON contains the construction recipe.

## Change a dimension

Save the defaults as a UTF-8 JSON object, edit a numeric parameter in millimetres and run `npm start -- storage-box my-box.json`. Partial objects override defaults. Re-running a template replaces its two generated files. Keep the input separately.

| Family | Available templates |
|---|---|
| Organisation | Storage box, drawer organiser, tool holder, cable management |
| Replacement and assembly | Knob, adapter, electronics enclosure, jig |
| Personalisation | Nameplate, vase, custom shape, lithophane |

See [template definitions](templates/) for required values, validation ranges and geometry. Some designs need additional inputs such as a height map. Check clearance, wall thickness and orientation on the target printer. Generated geometry has no mechanical rating.

## Test locally

Run from the repository root after installing the dependencies above.

```sh
npm test
npm start -- storage-box
```

## Source and further reading

Built by [OmniTechs](https://omnitechs.nl/) in the Netherlands. [Read the workshop guide on designing printable parts](https://omnitechs.nl/en/knowledge-base/design-for-3d-printing).

[Download a release](https://github.com/omnitechs/parametric-print-parts/releases) · [Contribute](CONTRIBUTING.md) · [Cite this software](CITATION.cff) · [MIT license](LICENSE)

import type { CadNode } from "../cad";

import type {
  PartBuilderTemplate,
  PartBuilderValidationIssue,
  PartBuilderConfiguration,
  PartBuilderGeometryContext,
} from "../contracts";
import {
  booleanParameter,
  booleanValue,
  box,
  dimensionParameter,
  issue,
  makeRecipe,
  numberListValue,
  numberParameter,
  numberValue,
  preset,
  rotate,
  selectParameter,
  stringValue,
  translate,
  union,
} from "../template-helpers";

const MAXIMUM_RECIPE_NODES = 340;
const DEFAULT_COLUMNS = 8;
const DEFAULT_ROWS = 8;
const DEFAULT_HEIGHTMAP = Array.from({ length: DEFAULT_COLUMNS * DEFAULT_ROWS }, (_, index) => {
  const column = index % DEFAULT_COLUMNS;
  const row = Math.floor(index / DEFAULT_COLUMNS);
  const dx = (column - (DEFAULT_COLUMNS - 1) / 2) / DEFAULT_COLUMNS;
  const dy = (row - (DEFAULT_ROWS - 1) / 2) / DEFAULT_ROWS;
  return Number(Math.max(0.08, 1 - Math.hypot(dx, dy) * 1.65).toFixed(4));
});

export const lithophaneTemplateV1: PartBuilderTemplate = {
  id: "lithophane",
  version: 1,
  category: "photo-products",
  nameKey: "part_builder.generator.lithophane.name",
  descriptionKey: "part_builder.generator.lithophane.description",
  seoTitleKey: "part_builder.generator.lithophane.seo_title",
  seoDescriptionKey: "part_builder.generator.lithophane.seo_description",
  geometryStrategy: "private-heightmap",
  parameters: [
    {
      key: "privateImageReference",
      kind: "image",
      labelKey: "part_builder.parameter.private_image_reference.label",
      helpKey: "part_builder.parameter.private_image_reference.help",
      defaultValue: "",
      acceptedMediaTypes: ["image/png", "image/jpeg", "image/webp"],
      maxBytes: 8 * 1024 * 1024,
    },
    selectParameter("cropMode", "cover", ["cover", "contain"]),
    selectParameter("orientation", "landscape", ["landscape", "portrait"]),
    booleanParameter("invertImage", false),
    numberParameter("brightness", 0, -100, 100, 1, "percent", true),
    numberParameter("contrast", 0, -100, 100, 1, "percent", true),
    dimensionParameter("minimumThickness", 0.8, 0.6, 2, 0.1),
    dimensionParameter("maximumThickness", 3, 1.4, 5, 0.1),
    dimensionParameter("width", 120, 45, 240, 1),
    dimensionParameter("height", 90, 45, 240, 1),
    selectParameter("surface", "flat", ["flat", "curved"]),
    numberParameter("curveAngle", 60, 25, 120, 1, "degrees", true),
    booleanParameter("frame", true),
    booleanParameter("stand", false),
    numberParameter("sampleColumns", DEFAULT_COLUMNS, 4, 10, 1, "count", true),
    numberParameter("sampleRows", DEFAULT_ROWS, 4, 10, 1, "count", true),
    {
      key: "heightmapSamples",
      kind: "number-list",
      labelKey: "part_builder.parameter.heightmap_samples.label",
      helpKey: "part_builder.parameter.heightmap_samples.help",
      defaultValue: DEFAULT_HEIGHTMAP,
      minItems: 16,
      maxItems: 100,
      itemMin: 0,
      itemMax: 1,
      advanced: true,
    },
  ],
  presets: [
    preset("lithophane", "flat-panel", {
      width: 120,
      height: 90,
      surface: "flat",
      frame: true,
      stand: false,
      minimumThickness: 0.8,
      maximumThickness: 3,
    }),
    preset("lithophane", "curved-panel", {
      width: 150,
      height: 100,
      surface: "curved",
      curveAngle: 60,
      frame: true,
      stand: true,
      minimumThickness: 0.8,
      maximumThickness: 3,
    }),
  ],
  manufacturing: {
    minimumWallMm: 0.6,
    minimumFeatureMm: 0.6,
    maximumDimensionsMm: [240, 240, 240],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["pla", "petg"],
    requiresPhysicalValidation: ["illuminated-appearance", "lighting-assembly"],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const columns = numberValue(configuration, "sampleColumns");
    const rows = numberValue(configuration, "sampleRows");
    const samples = numberListValue(configuration, "heightmapSamples");
    const minimum = numberValue(configuration, "minimumThickness");
    const maximum = numberValue(configuration, "maximumThickness");
    const width = orientedWidth(configuration);
    const height = orientedHeight(configuration);
    if (!Number.isInteger(columns))
      issues.push(issue("count_not_integer", "error", "sampleColumns"));
    if (!Number.isInteger(rows)) issues.push(issue("count_not_integer", "error", "sampleRows"));
    if (samples.length !== columns * rows)
      issues.push(issue("heightmap_sample_count_mismatch", "error", "heightmapSamples"));
    if (minimum >= maximum)
      issues.push(issue("thickness_range_invalid", "error", "maximumThickness"));
    if (width / columns < 1 || height / rows < 1)
      issues.push(issue("heightmap_feature_too_small", "error", "heightmapSamples"));
    if (stringValue(configuration, "surface") === "curved" && width > 200)
      issues.push(issue("curved_panel_size_requires_review", "manual-review", "width"));
    if (booleanValue(configuration, "stand") && height > 180)
      issues.push(issue("stand_stability_requires_review", "manual-review", "stand"));
    return issues;
  },
  buildRecipe(configuration, context) {
    return lithophaneRecipe(configuration, context, 1);
  },
};

export const lithophaneTemplateV2: PartBuilderTemplate = {
  ...lithophaneTemplateV1,
  version: 2,
  buildRecipe(configuration, context) {
    return lithophaneRecipe(configuration, context, 2);
  },
};

function lithophaneRecipe(
  configuration: PartBuilderConfiguration,
  context: PartBuilderGeometryContext,
  version: 1 | 2,
) {
  const columns = numberValue(configuration, "sampleColumns");
  const rows = numberValue(configuration, "sampleRows");
  const samples = adjustedSamples(configuration);
  const minimum = numberValue(configuration, "minimumThickness");
  const maximum = numberValue(configuration, "maximumThickness");
  const width = orientedWidth(configuration);
  const height = orientedHeight(configuration);
  const frame = booleanValue(configuration, "frame");
  const surface = stringValue(configuration, "surface");
  const cells =
    surface === "curved"
      ? curvedCells({
          columns,
          rows,
          samples,
          minimum,
          maximum,
          width,
          height,
          frame,
          angle: numberValue(configuration, "curveAngle"),
        })
      : version === 1
        ? flatCells({ columns, rows, samples, minimum, maximum, width, height, frame })
        : backedFlatCells({ columns, rows, samples, minimum, maximum, width, height, frame });
  const parts: CadNode[] = [union(...cells)];
  if (booleanValue(configuration, "stand")) {
    const standDepth = surface === "curved" ? Math.max(35, width * 0.28) : 32;
    parts.push(translate(0, 0, -2, box(width + 18, standDepth, 4, true)));
  }
  return makeRecipe(context.title, union(...parts), MAXIMUM_RECIPE_NODES);
}

function backedFlatCells(input: CellInput): CadNode[] {
  const cellWidth = input.width / input.columns;
  const cellHeight = input.height / input.rows;
  const backing = translate(
    0,
    0,
    input.height / 2,
    box(input.width, input.minimum, input.height, true),
  );
  const tiles = input.samples.flatMap((sample, index) => {
    const column = index % input.columns;
    const row = Math.floor(index / input.columns);
    const relief = framedThickness(input, sample, column, row) - input.minimum;
    if (relief <= 0.01) return [];
    // The full backing controls minimum thickness. Separate tiles avoid point contact
    // between diagonally adjacent samples on the relief surface.
    return [
      translate(
        -input.width / 2 + cellWidth * (column + 0.5),
        (input.minimum + relief - 0.04) / 2,
        cellHeight * (row + 0.5),
        box(cellWidth - 0.08, relief + 0.04, cellHeight - 0.08, true),
      ),
    ];
  });
  return [backing, ...tiles];
}

interface CellInput {
  readonly columns: number;
  readonly rows: number;
  readonly samples: readonly number[];
  readonly minimum: number;
  readonly maximum: number;
  readonly width: number;
  readonly height: number;
  readonly frame: boolean;
}

function flatCells(input: CellInput): CadNode[] {
  const cellWidth = input.width / input.columns;
  const cellHeight = input.height / input.rows;
  return input.samples.map((sample, index) => {
    const column = index % input.columns;
    const row = Math.floor(index / input.columns);
    const thickness = framedThickness(input, sample, column, row);
    return translate(
      -input.width / 2 + cellWidth * (column + 0.5),
      0,
      cellHeight * (row + 0.5),
      box(cellWidth + 0.04, thickness, cellHeight + 0.04, true),
    );
  });
}

function curvedCells(input: CellInput & { readonly angle: number }): CadNode[] {
  const angleRadians = (input.angle * Math.PI) / 180;
  const columnAngle = input.angle / input.columns;
  const radius = input.width / angleRadians;
  const chord = 2 * radius * Math.sin((columnAngle * Math.PI) / 360);
  const cellHeight = input.height / input.rows;
  return input.samples.map((sample, index) => {
    const column = index % input.columns;
    const row = Math.floor(index / input.columns);
    const thickness = framedThickness(input, sample, column, row);
    const angle = -input.angle / 2 + columnAngle * (column + 0.5);
    return rotate(
      0,
      0,
      angle,
      translate(
        radius + thickness / 2,
        0,
        cellHeight * (row + 0.5),
        box(thickness, chord + 0.08, cellHeight + 0.04, true),
      ),
    );
  });
}

function framedThickness(input: CellInput, sample: number, column: number, row: number): number {
  const imageThickness = input.minimum + sample * (input.maximum - input.minimum);
  const boundary =
    column === 0 || column === input.columns - 1 || row === 0 || row === input.rows - 1;
  return input.frame && boundary ? input.maximum + 1.2 : imageThickness;
}

function adjustedSamples(configuration: Parameters<PartBuilderTemplate["validate"]>[0]): number[] {
  const invert = booleanValue(configuration, "invertImage");
  const brightness = numberValue(configuration, "brightness") / 100;
  const contrast = 1 + numberValue(configuration, "contrast") / 100;
  return numberListValue(configuration, "heightmapSamples").map((sample) => {
    const adjusted = Math.min(1, Math.max(0, (sample - 0.5) * contrast + 0.5 + brightness));
    return invert ? 1 - adjusted : adjusted;
  });
}

function orientedWidth(configuration: Parameters<PartBuilderTemplate["validate"]>[0]): number {
  return stringValue(configuration, "orientation") === "portrait"
    ? numberValue(configuration, "height")
    : numberValue(configuration, "width");
}

function orientedHeight(configuration: Parameters<PartBuilderTemplate["validate"]>[0]): number {
  return stringValue(configuration, "orientation") === "portrait"
    ? numberValue(configuration, "width")
    : numberValue(configuration, "height");
}

const hiddenPanelControls = new Set([
  "surface",
  "curveAngle",
  "stand",
  "sampleColumns",
  "sampleRows",
  "heightmapSamples",
]);

export const lithophaneTemplate: PartBuilderTemplate = {
  ...lithophaneTemplateV2,
  version: 3,
  parameters: lithophaneTemplateV2.parameters.map((parameter) => {
    if (parameter.kind === "select" && parameter.key === "surface")
      parameter = {
        ...parameter,
        options: parameter.options.filter((option) => option.value === "flat"),
      };
    return hiddenPanelControls.has(parameter.key)
      ? { ...parameter, visibleWhen: { parameter: "surface", equals: "curved" } }
      : parameter;
  }),
  presets: lithophaneTemplateV2.presets.filter((preset) => preset.id === "flat-panel"),
};

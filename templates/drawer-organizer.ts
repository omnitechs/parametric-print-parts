import type { CadNode } from "../cad";

import {
  partBuilderGeometryExpectationMeasurement,
  partBuilderGeometryExpectationSchema,
  type PartBuilderTemplate,
  type PartBuilderValidationIssue,
} from "../contracts";
import {
  booleanParameter,
  booleanValue,
  box,
  cumulativeOffsets,
  cylinder,
  difference,
  dimensionParameter,
  issue,
  makeRecipe,
  numberListValue,
  numberParameter,
  numberValue,
  preset,
  roundedRectanglePrism,
  rotate,
  selectParameter,
  stringValue,
  translate,
  union,
} from "../template-helpers";

const MAXIMUM_RECIPE_NODES = 180;

export const drawerOrganizerTemplateV1: PartBuilderTemplate = {
  id: "drawer-organizer",
  version: 1,
  category: "organization",
  nameKey: "part_builder.generator.drawer_organizer.name",
  descriptionKey: "part_builder.generator.drawer_organizer.description",
  seoTitleKey: "part_builder.generator.drawer_organizer.seo_title",
  seoDescriptionKey: "part_builder.generator.drawer_organizer.seo_description",
  geometryStrategy: "cad-recipe",
  parameters: [
    dimensionParameter("width", 240, 60, 520, 1),
    dimensionParameter("depth", 180, 60, 520, 1),
    dimensionParameter("height", 45, 18, 180, 1),
    dimensionParameter("wall", 2.4, 1.2, 8, 0.2, true),
    numberParameter("columns", 3, 1, 8, 1),
    numberParameter("rows", 2, 1, 8, 1),
    {
      key: "columnWeights",
      kind: "number-list",
      labelKey: "part_builder.parameter.column_weights.label",
      helpKey: "part_builder.parameter.column_weights.help",
      defaultValue: [1, 1, 1],
      minItems: 1,
      maxItems: 8,
      itemMin: 0.2,
      itemMax: 10,
    },
    {
      key: "rowWeights",
      kind: "number-list",
      labelKey: "part_builder.parameter.row_weights.label",
      helpKey: "part_builder.parameter.row_weights.help",
      defaultValue: [1, 1],
      minItems: 1,
      maxItems: 8,
      itemMin: 0.2,
      itemMax: 10,
    },
    dimensionParameter("cornerRadius", 6, 0.5, 24, 0.5, true),
    booleanParameter("fingerCutouts", true),
    booleanParameter("stackable", false, true),
    selectParameter("splitAxis", "none", ["none", "width", "depth"], true),
  ],
  presets: [
    preset("drawer_organizer", "kitchen", {
      width: 300,
      depth: 220,
      height: 55,
      columns: 4,
      rows: 2,
      columnWeights: [1, 1, 1.5, 1.5],
      rowWeights: [1, 1],
    }),
    preset("drawer_organizer", "office", {
      width: 240,
      depth: 180,
      height: 42,
      columns: 3,
      rows: 3,
      columnWeights: [1, 1, 1],
      rowWeights: [1, 1, 1],
    }),
    preset("drawer_organizer", "workshop", {
      width: 360,
      depth: 240,
      height: 65,
      columns: 4,
      rows: 3,
      columnWeights: [1, 1, 1, 2],
      rowWeights: [1, 1, 1.5],
    }),
    preset("drawer_organizer", "cosmetics", {
      width: 220,
      depth: 160,
      height: 50,
      columns: 4,
      rows: 2,
      columnWeights: [1, 1, 1, 1],
      rowWeights: [1, 1.4],
    }),
    preset("drawer_organizer", "general", {
      width: 240,
      depth: 180,
      height: 45,
      columns: 3,
      rows: 2,
      columnWeights: [1, 1, 1],
      rowWeights: [1, 1],
    }),
  ],
  manufacturing: {
    minimumWallMm: 1.2,
    minimumFeatureMm: 1.2,
    maximumDimensionsMm: [520, 520, 180],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["pla", "petg", "abs", "asa"],
    requiresPhysicalValidation: ["stackable-fit", "split-interface"],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const width = numberValue(configuration, "width");
    const depth = numberValue(configuration, "depth");
    const height = numberValue(configuration, "height");
    const wall = numberValue(configuration, "wall");
    const columns = numberValue(configuration, "columns");
    const rows = numberValue(configuration, "rows");
    const columnWeights = numberListValue(configuration, "columnWeights");
    const rowWeights = numberListValue(configuration, "rowWeights");
    const radius = numberValue(configuration, "cornerRadius");
    const splitAxis = stringValue(configuration, "splitAxis");

    if (!Number.isInteger(columns)) issues.push(issue("count_not_integer", "error", "columns"));
    if (!Number.isInteger(rows)) issues.push(issue("count_not_integer", "error", "rows"));
    if (columnWeights.length !== columns)
      issues.push(issue("column_weights_count_mismatch", "error", "columnWeights"));
    if (rowWeights.length !== rows)
      issues.push(issue("row_weights_count_mismatch", "error", "rowWeights"));
    if (wall * 2 >= Math.min(width, depth) || wall >= height)
      issues.push(issue("wall_consumes_interior", "error", "wall"));
    if (radius > Math.min(width, depth) / 4)
      issues.push(issue("corner_radius_too_large", "error", "cornerRadius"));

    if (columnWeights.length === columns && rowWeights.length === rows) {
      const usableWidth = width - wall * (columns + 1);
      const usableDepth = depth - wall * (rows + 1);
      const columnSum = columnWeights.reduce((sum, value) => sum + value, 0);
      const rowSum = rowWeights.reduce((sum, value) => sum + value, 0);
      const smallestColumn = Math.min(
        ...columnWeights.map((value) => (usableWidth * value) / columnSum),
      );
      const smallestRow = Math.min(...rowWeights.map((value) => (usableDepth * value) / rowSum));
      if (smallestColumn < 12 || smallestRow < 12)
        issues.push(issue("compartment_too_small", "error"));
    }
    if (columns * rows > 36) issues.push(issue("many_compartments", "warning"));
    if ((width > 256 || depth > 256) && splitAxis === "none")
      issues.push(issue("build_volume_split_recommended", "manual-review", "splitAxis"));
    if (splitAxis !== "none")
      issues.push(issue("split_interface_requires_validation", "manual-review", "splitAxis"));
    if (booleanValue(configuration, "stackable"))
      issues.push(issue("stackable_fit_requires_validation", "manual-review", "stackable"));
    return issues;
  },
  buildRecipe(configuration, context) {
    const width = numberValue(configuration, "width");
    const depth = numberValue(configuration, "depth");
    const height = numberValue(configuration, "height");
    const wall = numberValue(configuration, "wall");
    const columns = numberValue(configuration, "columns");
    const rows = numberValue(configuration, "rows");
    const columnWeights = numberListValue(configuration, "columnWeights");
    const rowWeights = numberListValue(configuration, "rowWeights");
    const radius = numberValue(configuration, "cornerRadius");
    const body = organizerBody({
      width,
      depth,
      height,
      wall,
      columns,
      rows,
      columnWeights,
      rowWeights,
      radius,
      fingerCutouts: booleanValue(configuration, "fingerCutouts"),
      stackable: booleanValue(configuration, "stackable"),
    });
    const splitAxis = stringValue(configuration, "splitAxis");
    const root = splitAxis === "none" ? body : splitBody(body, width, depth, height, splitAxis);
    return makeRecipe(context.title, root, MAXIMUM_RECIPE_NODES);
  },
};

export const drawerOrganizerTemplateV2: PartBuilderTemplate = {
  ...drawerOrganizerTemplateV1,
  version: 2,
  geometryExpectation: {
    descriptor: {
      schema: partBuilderGeometryExpectationSchema,
      measurement: partBuilderGeometryExpectationMeasurement,
      units: "mm",
      toleranceMm: 0.01,
    },
    evaluate(configuration) {
      const stackable = booleanValue(configuration, "stackable");
      const splitAxis = stringValue(configuration, "splitAxis");
      return {
        boundsMm: {
          min: { x: 0, y: 0, z: stackable ? -1.2 : 0 },
          max: {
            x: numberValue(configuration, "width"),
            y: numberValue(configuration, "depth"),
            z: numberValue(configuration, "height"),
          },
        },
        components: splitAxis === "none" ? 1 : 2,
      };
    },
  },
};

export const drawerOrganizerTemplateV3: PartBuilderTemplate = {
  ...drawerOrganizerTemplateV2,
  version: 3,
  parameters: drawerOrganizerTemplateV2.parameters.map((parameter) => ({
    ...parameter,
    labelKey: validTextKey(parameter.labelKey),
    ...(parameter.helpKey === undefined ? {} : { helpKey: validTextKey(parameter.helpKey) }),
    ...(parameter.kind === "select"
      ? {
          options: parameter.options.map((option) => ({
            ...option,
            labelKey: validTextKey(option.labelKey),
          })),
        }
      : {}),
  })),
  productionPlan: {
    schema: "part-builder/production-plan/v1",
    machineId: "p1s04",
    qualityId: "standard",
    useId: "functional",
    autoOrient: false,
    customerTypeId: "private",
  },
};

const VERIFIED_PRODUCTION_WIDTH_MM = 230;
const VERIFIED_PRODUCTION_DEPTH_MM = 180;

export const drawerOrganizerTemplate: PartBuilderTemplate = {
  ...drawerOrganizerTemplateV3,
  version: 4,
  parameters: drawerOrganizerTemplateV3.parameters.map((parameter) =>
    parameter.key === "width" && parameter.kind === "dimension"
      ? { ...parameter, defaultValue: VERIFIED_PRODUCTION_WIDTH_MM }
      : parameter,
  ),
  presets: drawerOrganizerTemplateV3.presets.map((entry) =>
    entry.id === "office" || entry.id === "general"
      ? {
          ...entry,
          values: { ...entry.values, width: VERIFIED_PRODUCTION_WIDTH_MM },
        }
      : entry,
  ),
  validate(configuration) {
    const issues = [...drawerOrganizerTemplateV3.validate(configuration)];
    if (
      numberValue(configuration, "width") > VERIFIED_PRODUCTION_WIDTH_MM ||
      numberValue(configuration, "depth") > VERIFIED_PRODUCTION_DEPTH_MM
    ) {
      issues.push(issue("production_footprint_requires_review", "manual-review"));
    }
    return issues;
  },
};

function validTextKey(value: string): string {
  return value
    .split(".")
    .map((segment) => segment.replace(/([a-z0-9])([A-Z])/gu, "$1_$2").toLowerCase())
    .join(".");
}

function organizerBody(input: {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly wall: number;
  readonly columns: number;
  readonly rows: number;
  readonly columnWeights: readonly number[];
  readonly rowWeights: readonly number[];
  readonly radius: number;
  readonly fingerCutouts: boolean;
  readonly stackable: boolean;
}): CadNode {
  const { width, depth, height, wall, columns, rows, columnWeights, rowWeights, radius } = input;
  const outer = roundedRectanglePrism(width, depth, height, radius);
  const interior = translate(
    wall,
    wall,
    wall,
    roundedRectanglePrism(
      width - wall * 2,
      depth - wall * 2,
      height + 1,
      Math.max(radius - wall, 0.5),
    ),
  );
  const shell = difference(outer, interior);
  const innerWidth = width - wall * 2;
  const innerDepth = depth - wall * 2;
  const xOffsets = cumulativeOffsets(innerWidth - wall * (columns - 1), columnWeights);
  const yOffsets = cumulativeOffsets(innerDepth - wall * (rows - 1), rowWeights);
  const dividers: CadNode[] = [
    ...xOffsets.map((offset, index) =>
      translate(wall + offset + wall * index, wall, wall, box(wall, innerDepth, height - wall)),
    ),
    ...yOffsets.map((offset, index) =>
      translate(wall, wall + offset + wall * index, wall, box(innerWidth, wall, height - wall)),
    ),
  ];
  const base = union(shell, ...dividers);
  const withCutouts = input.fingerCutouts
    ? difference(base, ...frontCutouts(width, height, wall, columns, columnWeights))
    : base;
  if (!input.stackable) return withCutouts;
  const foot = translate(
    wall * 1.6,
    wall * 1.6,
    -1.2,
    difference(
      roundedRectanglePrism(
        width - wall * 3.2,
        depth - wall * 3.2,
        1.2,
        Math.max(radius - wall, 0.5),
      ),
      translate(
        wall,
        wall,
        -0.5,
        roundedRectanglePrism(
          width - wall * 5.2,
          depth - wall * 5.2,
          2.2,
          Math.max(radius - wall * 2, 0.5),
        ),
      ),
    ),
  );
  return union(withCutouts, foot);
}

function frontCutouts(
  width: number,
  height: number,
  wall: number,
  columns: number,
  weights: readonly number[],
): CadNode[] {
  const usable = width - wall * (columns + 1);
  const sum = weights.reduce((accumulator, value) => accumulator + value, 0);
  let cursor = wall;
  return weights.map((weight) => {
    const cellWidth = (usable * weight) / sum;
    const center = cursor + cellWidth / 2;
    cursor += cellWidth + wall;
    return translate(
      center,
      -1,
      height,
      rotate(-90, 0, 0, cylinder(Math.min(cellWidth * 0.18, 11), wall + 2)),
    );
  });
}

function splitBody(
  body: CadNode,
  width: number,
  depth: number,
  height: number,
  splitAxis: string,
): CadNode {
  const gap = 0.7;
  return splitAxis === "width"
    ? difference(body, translate(width / 2 - gap / 2, -1, -2, box(gap, depth + 2, height + 4)))
    : difference(body, translate(-1, depth / 2 - gap / 2, -2, box(width + 2, gap, height + 4)));
}

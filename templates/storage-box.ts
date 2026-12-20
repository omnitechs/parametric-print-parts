import type { CadNode } from "../cad";

import {
  partBuilderGeometryExpectationMeasurement,
  partBuilderGeometryExpectationSchema,
  type PartBuilderConfiguration,
  type PartBuilderGeometryContext,
  type PartBuilderTemplate,
  type PartBuilderValidationIssue,
} from "../contracts";
import {
  booleanParameter,
  booleanValue,
  box,
  cylinder,
  difference,
  dimensionParameter,
  issue,
  makeRecipe,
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

const MAXIMUM_RECIPE_NODES = 220;

export const storageBoxTemplateV1: PartBuilderTemplate = {
  id: "storage-box",
  version: 1,
  category: "organization",
  nameKey: "part_builder.generator.storage_box.name",
  descriptionKey: "part_builder.generator.storage_box.description",
  seoTitleKey: "part_builder.generator.storage_box.seo_title",
  seoDescriptionKey: "part_builder.generator.storage_box.seo_description",
  geometryStrategy: "cad-recipe",
  parameters: [
    dimensionParameter("width", 120, 45, 320, 1),
    dimensionParameter("depth", 90, 45, 320, 1),
    dimensionParameter("height", 60, 20, 240, 1),
    dimensionParameter("wall", 2.4, 1.2, 8, 0.2, true),
    dimensionParameter("bottomThickness", 2.4, 1.2, 10, 0.2, true),
    dimensionParameter("cornerRadius", 5, 0.5, 24, 0.5, true),
    selectParameter("topDesign", "open", ["open", "loose-lid", "sliding-lid"]),
    dimensionParameter("lidClearance", 0.4, 0.15, 1.5, 0.05, true),
    numberParameter("columns", 1, 1, 6, 1),
    numberParameter("rows", 1, 1, 6, 1),
    booleanParameter("stackable", false, true),
    booleanParameter("labelArea", false),
    selectParameter("openingPattern", "none", ["none", "ventilation", "drainage"], true),
  ],
  presets: [
    preset("storage_box", "open-bin", {
      width: 120,
      depth: 90,
      height: 60,
      topDesign: "open",
      columns: 1,
      rows: 1,
    }),
    preset("storage_box", "small-parts", {
      width: 180,
      depth: 120,
      height: 55,
      topDesign: "loose-lid",
      columns: 3,
      rows: 2,
    }),
    preset("storage_box", "stacking", {
      width: 160,
      depth: 110,
      height: 70,
      topDesign: "open",
      stackable: true,
    }),
  ],
  manufacturing: {
    minimumWallMm: 1.2,
    minimumFeatureMm: 1.2,
    maximumDimensionsMm: [320, 320, 240],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["pla", "petg", "abs", "asa"],
    requiresPhysicalValidation: ["lid-fit", "sliding-lid-fit", "stackable-fit"],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const width = numberValue(configuration, "width");
    const depth = numberValue(configuration, "depth");
    const height = numberValue(configuration, "height");
    const wall = numberValue(configuration, "wall");
    const bottom = numberValue(configuration, "bottomThickness");
    const radius = numberValue(configuration, "cornerRadius");
    const columns = numberValue(configuration, "columns");
    const rows = numberValue(configuration, "rows");
    const topDesign = stringValue(configuration, "topDesign");
    const clearance = numberValue(configuration, "lidClearance");
    const openingPattern = stringValue(configuration, "openingPattern");

    if (!Number.isInteger(columns)) issues.push(issue("count_not_integer", "error", "columns"));
    if (!Number.isInteger(rows)) issues.push(issue("count_not_integer", "error", "rows"));
    if (wall * 2 >= Math.min(width, depth) || bottom >= height)
      issues.push(issue("box_interior_consumed", "error"));
    if (radius > Math.min(width, depth) / 4)
      issues.push(issue("corner_radius_too_large", "error", "cornerRadius"));
    const compartmentWidth = (width - wall * (columns + 1)) / columns;
    const compartmentDepth = (depth - wall * (rows + 1)) / rows;
    if (compartmentWidth < 12 || compartmentDepth < 12)
      issues.push(issue("compartment_too_small", "error"));
    if (topDesign !== "open") {
      if (clearance < 0.25)
        issues.push(issue("lid_clearance_tight", "manual-review", "lidClearance"));
      issues.push(issue("lid_fit_requires_validation", "manual-review", "topDesign"));
    }
    if (booleanValue(configuration, "stackable"))
      issues.push(issue("stackable_fit_requires_validation", "manual-review", "stackable"));
    if (openingPattern === "drainage")
      issues.push(issue("drainage_not_watertight", "warning", "openingPattern"));
    if (width > 256 || depth > 256 || height > 256)
      issues.push(issue("build_volume_requires_review", "manual-review"));
    return issues;
  },
  buildRecipe(configuration, context) {
    return buildStorageBox(configuration, context, 0);
  },
};

export const storageBoxTemplate: PartBuilderTemplate = {
  ...storageBoxTemplateV1,
  version: 2,
  productionPlan: {
    schema: "part-builder/production-plan/v1",
    machineId: "p1s04",
    qualityId: "standard",
    useId: "functional",
    autoOrient: false,
    customerTypeId: "private",
  },
  geometryExpectation: {
    descriptor: {
      schema: partBuilderGeometryExpectationSchema,
      measurement: partBuilderGeometryExpectationMeasurement,
      units: "mm",
      toleranceMm: 0.01,
    },
    evaluate(configuration) {
      const top = stringValue(configuration, "topDesign");
      const width = numberValue(configuration, "width");
      const wall = numberValue(configuration, "wall");
      const lidHeight = top === "open" ? 0 : wall * (top === "loose-lid" ? 2.6 : 1.8);
      return {
        boundsMm: {
          min: {
            x: 0,
            y: booleanValue(configuration, "labelArea") ? -1.2 : 0,
            z: booleanValue(configuration, "stackable") ? -1.2 : 0,
          },
          max: {
            x: top === "open" ? width : width * 2 + 10,
            y: numberValue(configuration, "depth"),
            z: Math.max(numberValue(configuration, "height"), lidHeight),
          },
        },
        components: top === "open" ? 1 : 2,
      };
    },
  },
  buildRecipe(configuration, context) {
    // Intersect mating solids inside the union without changing their exterior dimensions.
    return buildStorageBox(configuration, context, 0.02);
  },
};

/** The initial production construction is one continuous, open shell with a solid floor. */
export function isProductionStorageBox(configuration: PartBuilderConfiguration): boolean {
  const { width, depth, height } = configuration;
  return (
    typeof width === "number" &&
    Number.isInteger(width) &&
    width >= 45 &&
    width <= 230 &&
    typeof depth === "number" &&
    Number.isInteger(depth) &&
    depth >= 45 &&
    depth <= 180 &&
    typeof height === "number" &&
    Number.isInteger(height) &&
    height >= 20 &&
    height <= 60 &&
    configuration.wall === 2.4 &&
    configuration.bottomThickness === 2.4 &&
    configuration.cornerRadius === 5 &&
    configuration.columns === 1 &&
    configuration.rows === 1 &&
    configuration.topDesign === "open" &&
    configuration.stackable === false &&
    configuration.labelArea === false &&
    configuration.openingPattern === "none"
  );
}

function buildStorageBox(
  configuration: PartBuilderConfiguration,
  context: PartBuilderGeometryContext,
  jointOverlap: number,
) {
  const width = numberValue(configuration, "width");
  const depth = numberValue(configuration, "depth");
  const height = numberValue(configuration, "height");
  const wall = numberValue(configuration, "wall");
  const bottom = numberValue(configuration, "bottomThickness");
  const radius = numberValue(configuration, "cornerRadius");
  const columns = numberValue(configuration, "columns");
  const rows = numberValue(configuration, "rows");
  const topDesign = stringValue(configuration, "topDesign");
  const clearance = numberValue(configuration, "lidClearance");
  const openingPattern = stringValue(configuration, "openingPattern");

  const body = makeBody({
    width,
    depth,
    height,
    wall,
    bottom,
    radius,
    columns,
    rows,
    openingPattern,
    labelArea: booleanValue(configuration, "labelArea"),
    stackable: booleanValue(configuration, "stackable"),
    jointOverlap,
  });
  const root =
    topDesign === "open"
      ? body
      : union(
          body,
          translate(
            width + 10,
            0,
            0,
            makeLid(width, depth, wall, radius, clearance, topDesign, jointOverlap),
          ),
        );
  return makeRecipe(context.title, root, MAXIMUM_RECIPE_NODES);
}

function makeBody(input: {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly wall: number;
  readonly bottom: number;
  readonly radius: number;
  readonly columns: number;
  readonly rows: number;
  readonly openingPattern: string;
  readonly labelArea: boolean;
  readonly stackable: boolean;
  readonly jointOverlap: number;
}): CadNode {
  const outer = roundedRectanglePrism(input.width, input.depth, input.height, input.radius);
  const cavity = translate(
    input.wall,
    input.wall,
    input.bottom,
    roundedRectanglePrism(
      input.width - input.wall * 2,
      input.depth - input.wall * 2,
      input.height + 1,
      Math.max(input.radius - input.wall, 0.5),
    ),
  );
  const cuts: CadNode[] = [cavity];
  if (input.openingPattern === "drainage") {
    const pitchX = (input.width - input.wall * 2) / 4;
    const pitchY = (input.depth - input.wall * 2) / 3;
    for (let x = 1; x <= 3; x += 1) {
      for (let y = 1; y <= 2; y += 1) {
        cuts.push(
          translate(
            input.wall + pitchX * x,
            input.wall + pitchY * y,
            -1,
            cylinder(2, input.bottom + 2),
          ),
        );
      }
    }
  }
  if (input.openingPattern === "ventilation") {
    for (let index = 1; index <= 4; index += 1) {
      cuts.push(
        translate(
          (input.width * index) / 5,
          -1,
          input.height * 0.55,
          rotate(-90, 0, 0, cylinder(2.5, input.wall + 2)),
        ),
      );
    }
  }
  const shell = difference(outer, ...cuts);
  const dividers: CadNode[] = [];
  const innerWidth = input.width - input.wall * 2;
  const innerDepth = input.depth - input.wall * 2;
  for (let column = 1; column < input.columns; column += 1) {
    const x = input.wall + (innerWidth * column) / input.columns - input.wall / 2;
    dividers.push(
      translate(
        x,
        input.wall,
        input.bottom,
        box(input.wall, innerDepth, input.height - input.bottom),
      ),
    );
  }
  for (let row = 1; row < input.rows; row += 1) {
    const y = input.wall + (innerDepth * row) / input.rows - input.wall / 2;
    dividers.push(
      translate(
        input.wall,
        y,
        input.bottom,
        box(innerWidth, input.wall, input.height - input.bottom),
      ),
    );
  }
  const additions: CadNode[] = [shell, ...dividers];
  if (input.labelArea) {
    additions.push(
      translate(
        input.width * 0.2,
        -1.2,
        input.height * 0.35,
        box(input.width * 0.6, 1.2, input.height * 0.28),
      ),
    );
  }
  if (input.stackable) {
    additions.push(
      translate(
        input.wall * 1.5,
        input.wall * 1.5,
        -1.2,
        difference(
          roundedRectanglePrism(
            input.width - input.wall * 3,
            input.depth - input.wall * 3,
            1.2 + input.jointOverlap,
            Math.max(input.radius - input.wall, 0.5),
          ),
          translate(
            input.wall,
            input.wall,
            -0.5,
            roundedRectanglePrism(
              input.width - input.wall * 5,
              input.depth - input.wall * 5,
              2.2,
              Math.max(input.radius - input.wall * 2, 0.5),
            ),
          ),
        ),
      ),
    );
  }
  return union(...additions);
}

function makeLid(
  width: number,
  depth: number,
  wall: number,
  radius: number,
  clearance: number,
  topDesign: string,
  jointOverlap: number,
): CadNode {
  const plate = roundedRectanglePrism(width, depth, wall, radius);
  if (topDesign === "sliding-lid") {
    return union(plate, translate(0, 0, wall, box(width, wall * 0.8, wall * 0.8)));
  }
  const lipWidth = width - wall * 2 - clearance * 2;
  const lipDepth = depth - wall * 2 - clearance * 2;
  const lip = difference(
    roundedRectanglePrism(
      lipWidth,
      lipDepth,
      wall * 1.6 + jointOverlap,
      Math.max(radius - wall, 0.5),
    ),
    translate(
      wall,
      wall,
      -0.5,
      roundedRectanglePrism(
        lipWidth - wall * 2,
        lipDepth - wall * 2,
        wall * 2.6,
        Math.max(radius - wall * 2, 0.5),
      ),
    ),
  );
  return union(plate, translate(wall + clearance, wall + clearance, wall - jointOverlap, lip));
}

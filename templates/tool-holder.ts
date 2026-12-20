import type { CadNode } from "../cad";

import {
  partBuilderGeometryExpectationMeasurement,
  partBuilderGeometryExpectationSchema,
  type PartBuilderConfiguration,
  type PartBuilderObject,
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
  numberValue,
  objectListValue,
  preset,
  selectParameter,
  stringValue,
  translate,
  union,
} from "../template-helpers";

const MAXIMUM_RECIPE_NODES = 180;

export const toolHolderTemplateV1: PartBuilderTemplate = {
  id: "tool-holder",
  version: 1,
  category: "organization",
  nameKey: "part_builder.generator.tool_holder.name",
  descriptionKey: "part_builder.generator.tool_holder.description",
  seoTitleKey: "part_builder.generator.tool_holder.seo_title",
  seoDescriptionKey: "part_builder.generator.tool_holder.seo_description",
  geometryStrategy: "cad-recipe",
  parameters: [
    dimensionParameter("holderWidth", 180, 50, 400, 1),
    dimensionParameter("holderDepth", 55, 25, 160, 1),
    dimensionParameter("holderHeight", 24, 10, 100, 1),
    dimensionParameter("wall", 3, 1.5, 10, 0.5, true),
    {
      key: "toolPositions",
      kind: "repeating-group",
      labelKey: "part_builder.parameter.toolPositions.label",
      helpKey: "part_builder.parameter.toolPositions.help",
      defaultValue: [
        { x: 25, y: 27.5, width: 14, depth: 14, shape: "round" },
        { x: 65, y: 27.5, width: 18, depth: 12, shape: "rectangle" },
        { x: 105, y: 27.5, width: 14, depth: 14, shape: "round" },
        { x: 145, y: 27.5, width: 20, depth: 14, shape: "rectangle" },
      ],
      minItems: 1,
      maxItems: 20,
      fields: [
        { key: "x", kind: "number", defaultValue: 25, min: 5, max: 395 },
        { key: "y", kind: "number", defaultValue: 20, min: 5, max: 155 },
        { key: "width", kind: "number", defaultValue: 12, min: 3, max: 80 },
        { key: "depth", kind: "number", defaultValue: 12, min: 3, max: 80 },
        { key: "shape", kind: "select", defaultValue: "round", options: ["round", "rectangle"] },
      ],
    },
    selectParameter("mounting", "freestanding", ["freestanding", "screw", "pegboard"]),
    dimensionParameter("mountingHoleDiameter", 4.5, 2.5, 10, 0.5, true),
    booleanParameter("loadBearingUse", false, true),
  ],
  presets: [
    preset("tool_holder", "desk_tools", {
      holderWidth: 150,
      holderDepth: 50,
      holderHeight: 28,
      toolPositions: [
        { x: 25, y: 25, width: 12, depth: 12, shape: "round" },
        { x: 55, y: 25, width: 12, depth: 12, shape: "round" },
        { x: 90, y: 25, width: 20, depth: 12, shape: "rectangle" },
        { x: 125, y: 25, width: 12, depth: 12, shape: "round" },
      ],
    }),
    preset("tool_holder", "workshop_bits", {
      holderWidth: 200,
      holderDepth: 45,
      holderHeight: 20,
      toolPositions: Array.from({ length: 10 }, (_, index) => ({
        x: 14 + index * 19,
        y: 22,
        width: 8,
        depth: 8,
        shape: "round",
      })),
    }),
    preset("tool_holder", "wall_tools", {
      mounting: "screw",
      holderWidth: 220,
      holderDepth: 65,
      holderHeight: 28,
    }),
  ],
  manufacturing: {
    minimumWallMm: 1.5,
    minimumFeatureMm: 1.2,
    maximumDimensionsMm: [400, 160, 120],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["pla", "petg", "abs", "asa"],
    requiresPhysicalValidation: ["mounting-system-fit", "load-capacity"],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const width = numberValue(configuration, "holderWidth");
    const depth = numberValue(configuration, "holderDepth");
    const wall = numberValue(configuration, "wall");
    const positions = objectListValue(configuration, "toolPositions");
    for (const [index, position] of positions.entries()) {
      const x = numericField(position, "x");
      const y = numericField(position, "y");
      const openingWidth = numericField(position, "width");
      const openingDepth = numericField(position, "depth");
      if (
        x - openingWidth / 2 < wall ||
        x + openingWidth / 2 > width - wall ||
        y - openingDepth / 2 < wall ||
        y + openingDepth / 2 > depth - wall
      ) {
        issues.push(issue("tool_opening_breaks_edge", "error", "toolPositions", { index }));
      }
      for (let otherIndex = index + 1; otherIndex < positions.length; otherIndex += 1) {
        const other = positions[otherIndex]!;
        const minimumX = (openingWidth + numericField(other, "width")) / 2 + wall;
        const minimumY = (openingDepth + numericField(other, "depth")) / 2 + wall;
        if (
          Math.abs(x - numericField(other, "x")) < minimumX &&
          Math.abs(y - numericField(other, "y")) < minimumY
        ) {
          issues.push(issue("tool_openings_collide", "error", "toolPositions", { index }));
        }
      }
    }
    if (stringValue(configuration, "mounting") === "pegboard")
      issues.push(issue("pegboard_fit_requires_validation", "manual-review", "mounting"));
    if (booleanValue(configuration, "loadBearingUse"))
      issues.push(issue("load_bearing_requires_review", "manual-review", "loadBearingUse"));
    return issues;
  },
  buildRecipe(configuration, context) {
    const width = numberValue(configuration, "holderWidth");
    const depth = numberValue(configuration, "holderDepth");
    const height = numberValue(configuration, "holderHeight");
    const wall = numberValue(configuration, "wall");
    const positions = objectListValue(configuration, "toolPositions");
    const mounting = stringValue(configuration, "mounting");
    const holeDiameter = numberValue(configuration, "mountingHoleDiameter");
    const body = difference(
      box(width, depth, height),
      ...positions.map((position) => toolOpening(position, height)),
    );
    const pieces: CadNode[] = [body];
    if (mounting === "screw") {
      const backHeight = Math.max(35, height);
      pieces.push(
        translate(
          0,
          depth - wall,
          0,
          difference(
            box(width, wall, backHeight),
            translate(12, -0.5, backHeight / 2, {
              op: "rotate",
              angles: [-90, 0, 0],
              child: cylinder(holeDiameter / 2, wall + 1),
            }),
            translate(width - 12, -0.5, backHeight / 2, {
              op: "rotate",
              angles: [-90, 0, 0],
              child: cylinder(holeDiameter / 2, wall + 1),
            }),
          ),
        ),
      );
    } else if (mounting === "pegboard") {
      pieces.push(
        translate(width * 0.25, depth, height * 0.4, pegHook(wall)),
        translate(width * 0.75, depth, height * 0.4, pegHook(wall)),
      );
    }
    return makeRecipe(context.title, union(...pieces), MAXIMUM_RECIPE_NODES);
  },
};

export const toolHolderTemplate: PartBuilderTemplate = {
  ...toolHolderTemplateV1,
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
      const height = numberValue(configuration, "holderHeight");
      const mounting = stringValue(configuration, "mounting");
      const wall = numberValue(configuration, "wall");
      return {
        boundsMm: {
          min: { x: 0, y: 0, z: 0 },
          max: {
            x: numberValue(configuration, "holderWidth"),
            y:
              numberValue(configuration, "holderDepth") +
              (mounting === "pegboard" ? Math.max(3 * wall, 2 * wall + 10) : 0),
            z:
              mounting === "screw"
                ? Math.max(35, height)
                : mounting === "pegboard"
                  ? Math.max(height, 0.4 * height + Math.max(16, 12 + wall))
                  : height,
          },
        },
        components: 1,
      };
    },
  },
  validate(configuration) {
    // The circular cutter uses the greater axis for its diameter. Apply that
    // same envelope to both edge and neighbour clearance before generation.
    const positions = objectListValue(configuration, "toolPositions").map((position) => {
      if (stringField(position, "shape") !== "round") return position;
      const diameter = Math.max(numericField(position, "width"), numericField(position, "depth"));
      return { ...position, width: diameter, depth: diameter };
    });
    return toolHolderTemplateV1.validate({ ...configuration, toolPositions: positions });
  },
};

function toolOpening(position: PartBuilderObject, height: number): CadNode {
  const x = numericField(position, "x");
  const y = numericField(position, "y");
  const width = numericField(position, "width");
  const depth = numericField(position, "depth");
  const shape = stringField(position, "shape");
  const opening =
    shape === "round"
      ? cylinder(Math.max(width, depth) / 2, height + 2)
      : box(width, depth, height + 2);
  return shape === "round"
    ? translate(x, y, -1, opening)
    : translate(x - width / 2, y - depth / 2, -1, opening);
}

function pegHook(wall: number): CadNode {
  return union(box(wall, wall * 3, 16), translate(0, wall * 2, 12, box(wall, 10, wall)));
}

function numericField(object: PartBuilderObject, key: string): number {
  const value = object[key];
  if (typeof value !== "number") throw new Error(`part_builder_group_number_missing:${key}`);
  return value;
}

function stringField(object: PartBuilderObject, key: string): string {
  const value = object[key];
  if (typeof value !== "string") throw new Error(`part_builder_group_string_missing:${key}`);
  return value;
}

/** Production scope: one freestanding body and bounded clearance through every layer. */
export function isProductionToolHolder(configuration: PartBuilderConfiguration): boolean {
  const { holderWidth, holderDepth, holderHeight, wall, mounting, loadBearingUse } = configuration;
  const within = (value: unknown, min: number, max: number): value is number =>
    typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
  return (
    mounting === "freestanding" &&
    loadBearingUse === false &&
    wall === 3 &&
    within(holderWidth, 150, 220) &&
    within(holderDepth, 45, 65) &&
    within(holderHeight, 20, 30) &&
    toolHolderTemplate.validate(configuration).length === 0
  );
}

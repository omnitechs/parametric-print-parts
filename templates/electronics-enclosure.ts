import type { CadNode } from "../cad";

import {
  partBuilderGeometryExpectationMeasurement,
  partBuilderGeometryExpectationSchema,
  type PartBuilderConfiguration,
  type PartBuilderGeometryContext,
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
  numberParameter,
  numberValue,
  objectListValue,
  preset,
  roundedRectanglePrism,
  rotate,
  selectParameter,
  stringValue,
  translate,
  union,
} from "../template-helpers";

const MAXIMUM_RECIPE_NODES = 220;

export const electronicsEnclosureTemplateV1: PartBuilderTemplate = {
  id: "electronics-enclosure",
  version: 1,
  category: "enclosures",
  nameKey: "part_builder.generator.electronics_enclosure.name",
  descriptionKey: "part_builder.generator.electronics_enclosure.description",
  seoTitleKey: "part_builder.generator.electronics_enclosure.seo_title",
  seoDescriptionKey: "part_builder.generator.electronics_enclosure.seo_description",
  geometryStrategy: "cad-recipe",
  parameters: [
    dimensionParameter("pcbWidth", 80, 20, 260, 0.5),
    dimensionParameter("pcbDepth", 55, 20, 260, 0.5),
    dimensionParameter("internalClearance", 3, 1, 20, 0.5),
    dimensionParameter("wall", 2.4, 1.2, 8, 0.2, true),
    dimensionParameter("bottomThickness", 2.4, 1.2, 8, 0.2, true),
    dimensionParameter("enclosureHeight", 28, 12, 160, 1),
    selectParameter("lidType", "open", ["open", "screw", "slide", "snap"]),
    dimensionParameter("lidThickness", 2.2, 1.2, 6, 0.2, true),
    dimensionParameter("postDiameter", 6, 3, 14, 0.5, true),
    dimensionParameter("postHeight", 5, 1.5, 30, 0.5, true),
    {
      key: "mountingPosts",
      kind: "position",
      labelKey: "part_builder.parameter.mountingPosts.label",
      helpKey: "part_builder.parameter.mountingPosts.help",
      defaultValue: [
        { x: 4, y: 4, diameter: 2.6 },
        { x: 76, y: 4, diameter: 2.6 },
        { x: 4, y: 51, diameter: 2.6 },
        { x: 76, y: 51, diameter: 2.6 },
      ],
      minItems: 0,
      maxItems: 12,
      axes: ["x", "y", "diameter"],
    },
    {
      key: "wallOpenings",
      kind: "repeating-group",
      labelKey: "part_builder.parameter.wallOpenings.label",
      helpKey: "part_builder.parameter.wallOpenings.help",
      defaultValue: [],
      minItems: 0,
      maxItems: 12,
      fields: [
        {
          key: "side",
          kind: "select",
          defaultValue: "front",
          options: ["front", "back", "left", "right"],
        },
        { key: "offset", kind: "number", defaultValue: 20, min: 4, max: 250 },
        { key: "z", kind: "number", defaultValue: 10, min: 2, max: 150 },
        { key: "width", kind: "number", defaultValue: 10, min: 2, max: 80 },
        { key: "height", kind: "number", defaultValue: 6, min: 2, max: 80 },
      ],
    },
    booleanParameter("ventilation", false, true),
    numberParameter("ventCount", 6, 2, 20, 1, "count", true),
  ],
  presets: [
    preset("electronics_enclosure", "compact_board", {
      pcbWidth: 55,
      pcbDepth: 35,
      enclosureHeight: 22,
      mountingPosts: [
        { x: 3, y: 3, diameter: 2.4 },
        { x: 52, y: 3, diameter: 2.4 },
        { x: 3, y: 32, diameter: 2.4 },
        { x: 52, y: 32, diameter: 2.4 },
      ],
    }),
    preset("electronics_enclosure", "controller", {
      pcbWidth: 100,
      pcbDepth: 70,
      enclosureHeight: 35,
      internalClearance: 4,
      lidType: "screw",
    }),
  ],
  manufacturing: {
    minimumWallMm: 1.2,
    minimumFeatureMm: 1.2,
    maximumDimensionsMm: [300, 300, 180],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["pla", "petg", "abs", "asa"],
    requiresPhysicalValidation: [
      "lid-fit",
      "pcb-fit",
      "electrical-suitability",
      "fire-rating",
      "water-ingress",
    ],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const pcbWidth = numberValue(configuration, "pcbWidth");
    const pcbDepth = numberValue(configuration, "pcbDepth");
    const clearance = numberValue(configuration, "internalClearance");
    const wall = numberValue(configuration, "wall");
    const bottom = numberValue(configuration, "bottomThickness");
    const height = numberValue(configuration, "enclosureHeight");
    const postDiameter = numberValue(configuration, "postDiameter");
    const postHeight = numberValue(configuration, "postHeight");
    const lidType = stringValue(configuration, "lidType");
    const posts = objectListValue(configuration, "mountingPosts");
    const openings = objectListValue(configuration, "wallOpenings");

    if (bottom + postHeight >= height)
      issues.push(issue("posts_exceed_internal_height", "error", "postHeight"));
    for (const [index, post] of posts.entries()) {
      const x = numericField(post, "x");
      const y = numericField(post, "y");
      const hole = numericField(post, "diameter");
      if (x < 0 || y < 0 || x > pcbWidth || y > pcbDepth)
        issues.push(issue("post_outside_pcb", "error", "mountingPosts", { index }));
      if ((postDiameter - hole) / 2 < 1.2)
        issues.push(issue("post_wall_too_thin", "error", "mountingPosts", { index }));
    }
    for (const [index, opening] of openings.entries()) {
      const side = stringField(opening, "side");
      const offset = numericField(opening, "offset");
      const z = numericField(opening, "z");
      const openingWidth = numericField(opening, "width");
      const openingHeight = numericField(opening, "height");
      const sideLength =
        side === "front" || side === "back" ? pcbWidth + clearance * 2 : pcbDepth + clearance * 2;
      if (offset - openingWidth / 2 < wall || offset + openingWidth / 2 > sideLength - wall)
        issues.push(issue("opening_breaks_corner", "error", "wallOpenings", { index }));
      if (z - openingHeight / 2 < bottom || z + openingHeight / 2 > height - wall)
        issues.push(issue("opening_breaks_wall_edge", "error", "wallOpenings", { index }));
    }
    if (lidType !== "open")
      issues.push(issue("lid_fit_requires_validation", "manual-review", "lidType"));
    if (wall < 1.6 && (pcbWidth > 150 || pcbDepth > 150))
      issues.push(issue("large_enclosure_thin_wall", "warning", "wall"));
    return issues;
  },
  buildRecipe(configuration, context) {
    return enclosureRecipe(configuration, context, 0);
  },
};

export const electronicsEnclosureTemplate: PartBuilderTemplate = {
  ...electronicsEnclosureTemplateV1,
  version: 2,
  geometryExpectation: {
    descriptor: {
      schema: partBuilderGeometryExpectationSchema,
      measurement: partBuilderGeometryExpectationMeasurement,
      units: "mm",
      toleranceMm: 0.02,
    },
    evaluate(configuration) {
      const offset =
        2 * (numberValue(configuration, "internalClearance") + numberValue(configuration, "wall"));
      const width = numberValue(configuration, "pcbWidth") + offset;
      const depth = numberValue(configuration, "pcbDepth") + offset;
      const height = numberValue(configuration, "enclosureHeight");
      const lid = stringValue(configuration, "lidType");
      const lidHeight =
        lid === "open"
          ? 0
          : numberValue(configuration, "lidThickness") +
            (lid === "snap" ? 2.4 : lid === "slide" ? 1.6 : 0);
      return {
        boundsMm: {
          min: { x: 0, y: 0, z: 0 },
          max: {
            x: lid === "open" ? width : 2 * width + 10,
            y: depth,
            z: Math.max(height, lidHeight),
          },
        },
        components: lid === "open" ? 1 : 2,
      };
    },
  },
  buildRecipe(configuration, context) {
    return enclosureRecipe(configuration, context, 0.04);
  },
};

function enclosureRecipe(
  configuration: PartBuilderConfiguration,
  context: PartBuilderGeometryContext,
  join: number,
) {
  const pcbWidth = numberValue(configuration, "pcbWidth");
  const pcbDepth = numberValue(configuration, "pcbDepth");
  const clearance = numberValue(configuration, "internalClearance");
  const wall = numberValue(configuration, "wall");
  const bottom = numberValue(configuration, "bottomThickness");
  const height = numberValue(configuration, "enclosureHeight");
  const lidType = stringValue(configuration, "lidType");
  const lidThickness = numberValue(configuration, "lidThickness");
  const postDiameter = numberValue(configuration, "postDiameter");
  const postHeight = numberValue(configuration, "postHeight");
  const posts = objectListValue(configuration, "mountingPosts");
  const openings = objectListValue(configuration, "wallOpenings");
  const ventilation = configuration.ventilation === true;
  const ventCount = numberValue(configuration, "ventCount");
  const innerWidth = pcbWidth + clearance * 2;
  const innerDepth = pcbDepth + clearance * 2;
  const outerWidth = innerWidth + wall * 2;
  const outerDepth = innerDepth + wall * 2;
  const body = difference(
    roundedRectanglePrism(outerWidth, outerDepth, height, Math.min(5, wall * 2)),
    translate(wall, wall, bottom, box(innerWidth, innerDepth, height + 1)),
    ...openings.map((opening) => openingCut(opening, outerWidth, outerDepth, wall)),
    ...(ventilation ? ventilationCuts(outerWidth, outerDepth, height, wall, ventCount) : []),
  );
  const postNodes = posts.map((post) => {
    const x = wall + clearance + numericField(post, "x");
    const y = wall + clearance + numericField(post, "y");
    const hole = numericField(post, "diameter");
    return translate(
      x,
      y,
      bottom - join,
      difference(
        cylinder(postDiameter / 2, postHeight + join),
        translate(0, 0, -0.5, cylinder(hole / 2, postHeight + join + 1)),
      ),
    );
  });
  const pieces: CadNode[] = [union(body, ...postNodes)];
  if (lidType !== "open") {
    pieces.push(
      translate(
        outerWidth + 10,
        0,
        0,
        lidGeometry(lidType, outerWidth, outerDepth, wall, lidThickness, posts, clearance, join),
      ),
    );
  }
  return makeRecipe(context.title, union(...pieces), MAXIMUM_RECIPE_NODES);
}

function lidGeometry(
  lidType: string,
  width: number,
  depth: number,
  wall: number,
  thickness: number,
  posts: readonly PartBuilderObject[],
  clearance: number,
  join: number,
): CadNode {
  const plate = roundedRectanglePrism(width, depth, thickness, Math.min(5, wall * 2));
  if (lidType === "screw") {
    return difference(
      plate,
      ...posts.map((post) =>
        translate(
          wall + clearance + numericField(post, "x"),
          wall + clearance + numericField(post, "y"),
          -0.5,
          cylinder(numericField(post, "diameter") / 2, thickness + 1),
        ),
      ),
    );
  }
  const lipHeight = lidType === "snap" ? 2.4 : 1.6;
  const lip = translate(
    wall + 0.35,
    wall + 0.35,
    thickness - join,
    difference(
      box(width - wall * 2 - 0.7, depth - wall * 2 - 0.7, lipHeight + join),
      translate(
        wall,
        wall,
        -0.5,
        box(width - wall * 4 - 0.7, depth - wall * 4 - 0.7, lipHeight + join + 1),
      ),
    ),
  );
  return union(plate, lip);
}

function openingCut(
  opening: PartBuilderObject,
  outerWidth: number,
  outerDepth: number,
  wall: number,
): CadNode {
  const side = stringField(opening, "side");
  const offset = numericField(opening, "offset") + wall;
  const z = numericField(opening, "z");
  const width = numericField(opening, "width");
  const height = numericField(opening, "height");
  if (side === "front")
    return translate(offset - width / 2, -1, z - height / 2, box(width, wall + 2, height));
  if (side === "back")
    return translate(
      offset - width / 2,
      outerDepth - wall - 1,
      z - height / 2,
      box(width, wall + 2, height),
    );
  if (side === "left")
    return translate(-1, offset - width / 2, z - height / 2, box(wall + 2, width, height));
  return translate(
    outerWidth - wall - 1,
    offset - width / 2,
    z - height / 2,
    box(wall + 2, width, height),
  );
}

function ventilationCuts(
  width: number,
  depth: number,
  height: number,
  wall: number,
  count: number,
): CadNode[] {
  const pitch = (width - wall * 6) / Math.max(count - 1, 1);
  return Array.from({ length: count }, (_, index) =>
    translate(
      wall * 3 + pitch * index,
      depth - wall - 1,
      height * 0.58,
      rotate(-90, 0, 0, cylinder(1.5, wall + 2)),
    ),
  );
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

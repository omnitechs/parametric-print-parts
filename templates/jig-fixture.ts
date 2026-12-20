import type { CadNode } from "../cad";

import type {
  PartBuilderObject,
  PartBuilderTemplate,
  PartBuilderValidationIssue,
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
  selectParameter,
  stringValue,
  translate,
  union,
} from "../template-helpers";

const MAXIMUM_RECIPE_NODES = 320;
const DEFAULT_HOLES: readonly PartBuilderObject[] = [
  { x: 25, y: 25, diameter: 5 },
  { x: 95, y: 55, diameter: 5 },
];
const DEFAULT_FEATURES: readonly PartBuilderObject[] = [
  { x: 35, y: 45, diameter: 8, width: 18, height: 8 },
];

export const jigFixtureTemplate: PartBuilderTemplate = {
  id: "jig-fixture",
  version: 1,
  category: "manufacturing-aids",
  nameKey: "part_builder.generator.jig_fixture.name",
  descriptionKey: "part_builder.generator.jig_fixture.description",
  seoTitleKey: "part_builder.generator.jig_fixture.seo_title",
  seoDescriptionKey: "part_builder.generator.jig_fixture.seo_description",
  geometryStrategy: "cad-recipe",
  parameters: [
    dimensionParameter("baseWidth", 120, 40, 400, 1),
    dimensionParameter("baseDepth", 80, 40, 400, 1),
    dimensionParameter("baseHeight", 8, 3, 30, 0.5),
    selectParameter("referenceEdges", "both", ["none", "x", "y", "both"]),
    dimensionParameter("referenceEdgeHeight", 14, 4, 50, 1, true),
    dimensionParameter("referenceEdgeThickness", 4, 2, 12, 0.5, true),
    {
      key: "holePositions",
      kind: "position",
      labelKey: "part_builder.parameter.hole_positions.label",
      helpKey: "part_builder.parameter.hole_positions.help",
      defaultValue: DEFAULT_HOLES,
      minItems: 0,
      maxItems: 12,
      axes: ["x", "y", "diameter"],
    },
    numberParameter("repeatCount", 1, 1, 12, 1, "count"),
    dimensionParameter("repeatSpacing", 20, 2, 100, 0.5),
    selectParameter("repeatAxis", "x", ["x", "y"]),
    selectParameter("featureType", "none", ["none", "pins", "stops"]),
    {
      key: "featurePositions",
      kind: "position",
      labelKey: "part_builder.parameter.feature_positions.label",
      helpKey: "part_builder.parameter.feature_positions.help",
      defaultValue: DEFAULT_FEATURES,
      minItems: 0,
      maxItems: 12,
      axes: ["x", "y", "diameter", "width", "height"],
      visibleWhen: { parameter: "featureType", equals: "pins" },
    },
    selectParameter("applicationClass", "organization", [
      "organization",
      "alignment",
      "industrial-process",
    ]),
    booleanParameter("loadRatedIntent", false, true),
  ],
  presets: [
    preset("jig_fixture", "drill-guide", {
      baseWidth: 120,
      baseDepth: 80,
      baseHeight: 8,
      referenceEdges: "both",
      repeatCount: 1,
      featureType: "none",
      applicationClass: "alignment",
    }),
    preset("jig_fixture", "organization-template", {
      baseWidth: 180,
      baseDepth: 100,
      baseHeight: 6,
      referenceEdges: "x",
      repeatCount: 3,
      repeatSpacing: 30,
      repeatAxis: "x",
      featureType: "pins",
      applicationClass: "organization",
    }),
  ],
  manufacturing: {
    minimumWallMm: 2,
    minimumFeatureMm: 1.2,
    maximumDimensionsMm: [400, 400, 80],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["pla", "petg", "abs", "asa", "pa"],
    requiresPhysicalValidation: ["industrial-process", "load-rating", "dimensional-fit"],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const width = numberValue(configuration, "baseWidth");
    const depth = numberValue(configuration, "baseDepth");
    const baseHeight = numberValue(configuration, "baseHeight");
    const holes = objectListValue(configuration, "holePositions");
    const features = objectListValue(configuration, "featurePositions");
    const repeatCount = numberValue(configuration, "repeatCount");
    const repeatSpacing = numberValue(configuration, "repeatSpacing");
    const repeatAxis = stringValue(configuration, "repeatAxis");
    if (!Number.isInteger(repeatCount))
      issues.push(issue("count_not_integer", "error", "repeatCount"));
    for (const [index, hole] of holes.entries()) {
      const x = Number(hole.x);
      const y = Number(hole.y);
      const diameter = Number(hole.diameter);
      if (!(diameter >= 1.2 && diameter <= 40))
        issues.push(issue("hole_diameter_invalid", "error", "holePositions", { index }));
      for (let repeat = 0; repeat < repeatCount; repeat += 1) {
        const repeatedX = x + (repeatAxis === "x" ? repeat * repeatSpacing : 0);
        const repeatedY = y + (repeatAxis === "y" ? repeat * repeatSpacing : 0);
        if (
          repeatedX - diameter / 2 < 2 ||
          repeatedY - diameter / 2 < 2 ||
          repeatedX + diameter / 2 > width - 2 ||
          repeatedY + diameter / 2 > depth - 2
        ) {
          issues.push(issue("hole_outside_base", "error", "holePositions", { index }));
          break;
        }
      }
    }
    if (holesOverlap(holes, repeatCount, repeatSpacing, repeatAxis))
      issues.push(issue("holes_overlap", "error", "holePositions"));
    if (stringValue(configuration, "featureType") !== "none") {
      for (const [index, feature] of features.entries()) {
        const x = Number(feature.x);
        const y = Number(feature.y);
        const diameter = Number(feature.diameter);
        const featureWidth = Number(feature.width);
        const featureDepth = Number(feature.height);
        if (
          x - Math.max(diameter, featureWidth) / 2 < 0 ||
          y - Math.max(diameter, featureDepth) / 2 < 0 ||
          x + Math.max(diameter, featureWidth) / 2 > width ||
          y + Math.max(diameter, featureDepth) / 2 > depth
        )
          issues.push(issue("feature_outside_base", "error", "featurePositions", { index }));
      }
    }
    if (baseHeight < 4 && holes.some((hole) => Number(hole.diameter) > 10))
      issues.push(issue("base_too_thin_for_holes", "warning", "baseHeight"));
    if (stringValue(configuration, "applicationClass") === "industrial-process")
      issues.push(
        issue("industrial_application_requires_review", "manual-review", "applicationClass"),
      );
    if (booleanValue(configuration, "loadRatedIntent"))
      issues.push(issue("load_rating_requires_validation", "manual-review", "loadRatedIntent"));
    if (width > 256 || depth > 256)
      issues.push(issue("build_volume_requires_review", "manual-review"));
    return issues;
  },
  buildRecipe(configuration, context) {
    const width = numberValue(configuration, "baseWidth");
    const depth = numberValue(configuration, "baseDepth");
    const baseHeight = numberValue(configuration, "baseHeight");
    const edgeHeight = numberValue(configuration, "referenceEdgeHeight");
    const edgeThickness = numberValue(configuration, "referenceEdgeThickness");
    const repeatCount = numberValue(configuration, "repeatCount");
    const repeatSpacing = numberValue(configuration, "repeatSpacing");
    const repeatAxis = stringValue(configuration, "repeatAxis");
    const holes = repeatedHoles(
      objectListValue(configuration, "holePositions"),
      repeatCount,
      repeatSpacing,
      repeatAxis,
      baseHeight,
    );
    const drilledBase = holes.length
      ? difference(box(width, depth, baseHeight), ...holes)
      : box(width, depth, baseHeight);
    const parts: CadNode[] = [drilledBase];
    const referenceEdges = stringValue(configuration, "referenceEdges");
    if (referenceEdges === "x" || referenceEdges === "both")
      parts.push(box(width, edgeThickness, baseHeight + edgeHeight));
    if (referenceEdges === "y" || referenceEdges === "both")
      parts.push(box(edgeThickness, depth, baseHeight + edgeHeight));
    const featureType = stringValue(configuration, "featureType");
    if (featureType !== "none") {
      parts.push(
        ...objectListValue(configuration, "featurePositions").map((feature) =>
          featureType === "pins"
            ? translate(
                Number(feature.x),
                Number(feature.y),
                baseHeight,
                cylinder(Number(feature.diameter) / 2, edgeHeight),
              )
            : translate(
                Number(feature.x) - Number(feature.width) / 2,
                Number(feature.y) - Number(feature.height) / 2,
                baseHeight,
                box(Number(feature.width), Number(feature.height), edgeHeight),
              ),
        ),
      );
    }
    return makeRecipe(context.title, union(...parts), MAXIMUM_RECIPE_NODES);
  },
};

function repeatedHoles(
  holes: readonly PartBuilderObject[],
  repeatCount: number,
  repeatSpacing: number,
  repeatAxis: string,
  baseHeight: number,
): CadNode[] {
  return holes.flatMap((hole) =>
    Array.from({ length: repeatCount }, (_, repeat) =>
      translate(
        Number(hole.x) + (repeatAxis === "x" ? repeat * repeatSpacing : 0),
        Number(hole.y) + (repeatAxis === "y" ? repeat * repeatSpacing : 0),
        -1,
        cylinder(Number(hole.diameter) / 2, baseHeight + 2),
      ),
    ),
  );
}

function holesOverlap(
  holes: readonly PartBuilderObject[],
  repeatCount: number,
  repeatSpacing: number,
  repeatAxis: string,
): boolean {
  const positions = holes.flatMap((hole) =>
    Array.from({ length: repeatCount }, (_, repeat) => ({
      x: Number(hole.x) + (repeatAxis === "x" ? repeat * repeatSpacing : 0),
      y: Number(hole.y) + (repeatAxis === "y" ? repeat * repeatSpacing : 0),
      radius: Number(hole.diameter) / 2,
    })),
  );
  return positions.some((first, firstIndex) =>
    positions
      .slice(firstIndex + 1)
      .some(
        (second) =>
          Math.hypot(first.x - second.x, first.y - second.y) < first.radius + second.radius + 1,
      ),
  );
}

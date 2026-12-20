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
  cylinder,
  difference,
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

const MAXIMUM_RECIPE_NODES = 180;

export const cableManagementTemplateV1: PartBuilderTemplate = {
  id: "cable-management",
  version: 1,
  category: "organization",
  nameKey: "part_builder.generator.cable_management.name",
  descriptionKey: "part_builder.generator.cable_management.description",
  seoTitleKey: "part_builder.generator.cable_management.seo_title",
  seoDescriptionKey: "part_builder.generator.cable_management.seo_description",
  geometryStrategy: "cad-recipe",
  parameters: [
    numberParameter("cableCount", 4, 1, 16, 1),
    {
      key: "cableDiameters",
      kind: "number-list",
      labelKey: "part_builder.parameter.cableDiameters.label",
      helpKey: "part_builder.parameter.cableDiameters.help",
      defaultValue: [5, 5, 5, 5],
      minItems: 1,
      maxItems: 16,
      itemMin: 1.5,
      itemMax: 30,
    },
    dimensionParameter("cableSpacing", 5, 2, 30, 0.5),
    dimensionParameter("baseDepth", 22, 12, 80, 1),
    dimensionParameter("baseThickness", 2.8, 1.2, 8, 0.2, true),
    dimensionParameter("clipWall", 2.2, 1.2, 6, 0.2, true),
    selectParameter("retention", "open", ["open", "closed"]),
    selectParameter("mounting", "none", ["none", "screw", "adhesive"]),
    selectParameter("orientation", "horizontal", ["horizontal", "vertical"]),
    booleanParameter("roundedEdges", true, true),
  ],
  presets: [
    preset("cable_management", "desk_cables", {
      cableCount: 4,
      cableDiameters: [4, 4, 5, 6],
      cableSpacing: 5,
      mounting: "adhesive",
    }),
    preset("cable_management", "usb_bundle", {
      cableCount: 6,
      cableDiameters: [4, 4, 4, 4, 4, 4],
      cableSpacing: 4,
    }),
    preset("cable_management", "power_cables", {
      cableCount: 3,
      cableDiameters: [8, 8, 10],
      cableSpacing: 7,
      mounting: "screw",
    }),
  ],
  manufacturing: {
    minimumWallMm: 1.2,
    minimumFeatureMm: 1.2,
    maximumDimensionsMm: [320, 100, 100],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["pla", "petg", "abs", "asa", "tpu"],
    requiresPhysicalValidation: ["cable-retention", "adhesive-bond"],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const count = numberValue(configuration, "cableCount");
    const diameters = numberListValue(configuration, "cableDiameters");
    const spacing = numberValue(configuration, "cableSpacing");
    const wall = numberValue(configuration, "clipWall");
    const baseDepth = numberValue(configuration, "baseDepth");
    const mounting = stringValue(configuration, "mounting");
    if (!Number.isInteger(count)) issues.push(issue("count_not_integer", "error", "cableCount"));
    if (diameters.length !== count)
      issues.push(issue("cable_diameter_count_mismatch", "error", "cableDiameters"));
    if (Math.max(...diameters) + wall * 2 > baseDepth * 1.8)
      issues.push(issue("clip_exceeds_base_depth", "error", "baseDepth"));
    if (spacing < wall) issues.push(issue("cable_spacing_too_small", "error", "cableSpacing"));
    if (mounting === "adhesive")
      issues.push(issue("adhesive_bond_not_guaranteed", "warning", "mounting"));
    if (stringValue(configuration, "retention") === "closed")
      issues.push(issue("closed_retention_requires_threading", "warning", "retention"));
    return issues;
  },
  buildRecipe(configuration, context) {
    return cableRecipe(configuration, context, 1);
  },
};

export const cableManagementTemplate: PartBuilderTemplate = {
  ...cableManagementTemplateV1,
  version: 2,
  buildRecipe(configuration, context) {
    return cableRecipe(configuration, context, 2);
  },
};

function cableRecipe(
  configuration: PartBuilderConfiguration,
  context: PartBuilderGeometryContext,
  version: 1 | 2,
) {
  const diameters = numberListValue(configuration, "cableDiameters");
  const spacing = numberValue(configuration, "cableSpacing");
  const baseDepth = numberValue(configuration, "baseDepth");
  const baseThickness = numberValue(configuration, "baseThickness");
  const wall = numberValue(configuration, "clipWall");
  const retention = stringValue(configuration, "retention");
  const mounting = stringValue(configuration, "mounting");
  const orientation = stringValue(configuration, "orientation");
  const rounded = booleanValue(configuration, "roundedEdges");
  const cellWidths = diameters.map((diameter) => diameter + wall * 2);
  const totalWidth =
    cellWidths.reduce((sum, width) => sum + width, 0) + spacing * (diameters.length + 1);
  const base = box(totalWidth, baseDepth, baseThickness);
  let cursor = spacing;
  const clips: CadNode[] = diameters.map((diameter, index) => {
    const radius = diameter / 2;
    const outerRadius = radius + wall;
    const center = cursor + outerRadius;
    cursor += cellWidths[index]! + spacing;
    const ring = difference(
      cylinder(outerRadius, baseDepth),
      translate(0, 0, -0.5, cylinder(radius, baseDepth + 1)),
      ...(retention === "open"
        ? [
            translate(
              -radius * 0.45,
              version === 1 ? -outerRadius - 1 : 0,
              -0.5,
              box(radius * 0.9, outerRadius * 2 + 2, baseDepth + 1),
            ),
          ]
        : []),
    );
    // The slot opens through the crown only. A positive overlap joins the lower arc
    // to the base while leaving the cable bore above it.
    const overlap = version === 1 ? 0 : Math.min(wall / 2, baseThickness / 2);
    return translate(
      center,
      baseDepth,
      baseThickness + outerRadius - overlap,
      rotate(90, 0, 0, ring),
    );
  });
  let body: CadNode = union(base, ...clips);
  if (mounting === "screw") {
    body = difference(
      body,
      translate(spacing / 2, baseDepth / 2, -0.5, cylinder(1.8, baseThickness + 1)),
      translate(totalWidth - spacing / 2, baseDepth / 2, -0.5, cylinder(1.8, baseThickness + 1)),
    );
  }
  if (mounting === "adhesive") {
    body = union(body, translate(0, 2, -0.5, box(totalWidth, baseDepth - 4, 0.5)));
  }
  if (rounded) {
    const edgeRadius = Math.min(1.2, baseThickness / 2);
    body = union(
      body,
      translate(edgeRadius, edgeRadius, 0, cylinder(edgeRadius, baseThickness)),
      translate(totalWidth - edgeRadius, edgeRadius, 0, cylinder(edgeRadius, baseThickness)),
    );
  }
  const root =
    orientation === "vertical" ? translate(0, baseThickness, 0, rotate(90, 0, 0, body)) : body;
  return makeRecipe(context.title, root, MAXIMUM_RECIPE_NODES);
}

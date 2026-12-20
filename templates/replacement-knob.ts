import type { CadNode } from "../cad";

import type { PartBuilderTemplate, PartBuilderValidationIssue } from "../contracts";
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
  selectParameter,
  stringValue,
  translate,
  union,
} from "../template-helpers";

const MAXIMUM_RECIPE_NODES = 120;

export const replacementKnobTemplate: PartBuilderTemplate = {
  id: "replacement-knob",
  version: 1,
  category: "replacement-parts",
  nameKey: "part_builder.generator.replacement_knob.name",
  descriptionKey: "part_builder.generator.replacement_knob.description",
  seoTitleKey: "part_builder.generator.replacement_knob.seo_title",
  seoDescriptionKey: "part_builder.generator.replacement_knob.seo_description",
  geometryStrategy: "cad-recipe",
  parameters: [
    dimensionParameter("knobDiameter", 36, 16, 100, 0.5),
    dimensionParameter("knobHeight", 30, 12, 80, 0.5),
    dimensionParameter("shaftDiameter", 6, 2, 30, 0.1),
    dimensionParameter("shaftInsertionDepth", 18, 4, 60, 0.5),
    selectParameter("shaftProfile", "round", ["round", "d-shaft", "hex"]),
    numberParameter("fitTolerance", 0.2, -0.4, 0.8, 0.05, "count", true),
    selectParameter("gripPattern", "ribs", ["smooth", "ribs", "coarse-ribs"]),
    booleanParameter("indicatorMark", true),
    selectParameter("decorativeStyle", "cylindrical", ["cylindrical", "tapered", "domed"]),
    booleanParameter("safetyCriticalUse", false, true),
  ],
  presets: [
    preset("replacement_knob", "small_round", {
      knobDiameter: 28,
      knobHeight: 24,
      shaftDiameter: 6,
      shaftProfile: "round",
    }),
    preset("replacement_knob", "d_shaft_control", {
      knobDiameter: 36,
      knobHeight: 30,
      shaftDiameter: 6,
      shaftProfile: "d-shaft",
      indicatorMark: true,
    }),
    preset("replacement_knob", "large_grip", {
      knobDiameter: 55,
      knobHeight: 38,
      shaftDiameter: 8,
      gripPattern: "coarse-ribs",
    }),
  ],
  manufacturing: {
    minimumWallMm: 1.5,
    minimumFeatureMm: 1.2,
    maximumDimensionsMm: [100, 100, 80],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["pla", "petg", "abs", "asa"],
    requiresPhysicalValidation: ["shaft-fit", "torque-capacity", "temperature-suitability"],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const diameter = numberValue(configuration, "knobDiameter");
    const height = numberValue(configuration, "knobHeight");
    const shaft = numberValue(configuration, "shaftDiameter");
    const insertion = numberValue(configuration, "shaftInsertionDepth");
    const tolerance = numberValue(configuration, "fitTolerance");
    const effectiveHole = shaft + tolerance * 2;
    if (insertion >= height - 2)
      issues.push(issue("shaft_insertion_breaks_top", "error", "shaftInsertionDepth"));
    if (effectiveHole <= 0) issues.push(issue("shaft_hole_not_positive", "error", "fitTolerance"));
    if ((diameter - effectiveHole) / 2 < 3)
      issues.push(issue("knob_wall_too_thin", "error", "knobDiameter"));
    if (Math.abs(tolerance) > 0.45)
      issues.push(issue("unusual_fit_tolerance", "warning", "fitTolerance"));
    if (booleanValue(configuration, "safetyCriticalUse"))
      issues.push(
        issue("safety_critical_knob_requires_review", "manual-review", "safetyCriticalUse"),
      );
    return issues;
  },
  buildRecipe(configuration, context) {
    const diameter = numberValue(configuration, "knobDiameter");
    const height = numberValue(configuration, "knobHeight");
    const shaft = numberValue(configuration, "shaftDiameter");
    const insertion = numberValue(configuration, "shaftInsertionDepth");
    const profile = stringValue(configuration, "shaftProfile");
    const tolerance = numberValue(configuration, "fitTolerance");
    const grip = stringValue(configuration, "gripPattern");
    const indicator = booleanValue(configuration, "indicatorMark");
    const style = stringValue(configuration, "decorativeStyle");
    const radius = diameter / 2;
    const effectiveShaftRadius = shaft / 2 + tolerance;
    const outer = knobOuter(radius, height, style);
    const withGrip = grip === "smooth" ? outer : union(outer, gripRibs(radius, height, grip));
    const cuts: CadNode[] = [
      translate(0, 0, -0.5, shaftOpening(profile, effectiveShaftRadius, insertion + 0.5)),
    ];
    if (indicator) {
      cuts.push(translate(0, -0.65, height - 0.8, box(radius * 0.72, 1.3, 1.2)));
    }
    return makeRecipe(context.title, difference(withGrip, ...cuts), MAXIMUM_RECIPE_NODES);
  },
};

function knobOuter(radius: number, height: number, style: string): CadNode {
  if (style === "tapered") return cylinder(radius * 0.86, height, radius);
  if (style === "domed") {
    return union(
      cylinder(radius, height * 0.72, radius * 0.92),
      translate(0, 0, height * 0.72, cylinder(radius * 0.92, height * 0.28, radius * 0.55)),
    );
  }
  return cylinder(radius, height);
}

function gripRibs(radius: number, height: number, grip: string): CadNode {
  const count = grip === "coarse-ribs" ? 12 : 20;
  const width = grip === "coarse-ribs" ? 2.4 : 1.4;
  return {
    op: "circular_pattern",
    count,
    child: translate(
      radius - width * 0.35,
      -width / 2,
      height * 0.13,
      box(width, width, height * 0.72),
    ),
  };
}

function shaftOpening(profile: string, radius: number, height: number): CadNode {
  if (profile === "round") return cylinder(radius, height);
  if (profile === "hex") {
    return {
      op: "extrude",
      profile: regularPolygon(radius, 6),
      height,
    };
  }
  return {
    op: "extrude",
    profile: dProfile(radius),
    height,
  };
}

function regularPolygon(radius: number, sides: number): [number, number][] {
  return Array.from({ length: sides }, (_, index) => {
    const angle = (index / sides) * Math.PI * 2;
    return [
      Number((Math.cos(angle) * radius).toFixed(6)),
      Number((Math.sin(angle) * radius).toFixed(6)),
    ];
  });
}

function dProfile(radius: number): [number, number][] {
  const flatX = radius * 0.48;
  const points: [number, number][] = [[flatX, -Math.sqrt(radius ** 2 - flatX ** 2)]];
  for (let index = 1; index <= 14; index += 1) {
    const angle =
      -Math.acos(flatX / radius) - ((Math.PI * 2 - 2 * Math.acos(flatX / radius)) * index) / 14;
    points.push([
      Number((Math.cos(angle) * radius).toFixed(6)),
      Number((Math.sin(angle) * radius).toFixed(6)),
    ]);
  }
  points.push([flatX, Math.sqrt(radius ** 2 - flatX ** 2)]);
  return points;
}

import type { CadNode } from "../cad";

import type { PartBuilderTemplate, PartBuilderValidationIssue } from "../contracts";
import {
  cylinder,
  difference,
  dimensionParameter,
  issue,
  makeRecipe,
  numberValue,
  preset,
  selectParameter,
  stringValue,
  translate,
  union,
} from "../template-helpers";

const MAXIMUM_RECIPE_NODES = 90;

export const adapterConnectorTemplate: PartBuilderTemplate = {
  id: "adapter-connector",
  version: 1,
  category: "workshop",
  nameKey: "part_builder.generator.adapter_connector.name",
  descriptionKey: "part_builder.generator.adapter_connector.description",
  seoTitleKey: "part_builder.generator.adapter_connector.seo_title",
  seoDescriptionKey: "part_builder.generator.adapter_connector.seo_description",
  geometryStrategy: "cad-recipe",
  parameters: [
    dimensionParameter("inputDiameter", 32, 6, 200, 0.1),
    dimensionParameter("outputDiameter", 40, 6, 200, 0.1),
    selectParameter("diameterReference", "inner", ["inner", "outer"]),
    dimensionParameter("length", 70, 18, 300, 1),
    dimensionParameter("wall", 2.4, 1.2, 8, 0.2, true),
    selectParameter("transition", "tapered", ["tapered", "straight"]),
    dimensionParameter("insertionDepth", 15, 4, 60, 1),
    dimensionParameter("fitTolerance", 0.3, 0, 1.5, 0.05, true),
    selectParameter("retentionFeature", "none", ["none", "bead"], true),
  ],
  presets: [
    preset("adapter_connector", "workshop-vacuum", {
      inputDiameter: 32,
      outputDiameter: 40,
      diameterReference: "inner",
      length: 70,
      transition: "tapered",
      insertionDepth: 15,
    }),
    preset("adapter_connector", "equal-coupler", {
      inputDiameter: 30,
      outputDiameter: 30,
      diameterReference: "inner",
      length: 55,
      transition: "straight",
      insertionDepth: 15,
    }),
    preset("adapter_connector", "organization-fitting", {
      inputDiameter: 20,
      outputDiameter: 25,
      diameterReference: "outer",
      length: 45,
      transition: "tapered",
      insertionDepth: 10,
    }),
  ],
  manufacturing: {
    minimumWallMm: 1.2,
    minimumFeatureMm: 1.2,
    maximumDimensionsMm: [216, 216, 300],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["petg", "abs", "asa", "pla", "tpu"],
    requiresPhysicalValidation: ["fit-tolerance", "retention-feature"],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const inputDiameter = numberValue(configuration, "inputDiameter");
    const outputDiameter = numberValue(configuration, "outputDiameter");
    const reference = stringValue(configuration, "diameterReference");
    const length = numberValue(configuration, "length");
    const wall = numberValue(configuration, "wall");
    const insertionDepth = numberValue(configuration, "insertionDepth");
    const tolerance = numberValue(configuration, "fitTolerance");
    const transition = stringValue(configuration, "transition");
    const retentionFeature = stringValue(configuration, "retentionFeature");
    const inputInner =
      reference === "inner" ? inputDiameter + tolerance : inputDiameter - wall * 2 + tolerance;
    const outputInner =
      reference === "inner" ? outputDiameter + tolerance : outputDiameter - wall * 2 + tolerance;

    if (inputInner <= 0 || outputInner <= 0)
      issues.push(issue("diameter_leaves_no_bore", "error", "wall"));
    if (length <= insertionDepth * 2 + 4)
      issues.push(issue("transition_length_too_short", "error", "length"));
    const ratio = Math.max(inputDiameter, outputDiameter) / Math.min(inputDiameter, outputDiameter);
    if (ratio > 3) issues.push(issue("diameter_ratio_requires_review", "manual-review"));
    if (transition === "straight" && Math.abs(inputDiameter - outputDiameter) > wall * 4)
      issues.push(issue("abrupt_transition", "warning", "transition"));
    if (tolerance < 0.2) issues.push(issue("fit_tolerance_tight", "manual-review", "fitTolerance"));
    if (retentionFeature !== "none")
      issues.push(issue("retention_requires_validation", "manual-review", "retentionFeature"));
    if (Math.max(inputDiameter, outputDiameter) + wall * 2 > 256 || length > 256)
      issues.push(issue("build_volume_requires_review", "manual-review"));
    return issues;
  },
  buildRecipe(configuration, context) {
    const inputDiameter = numberValue(configuration, "inputDiameter");
    const outputDiameter = numberValue(configuration, "outputDiameter");
    const reference = stringValue(configuration, "diameterReference");
    const length = numberValue(configuration, "length");
    const wall = numberValue(configuration, "wall");
    const insertionDepth = numberValue(configuration, "insertionDepth");
    const tolerance = numberValue(configuration, "fitTolerance");
    const transition = stringValue(configuration, "transition");
    const retentionFeature = stringValue(configuration, "retentionFeature");

    const inputInner =
      reference === "inner" ? inputDiameter + tolerance : inputDiameter - wall * 2 + tolerance;
    const outputInner =
      reference === "inner" ? outputDiameter + tolerance : outputDiameter - wall * 2 + tolerance;
    const inputOuter = reference === "inner" ? inputInner + wall * 2 : inputDiameter;
    const outputOuter = reference === "inner" ? outputInner + wall * 2 : outputDiameter;
    const transitionLength = length - insertionDepth * 2;
    const outer = makeProfile(
      inputOuter / 2,
      outputOuter / 2,
      insertionDepth,
      transitionLength,
      transition,
    );
    const bore = translate(
      0,
      0,
      -1,
      makeProfile(
        inputInner / 2,
        outputInner / 2,
        insertionDepth + 1,
        transitionLength,
        transition,
      ),
    );
    const tube = difference(outer, bore);
    const root =
      retentionFeature === "bead"
        ? union(
            tube,
            difference(
              translate(0, 0, 2, cylinder(inputOuter / 2 + 1.2, 2)),
              translate(0, 0, 1, cylinder(inputOuter / 2, 4)),
            ),
            difference(
              translate(0, 0, length - 4, cylinder(outputOuter / 2 + 1.2, 2)),
              translate(0, 0, length - 5, cylinder(outputOuter / 2, 4)),
            ),
          )
        : tube;
    return makeRecipe(context.title, root, MAXIMUM_RECIPE_NODES);
  },
};

function makeProfile(
  inputRadius: number,
  outputRadius: number,
  insertionDepth: number,
  transitionLength: number,
  transition: string,
): CadNode {
  const first = cylinder(inputRadius, insertionDepth);
  const middle =
    transition === "tapered"
      ? cylinder(inputRadius, transitionLength, outputRadius)
      : union(
          cylinder(inputRadius, transitionLength / 2),
          translate(0, 0, transitionLength / 2, cylinder(outputRadius, transitionLength / 2)),
        );
  const last = cylinder(outputRadius, insertionDepth);
  return union(
    first,
    translate(0, 0, insertionDepth, middle),
    translate(0, 0, insertionDepth + transitionLength, last),
  );
}

import type { CadNode } from "../cad";

import {
  partBuilderGeometryExpectationMeasurement,
  partBuilderGeometryExpectationSchema,
  type PartBuilderConfiguration,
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
  preset,
  roundedRectanglePrism,
  rotate,
  selectParameter,
  stringValue,
  translate,
  union,
} from "../template-helpers";

const MAXIMUM_RECIPE_NODES = 90;

export const nameplateSignTemplateV1: PartBuilderTemplate = {
  id: "nameplate-sign",
  version: 1,
  category: "personalization",
  nameKey: "part_builder.generator.nameplate_sign.name",
  descriptionKey: "part_builder.generator.nameplate_sign.description",
  seoTitleKey: "part_builder.generator.nameplate_sign.seo_title",
  seoDescriptionKey: "part_builder.generator.nameplate_sign.seo_description",
  geometryStrategy: "cad-recipe",
  parameters: [
    {
      key: "text",
      kind: "text",
      labelKey: "part_builder.parameter.text.label",
      helpKey: "part_builder.parameter.text.help",
      defaultValue: "",
      minLength: 0,
      maxLength: 40,
      allowedPattern: "^[\\p{L}\\p{N} .,'&+\\-!?/()]*$",
    },
    selectParameter("font", "sans", ["sans", "serif"]),
    selectParameter("textAlignment", "center", ["left", "center", "right"]),
    dimensionParameter("textSize", 16, 6, 48, 0.5),
    dimensionParameter("width", 140, 60, 360, 1),
    dimensionParameter("height", 45, 24, 180, 1),
    dimensionParameter("thickness", 3, 1.6, 12, 0.2, true),
    selectParameter("letteringStyle", "raised", ["raised", "recessed"]),
    dimensionParameter("letterDepth", 1.2, 0.6, 4, 0.2, true),
    selectParameter("backgroundShape", "rounded", ["rectangle", "rounded", "capsule"]),
    dimensionParameter("cornerRadius", 5, 0.5, 30, 0.5, true),
    selectParameter("mounting", "none", ["none", "wall-holes", "desktop-stand", "adhesive"]),
    booleanParameter("multipleColours", false, true),
  ],
  presets: [
    preset("nameplate_sign", "desk", {
      width: 160,
      height: 48,
      textSize: 18,
      backgroundShape: "rounded",
      mounting: "desktop-stand",
      letteringStyle: "raised",
    }),
    preset("nameplate_sign", "door", {
      width: 180,
      height: 55,
      textSize: 20,
      backgroundShape: "rounded",
      mounting: "wall-holes",
      letteringStyle: "raised",
    }),
    preset("nameplate_sign", "label", {
      width: 100,
      height: 30,
      textSize: 12,
      backgroundShape: "capsule",
      mounting: "adhesive",
      letteringStyle: "recessed",
    }),
  ],
  manufacturing: {
    minimumWallMm: 1.2,
    minimumFeatureMm: 0.8,
    maximumDimensionsMm: [360, 180, 60],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["pla", "petg", "abs", "asa"],
    requiresPhysicalValidation: ["multi-colour-registration", "desktop-stand-stability"],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const text = stringValue(configuration, "text");
    const textSize = numberValue(configuration, "textSize");
    const width = numberValue(configuration, "width");
    const height = numberValue(configuration, "height");
    const thickness = numberValue(configuration, "thickness");
    const letterDepth = numberValue(configuration, "letterDepth");
    const shape = stringValue(configuration, "backgroundShape");
    const radius = numberValue(configuration, "cornerRadius");
    const mounting = stringValue(configuration, "mounting");

    const estimatedTextWidth = text.length * textSize * 0.68;
    if (estimatedTextWidth > width - 12) issues.push(issue("text_does_not_fit", "error", "text"));
    if (textSize > height * 0.72)
      issues.push(issue("text_height_does_not_fit", "error", "textSize"));
    if (letterDepth >= thickness && stringValue(configuration, "letteringStyle") === "recessed")
      issues.push(issue("recess_too_deep", "error", "letterDepth"));
    if (shape === "rounded" && radius > Math.min(width, height) / 3)
      issues.push(issue("corner_radius_too_large", "error", "cornerRadius"));
    if (mounting === "wall-holes" && height < 30)
      issues.push(issue("mounting_holes_need_height", "error", "mounting"));
    if (mounting === "desktop-stand")
      issues.push(issue("stand_stability_requires_validation", "manual-review", "mounting"));
    if (booleanValue(configuration, "multipleColours"))
      issues.push(issue("multiple_colours_require_capability", "manual-review", "multipleColours"));
    if (text && textSize < 8) issues.push(issue("thin_text_strokes", "warning", "textSize"));
    return issues;
  },
  buildRecipe(configuration, context) {
    const text = stringValue(configuration, "text");
    const font = stringValue(configuration, "font");
    const alignment = stringValue(configuration, "textAlignment") as "left" | "center" | "right";
    const textSize = numberValue(configuration, "textSize");
    const width = numberValue(configuration, "width");
    const height = numberValue(configuration, "height");
    const thickness = numberValue(configuration, "thickness");
    const letteringStyle = stringValue(configuration, "letteringStyle");
    const letterDepth = numberValue(configuration, "letterDepth");
    const shape = stringValue(configuration, "backgroundShape");
    const requestedRadius = numberValue(configuration, "cornerRadius");
    const mounting = stringValue(configuration, "mounting");
    const radius =
      shape === "rectangle"
        ? 0
        : shape === "capsule"
          ? Math.min(width, height) / 2
          : requestedRadius;
    let plate: CadNode = roundedRectanglePrism(width, height, thickness, radius);
    if (mounting === "wall-holes") {
      plate = difference(
        plate,
        translate(9, height / 2, -1, cylinder(2.2, thickness + 2)),
        translate(width - 9, height / 2, -1, cylinder(2.2, thickness + 2)),
      );
    }
    const x = alignment === "left" ? 8 : alignment === "right" ? width - 8 : width / 2;
    const lettering: CadNode | undefined = text
      ? {
          op: "text",
          text,
          size: textSize,
          height: letterDepth,
          font: font === "serif" ? "serif" : "sans",
          halign: alignment,
        }
      : undefined;
    const signedPlate = !lettering
      ? plate
      : letteringStyle === "raised"
        ? union(plate, translate(x, height / 2, thickness, lettering))
        : difference(plate, translate(x, height / 2, thickness - letterDepth, lettering));
    const root =
      mounting === "desktop-stand"
        ? union(box(width, 34, 3), translate(0, 20 + thickness, 0, rotate(90, 0, 0, signedPlate)))
        : signedPlate;
    return makeRecipe(context.title, root, MAXIMUM_RECIPE_NODES);
  },
};

export const nameplateSignTemplate: PartBuilderTemplate = {
  ...nameplateSignTemplateV1,
  version: 2,
  parameters: nameplateSignTemplateV1.parameters.map((parameter) =>
    parameter.key === "letteringStyle" && parameter.kind === "select"
      ? { ...parameter, defaultValue: "recessed" }
      : parameter,
  ),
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
      toleranceMm: 0.02,
    },
    evaluate(configuration) {
      const thickness = numberValue(configuration, "thickness");
      const depth = numberValue(configuration, "letterDepth");
      const height = numberValue(configuration, "height");
      const raised =
        stringValue(configuration, "letteringStyle") === "raised" &&
        stringValue(configuration, "text").trim().length > 0;
      const stand = stringValue(configuration, "mounting") === "desktop-stand";
      return {
        boundsMm: {
          min: { x: 0, y: 0, z: 0 },
          max: {
            x: numberValue(configuration, "width"),
            y: stand ? 34 : height,
            z: stand ? height : thickness + (raised ? depth : 0),
          },
        },
        components: 1,
      };
    },
  },
  validate(configuration) {
    const issues = [...nameplateSignTemplateV1.validate(configuration)];
    const text = stringValue(configuration, "text");
    const width = numberValue(configuration, "width");
    const textSize = numberValue(configuration, "textSize");
    const maximumWidth = width - 16;
    // The pinned Liberation fonts use proportional glyphs. An average width
    // undercounted wide letters and allowed raised geometry outside the plate.
    if (
      text.length * textSize * 1.1 > maximumWidth &&
      !issues.some(({ code }) => code === "text_does_not_fit")
    ) {
      issues.push(issue("text_does_not_fit", "error", "text"));
    }
    return issues;
  },
};

/** A single flat plate, with lettering cut into a continuous base. */
export function isProductionNameplate(configuration: PartBuilderConfiguration): boolean {
  const {
    text,
    textSize,
    font,
    textAlignment,
    width,
    height,
    thickness,
    letterDepth,
    letteringStyle,
    backgroundShape,
    cornerRadius,
    mounting,
    multipleColours,
  } = configuration;
  const within = (value: unknown, min: number, max: number): value is number =>
    typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
  return (
    typeof text === "string" &&
    /^[A-Z0-9][A-Z0-9 -]{0,7}$/u.test(text) &&
    font === "sans" &&
    textAlignment === "center" &&
    textSize === 16 &&
    within(width, 140, 200) &&
    within(height, 45, 65) &&
    thickness === 3 &&
    letteringStyle === "recessed" &&
    letterDepth === 1.2 &&
    backgroundShape === "rounded" &&
    cornerRadius === 5 &&
    mounting === "none" &&
    multipleColours === false &&
    nameplateSignTemplate.validate(configuration).length === 0
  );
}

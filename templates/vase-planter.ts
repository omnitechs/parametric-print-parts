import type { CadNode } from "../cad";

import {
  partBuilderGeometryExpectationMeasurement,
  partBuilderGeometryExpectationSchema,
  type PartBuilderTemplate,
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
  numberParameter,
  numberValue,
  preset,
  rotate,
  selectParameter,
  stringValue,
  translate,
  union,
} from "../template-helpers";

const MAXIMUM_RECIPE_NODES = 120;

export const vasePlanterTemplateV1: PartBuilderTemplate = {
  id: "vase-planter",
  version: 1,
  category: "home-garden",
  nameKey: "part_builder.generator.vase_planter.name",
  descriptionKey: "part_builder.generator.vase_planter.description",
  seoTitleKey: "part_builder.generator.vase_planter.seo_title",
  seoDescriptionKey: "part_builder.generator.vase_planter.seo_description",
  geometryStrategy: "cad-recipe",
  parameters: [
    dimensionParameter("height", 150, 45, 360, 1),
    dimensionParameter("topDiameter", 110, 40, 260, 1),
    dimensionParameter("bottomDiameter", 85, 35, 260, 1),
    dimensionParameter("wall", 2.4, 1.2, 8, 0.2, true),
    selectParameter("profile", "linear", ["linear", "bulb", "hourglass"]),
    numberParameter("twistAngle", 35, -180, 180, 1, "degrees", true),
    numberParameter("ribCount", 12, 3, 24, 1, "count", true),
    dimensionParameter("ribDepth", 1.2, 0.4, 4, 0.2, true),
    selectParameter("surfacePattern", "ribbed", ["smooth", "ribbed"]),
    selectParameter("productType", "planter", ["planter", "decorative-vase"]),
    booleanParameter("drainage", true),
    booleanParameter("watertightIntent", false, true),
  ],
  presets: [
    preset("vase_planter", "planter", {
      height: 150,
      topDiameter: 110,
      bottomDiameter: 85,
      profile: "linear",
      surfacePattern: "ribbed",
      ribCount: 12,
      twistAngle: 35,
      drainage: true,
      productType: "planter",
    }),
    preset("vase_planter", "decorative-vase", {
      height: 220,
      topDiameter: 90,
      bottomDiameter: 100,
      profile: "hourglass",
      surfacePattern: "ribbed",
      ribCount: 18,
      twistAngle: 60,
      drainage: false,
      productType: "decorative-vase",
    }),
  ],
  manufacturing: {
    minimumWallMm: 1.2,
    minimumFeatureMm: 0.8,
    maximumDimensionsMm: [260, 260, 360],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["pla", "petg", "abs", "asa"],
    requiresPhysicalValidation: ["watertight-process", "outdoor-weathering"],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const height = numberValue(configuration, "height");
    const topDiameter = numberValue(configuration, "topDiameter");
    const bottomDiameter = numberValue(configuration, "bottomDiameter");
    const wall = numberValue(configuration, "wall");
    const ribCount = numberValue(configuration, "ribCount");
    const ribDepth = numberValue(configuration, "ribDepth");
    const drainage = booleanValue(configuration, "drainage");
    const productType = stringValue(configuration, "productType");
    if (!Number.isInteger(ribCount)) issues.push(issue("count_not_integer", "error", "ribCount"));
    if (wall * 2 >= Math.min(topDiameter, bottomDiameter))
      issues.push(issue("wall_consumes_interior", "error", "wall"));
    if (wall >= height / 3) issues.push(issue("wall_too_large_for_height", "error", "wall"));
    if (ribDepth > wall * 1.5)
      issues.push(issue("rib_depth_requires_review", "warning", "ribDepth"));
    if (productType === "decorative-vase" && drainage)
      issues.push(issue("vase_drainage_selected", "warning", "drainage"));
    if (booleanValue(configuration, "watertightIntent"))
      issues.push(
        issue("watertight_process_requires_validation", "manual-review", "watertightIntent"),
      );
    if (height > 256 || Math.max(topDiameter, bottomDiameter) + ribDepth * 2 > 256)
      issues.push(issue("build_volume_requires_review", "manual-review"));
    return issues;
  },
  buildRecipe(configuration, context) {
    return vesselRecipe(configuration, context, 1);
  },
};
export const vasePlanterTemplateV2: PartBuilderTemplate = {
  ...vasePlanterTemplateV1,
  version: 2,
  buildRecipe(configuration, context) {
    return vesselRecipe(configuration, context, 2);
  },
};
function vesselRecipe(
  configuration: PartBuilderConfiguration,
  context: PartBuilderGeometryContext,
  version: 1 | 2,
) {
  const height = numberValue(configuration, "height");
  const topRadius = numberValue(configuration, "topDiameter") / 2;
  const bottomRadius = numberValue(configuration, "bottomDiameter") / 2;
  const wall = numberValue(configuration, "wall");
  const profile = stringValue(configuration, "profile");
  const surfacePattern = stringValue(configuration, "surfacePattern");
  const ribCount = numberValue(configuration, "ribCount");
  const ribDepth = numberValue(configuration, "ribDepth");
  const twistAngle = numberValue(configuration, "twistAngle");
  const drainage = booleanValue(configuration, "drainage");

  const outerProfile = vesselProfile(bottomRadius, topRadius, height, profile);
  const innerProfile = vesselProfile(bottomRadius - wall, topRadius - wall, height, profile, wall);
  const outer: CadNode = { op: "revolve", profile: outerProfile };
  const inner: CadNode = { op: "revolve", profile: innerProfile };
  const cuts: CadNode[] = [inner];
  if (drainage) {
    cuts.push(cylinder(Math.min(5, bottomRadius / 6), wall + 2));
    if (bottomRadius >= 38) {
      cuts.push(
        ...[0, 90, 180, 270].map((angle) => {
          const radians = (angle * Math.PI) / 180;
          return translate(
            Math.cos(radians) * bottomRadius * 0.45,
            Math.sin(radians) * bottomRadius * 0.45,
            -1,
            cylinder(3, wall + 2),
          );
        }),
      );
    }
  }
  if (version === 2 && surfacePattern === "ribbed") {
    const ribs = profileRibs(outerProfile, height, ribDepth, ribCount, twistAngle);
    // Trim tilted rib ends at the base and rim, then hollow the combined body.
    const extent = Math.max(...outerProfile.map(([radius]) => radius)) + ribDepth + 1;
    const clipped: CadNode = {
      op: "intersection",
      children: [ribs, translate(-extent, -extent, 0, box(extent * 2, extent * 2, height))],
    };
    return makeRecipe(
      context.title,
      difference(union(outer, clipped), ...cuts),
      MAXIMUM_RECIPE_NODES,
    );
  }
  const shell = difference(outer, ...cuts);
  const root =
    surfacePattern === "ribbed"
      ? union(
          shell,
          ...twistedRibs(bottomRadius, topRadius, height, ribDepth, ribCount, twistAngle),
        )
      : shell;
  return makeRecipe(context.title, root, MAXIMUM_RECIPE_NODES);
}

function profileRibs(
  profile: [number, number][],
  height: number,
  depth: number,
  count: number,
  twist: number,
): CadNode {
  const segments: CadNode[] = [];
  // The rib is decorative. Eight facets bound native processing cost at all rib counts.
  const crossSection: [number, number][] = Array.from({ length: 8 }, (_, index) => {
    const angle = (Math.PI * index) / 4;
    return [depth * Math.cos(angle), depth * Math.sin(angle)];
  });
  // Each station lies on the same axial profile used by the revolved vessel.
  const point = (radius: number, z: number) => {
    const angle = (((twist * Math.PI) / 180) * z) / height;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle), z };
  };
  for (let i = 1; i < profile.length - 2; i++) {
    const [r0, z0] = profile[i]!;
    const [r1, z1] = profile[i + 1]!;
    const divisions = Math.max(1, Math.ceil((12 * (z1 - z0)) / height));
    let start = point(r0, z0);
    for (let j = 1; j <= divisions; j++) {
      const fraction = j / divisions;
      const end = point(r0 + (r1 - r0) * fraction, z0 + (z1 - z0) * fraction);
      const dx = end.x - start.x,
        dy = end.y - start.y,
        dz = end.z - start.z;
      const tilt = (Math.atan2(Math.hypot(dx, dy), dz) * 180) / Math.PI;
      const azimuth = (Math.atan2(dy, dx) * 180) / Math.PI;
      segments.push(
        translate(
          start.x,
          start.y,
          start.z,
          rotate(0, tilt, azimuth, {
            op: "extrude",
            profile: crossSection,
            height: Math.hypot(dx, dy, dz),
          }),
        ),
      );
      start = end;
    }
  }
  return { op: "circular_pattern", count, child: union(...segments) };
}

function vesselProfile(
  bottomRadius: number,
  topRadius: number,
  height: number,
  profile: string,
  bottomOffset = 0,
): [number, number][] {
  const start = bottomOffset;
  const mid =
    profile === "bulb"
      ? Math.max(bottomRadius, topRadius) * 1.12
      : profile === "hourglass"
        ? Math.min(bottomRadius, topRadius) * 0.72
        : (bottomRadius + topRadius) / 2;
  return [
    [0, start],
    [bottomRadius, start],
    [bottomRadius, height * 0.08],
    [mid, height * 0.5],
    [topRadius, height],
    [0, height],
  ];
}

function twistedRibs(
  bottomRadius: number,
  topRadius: number,
  height: number,
  depth: number,
  count: number,
  twistAngle: number,
): CadNode[] {
  const segments = 8;
  const segmentHeight = height / segments + 0.35;
  return Array.from({ length: segments }, (_, index) => {
    const progress = (index + 0.5) / segments;
    const radius = bottomRadius + (topRadius - bottomRadius) * progress + depth / 2;
    const phase = twistAngle * progress;
    const segmentCenter = index * (height / segments) + height / segments / 2;
    const rib = translate(
      radius,
      0,
      segmentCenter,
      box(depth, Math.max(depth * 0.8, 0.7), segmentHeight, true),
    );
    return rotate(0, 0, phase, {
      op: "circular_pattern",
      count,
      child: rib,
    });
  });
}

export const vasePlanterTemplate: PartBuilderTemplate = {
  ...vasePlanterTemplateV2,
  version: 3,
  parameters: vasePlanterTemplateV2.parameters.map((parameter) => {
    if (["twistAngle", "ribCount", "ribDepth", "surfacePattern"].includes(parameter.key))
      parameter = { ...parameter, visibleWhen: { parameter: "surfacePattern", equals: "ribbed" } };
    if (parameter.kind === "select" && parameter.key === "surfacePattern")
      return {
        ...parameter,
        defaultValue: "smooth",
        options: parameter.options.filter((option) => option.value === "smooth"),
      };
    if (parameter.kind === "select" && parameter.key === "productType")
      return { ...parameter, defaultValue: "decorative-vase" };
    if (parameter.kind === "boolean" && parameter.key === "drainage")
      return { ...parameter, defaultValue: false };
    return parameter;
  }),
  presets: vasePlanterTemplateV2.presets.map((entry) => ({
    ...entry,
    values: {
      ...entry.values,
      surfacePattern: "smooth",
      ...(entry.id === "decorative-vase"
        ? { height: 150, topDiameter: 110, bottomDiameter: 85, profile: "linear" }
        : {}),
    },
  })),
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
      const height = numberValue(configuration, "height");
      const radii = vesselProfile(
        numberValue(configuration, "bottomDiameter") / 2,
        numberValue(configuration, "topDiameter") / 2,
        height,
        stringValue(configuration, "profile"),
      );
      const radius = Math.max(...radii.map(([r]) => r));
      return {
        boundsMm: {
          min: { x: -radius, y: -radius, z: 0 },
          max: { x: radius, y: radius, z: height },
        },
        components: 1,
      };
    },
  },
};

export function isProductionDryVase(configuration: PartBuilderConfiguration): boolean {
  const {
    height,
    topDiameter,
    bottomDiameter,
    wall,
    profile,
    surfacePattern,
    productType,
    drainage,
    watertightIntent,
  } = configuration;
  const within = (value: unknown, min: number, max: number): value is number =>
    typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
  return (
    productType === "decorative-vase" &&
    drainage === false &&
    watertightIntent === false &&
    wall === 2.4 &&
    profile === "linear" &&
    surfacePattern === "smooth" &&
    within(height, 120, 160) &&
    within(topDiameter, 75, 110) &&
    within(bottomDiameter, 75, 110) &&
    Math.abs(topDiameter - bottomDiameter) <= 30
  );
}

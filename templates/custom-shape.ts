import type { CadNode } from "../cad";

import type {
  PartBuilderObject,
  PartBuilderTemplate,
  PartBuilderValidationIssue,
} from "../contracts";
import {
  booleanParameter,
  booleanValue,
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

const MAXIMUM_RECIPE_NODES = 40;
const DEFAULT_OUTLINE: readonly PartBuilderObject[] = [
  { x: 0.5, y: 0.02 },
  { x: 0.61, y: 0.35 },
  { x: 0.96, y: 0.36 },
  { x: 0.68, y: 0.57 },
  { x: 0.78, y: 0.94 },
  { x: 0.5, y: 0.72 },
  { x: 0.22, y: 0.94 },
  { x: 0.32, y: 0.57 },
  { x: 0.04, y: 0.36 },
  { x: 0.39, y: 0.35 },
];

export const customShapeTemplateV1: PartBuilderTemplate = {
  id: "custom-shape",
  version: 1,
  category: "craft-tools",
  nameKey: "part_builder.generator.custom_shape.name",
  descriptionKey: "part_builder.generator.custom_shape.description",
  seoTitleKey: "part_builder.generator.custom_shape.seo_title",
  seoDescriptionKey: "part_builder.generator.custom_shape.seo_description",
  geometryStrategy: "sanitized-outline",
  parameters: [
    {
      key: "sourceAssetReference",
      kind: "image",
      labelKey: "part_builder.parameter.source_asset_reference.label",
      helpKey: "part_builder.parameter.source_asset_reference.help",
      defaultValue: "",
      acceptedMediaTypes: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"],
      maxBytes: 4 * 1024 * 1024,
    },
    {
      key: "sanitizedOutline",
      kind: "position",
      labelKey: "part_builder.parameter.sanitized_outline.label",
      helpKey: "part_builder.parameter.sanitized_outline.help",
      defaultValue: DEFAULT_OUTLINE,
      minItems: 3,
      maxItems: 64,
      axes: ["x", "y"],
      advanced: true,
    },
    dimensionParameter("width", 80, 25, 220, 1),
    dimensionParameter("height", 80, 25, 220, 1),
    dimensionParameter("wall", 1.4, 0.8, 4, 0.1),
    dimensionParameter("cuttingHeight", 14, 6, 30, 1),
    dimensionParameter("gripHeight", 4, 2, 10, 0.5),
    selectParameter("edgeGeometry", "straight", ["straight", "tapered"]),
    booleanParameter("reinforcement", true),
    booleanParameter("foodContactUse", false, true),
  ],
  presets: [
    preset("custom_shape", "craft-outline", {
      width: 80,
      height: 80,
      wall: 1.4,
      cuttingHeight: 14,
      gripHeight: 4,
      reinforcement: true,
      edgeGeometry: "straight",
      foodContactUse: false,
    }),
  ],
  manufacturing: {
    minimumWallMm: 0.8,
    minimumFeatureMm: 1,
    maximumDimensionsMm: [220, 220, 40],
    maximumRecipeNodes: MAXIMUM_RECIPE_NODES,
    materialFamilies: ["pla", "petg"],
    requiresPhysicalValidation: ["food-contact-process", "cutting-edge-durability"],
  },
  validate(configuration) {
    const issues: PartBuilderValidationIssue[] = [];
    const outline = numericOutline(objectListValue(configuration, "sanitizedOutline"));
    const width = numberValue(configuration, "width");
    const height = numberValue(configuration, "height");
    const wall = numberValue(configuration, "wall");
    if (outline.length < 3 || outline.length > 64)
      issues.push(issue("outline_point_count_invalid", "error", "sanitizedOutline"));
    if (outline.some(([x, y]) => x < 0 || x > 1 || y < 0 || y > 1))
      issues.push(issue("outline_coordinate_out_of_range", "error", "sanitizedOutline"));
    if (Math.abs(polygonArea(outline)) < 0.02)
      issues.push(issue("outline_area_too_small", "error", "sanitizedOutline"));
    if (hasSelfIntersection(outline))
      issues.push(issue("outline_self_intersection", "error", "sanitizedOutline"));
    if (wall * 4 >= Math.min(width, height))
      issues.push(issue("wall_consumes_outline", "error", "wall"));
    if (smallestEdgeMm(outline, width, height) < 1)
      issues.push(issue("outline_feature_too_small", "error", "sanitizedOutline"));
    if (booleanValue(configuration, "foodContactUse"))
      issues.push(issue("food_contact_requires_validation", "manual-review", "foodContactUse"));
    if (stringValue(configuration, "edgeGeometry") === "tapered")
      issues.push(issue("tapered_edge_requires_validation", "warning", "edgeGeometry"));
    return issues;
  },
  buildRecipe(configuration, context) {
    const width = numberValue(configuration, "width");
    const height = numberValue(configuration, "height");
    const wall = numberValue(configuration, "wall");
    const cuttingHeight = numberValue(configuration, "cuttingHeight");
    const gripHeight = numberValue(configuration, "gripHeight");
    const outline = scaleOutline(
      numericOutline(objectListValue(configuration, "sanitizedOutline")),
      width,
      height,
    );
    const scale = 1 - (wall * 2) / Math.min(width, height);
    const inner = scaleAroundCentroid(outline, scale);
    const cuttingWall = ring(outline, inner, cuttingHeight);
    const gripOuter = scaleAroundCentroid(outline, 1.08);
    const gripInner = scaleAroundCentroid(inner, 0.94);
    const grip = translate(
      0,
      0,
      cuttingHeight - gripHeight,
      ring(gripOuter, gripInner, gripHeight),
    );
    const parts: CadNode[] = [cuttingWall, grip];
    if (booleanValue(configuration, "reinforcement")) {
      const reinforcementOuter = scaleAroundCentroid(outline, 1.035);
      const reinforcementInner = scaleAroundCentroid(inner, 0.98);
      parts.push(translate(0, 0, 1.2, ring(reinforcementOuter, reinforcementInner, 2.4)));
    }
    if (stringValue(configuration, "edgeGeometry") === "tapered") {
      const edgeOuter = scaleAroundCentroid(outline, 0.985);
      const edgeInner = scaleAroundCentroid(inner, 1.01);
      parts.push(ring(edgeOuter, edgeInner, 1.2));
    }
    return makeRecipe(context.title, union(...parts), MAXIMUM_RECIPE_NODES);
  },
};

function ring(outer: [number, number][], inner: [number, number][], height: number): CadNode {
  return difference(
    { op: "extrude", profile: outer, height },
    translate(0, 0, -0.5, { op: "extrude", profile: inner, height: height + 1 }),
  );
}

function numericOutline(objects: readonly PartBuilderObject[]): [number, number][] {
  return objects.map((point) => [Number(point.x), Number(point.y)]);
}

function scaleOutline(
  outline: readonly [number, number][],
  width: number,
  height: number,
): [number, number][] {
  return outline.map(([x, y]) => [x * width, y * height]);
}

function scaleAroundCentroid(
  outline: readonly [number, number][],
  factor: number,
): [number, number][] {
  const [cx, cy] = centroid(outline);
  return outline.map(([x, y]) => [cx + (x - cx) * factor, cy + (y - cy) * factor]);
}

function centroid(outline: readonly [number, number][]): [number, number] {
  const sum = outline.reduce(
    (current, [x, y]) => [current[0] + x, current[1] + y] as [number, number],
    [0, 0] as [number, number],
  );
  return [sum[0] / outline.length, sum[1] / outline.length];
}

function polygonArea(outline: readonly [number, number][]): number {
  return (
    outline.reduce((area, [x1, y1], index) => {
      const [x2, y2] = outline[(index + 1) % outline.length]!;
      return area + x1 * y2 - x2 * y1;
    }, 0) / 2
  );
}

function smallestEdgeMm(
  outline: readonly [number, number][],
  width: number,
  height: number,
): number {
  return Math.min(
    ...outline.map(([x1, y1], index) => {
      const [x2, y2] = outline[(index + 1) % outline.length]!;
      return Math.hypot((x2 - x1) * width, (y2 - y1) * height);
    }),
  );
}

function hasSelfIntersection(outline: readonly [number, number][]): boolean {
  for (let first = 0; first < outline.length; first += 1) {
    const a = outline[first]!;
    const b = outline[(first + 1) % outline.length]!;
    for (let second = first + 1; second < outline.length; second += 1) {
      if (
        second === first ||
        second === (first + 1) % outline.length ||
        first === (second + 1) % outline.length
      )
        continue;
      const c = outline[second]!;
      const d = outline[(second + 1) % outline.length]!;
      if (segmentsIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

function segmentsIntersect(
  a: readonly [number, number],
  b: readonly [number, number],
  c: readonly [number, number],
  d: readonly [number, number],
): boolean {
  const cross = (
    p: readonly [number, number],
    q: readonly [number, number],
    r: readonly [number, number],
  ) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);
  return abC * abD < 0 && cdA * cdB < 0;
}

export const customShapeTemplate: PartBuilderTemplate = {
  ...customShapeTemplateV1,
  version: 2,
  parameters: customShapeTemplateV1.parameters.map((parameter) =>
    parameter.kind === "image" && parameter.key === "sourceAssetReference"
      ? { ...parameter, acceptedMediaTypes: ["image/svg+xml"], maxBytes: 64 * 1024 }
      : parameter,
  ),
};

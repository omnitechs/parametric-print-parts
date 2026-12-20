import { CodedError } from "./coded-error";

/**
 * CAD recipe: a small, declarative, parametric solid-modelling tree.
 *
 * The agent proposes recipes; it never sends executable code to the design
 * station. The same recipe is executed by the OpenSCAD worker (server) and by
 * the OmniTechs Fusion add-in on the owner's PC (tools/fusion-bridge).
 * Units are millimetres and degrees. A number may be a literal or "$name",
 * referring to `parameters`.
 */
export const cadLanes = ["fusion", "openscad"] as const;
export type CadLane = (typeof cadLanes)[number];

export type RecipeValue = number | string;

export type CadNode =
  | { op: "box"; size: [RecipeValue, RecipeValue, RecipeValue]; center?: boolean | undefined }
  | {
      op: "cylinder";
      radius: RecipeValue;
      height: RecipeValue;
      radiusTop?: RecipeValue | undefined;
      center?: boolean | undefined;
    }
  | { op: "sphere"; radius: RecipeValue }
  | { op: "extrude"; profile: [RecipeValue, RecipeValue][]; height: RecipeValue }
  | { op: "revolve"; profile: [RecipeValue, RecipeValue][]; angle?: RecipeValue | undefined }
  | {
      op: "text";
      text: string;
      size: RecipeValue;
      height: RecipeValue;
      font?: "sans" | "serif" | undefined;
      halign?: "left" | "center" | "right" | undefined;
    }
  | { op: "mesh"; assetId: string }
  | { op: "union" | "difference" | "intersection"; children: CadNode[] }
  | { op: "translate"; offset: [RecipeValue, RecipeValue, RecipeValue]; child: CadNode }
  | { op: "rotate"; angles: [RecipeValue, RecipeValue, RecipeValue]; child: CadNode }
  | { op: "scale"; factors: [RecipeValue, RecipeValue, RecipeValue]; child: CadNode }
  | { op: "mirror"; normal: [RecipeValue, RecipeValue, RecipeValue]; child: CadNode }
  | {
      op: "linear_pattern";
      count: RecipeValue;
      spacing: [RecipeValue, RecipeValue, RecipeValue];
      child: CadNode;
    }
  | { op: "circular_pattern"; count: RecipeValue; angle?: RecipeValue | undefined; child: CadNode }
  | { op: "fillet"; radius: RecipeValue; child: CadNode }
  | { op: "shell"; thickness: RecipeValue; openTop?: boolean | undefined; child: CadNode };

export type CadRecipe = {
  version: 1;
  title: string;
  parameters: Record<string, number>;
  root: CadNode;
  formats: ("stl" | "step" | "3mf" | "f3d")[];
  notes: string;
};

export class RecipeError extends CodedError {
  constructor(code: string) {
    super(code);
  }
}

const LIMITS = { nodes: 400, depth: 40, size: 2000, minSize: 0.05, count: 200 } as const;

/** Resolve "$name" values. Unknown parameters are a recipe error, never zero. */
export function resolveValue(v: RecipeValue, parameters: Readonly<Record<string, number>>): number {
  if (typeof v === "number") return v;
  const name = v.slice(1);
  const resolved = parameters[name];
  if (resolved === undefined) throw new RecipeError(`unknown_parameter:${name}`);
  return resolved;
}

export interface RecipeAnalysis {
  readonly nodes: number;
  readonly depth: number;
  readonly meshAssets: readonly string[];
  readonly needsFusion: readonly string[];
}

/** Validates numeric ranges and returns what the recipe needs from each executor. */
export function analyzeRecipe(recipe: CadRecipe): RecipeAnalysis {
  let nodes = 0;
  let maxDepth = 0;
  const meshes = new Set<string>();
  const fusionOnly = new Set<string>();
  const p = recipe.parameters;
  const size = (v: RecipeValue, field: string, allowZero = false) => {
    const n = resolveValue(v, p);
    if (!Number.isFinite(n) || Math.abs(n) > LIMITS.size || (!allowZero && n < LIMITS.minSize))
      throw new RecipeError(`invalid_size:${field}`);
    return n;
  };
  const any = (v: RecipeValue, field: string) => {
    const n = resolveValue(v, p);
    if (!Number.isFinite(n) || Math.abs(n) > LIMITS.size * 2)
      throw new RecipeError(`invalid_value:${field}`);
    return n;
  };
  const count = (v: RecipeValue) => {
    const n = resolveValue(v, p);
    if (!Number.isInteger(n) || n < 1 || n > LIMITS.count) throw new RecipeError("invalid_count");
    return n;
  };
  const visit = (node: CadNode, depth: number) => {
    nodes += 1;
    maxDepth = Math.max(maxDepth, depth);
    if (nodes > LIMITS.nodes) throw new RecipeError("recipe_too_large");
    if (depth > LIMITS.depth) throw new RecipeError("recipe_too_deep");
    switch (node.op) {
      case "box":
        node.size.forEach((v, i) => size(v, `box.size.${i}`));
        break;
      case "cylinder":
        size(node.radius, "cylinder.radius");
        size(node.height, "cylinder.height");
        if (node.radiusTop !== undefined) size(node.radiusTop, "cylinder.radiusTop", true);
        break;
      case "sphere":
        size(node.radius, "sphere.radius");
        break;
      case "extrude":
        node.profile.forEach(([x, y]) => {
          any(x, "extrude.x");
          any(y, "extrude.y");
        });
        size(node.height, "extrude.height");
        break;
      case "revolve":
        node.profile.forEach(([r, z]) => {
          if (any(r, "revolve.r") < 0) throw new RecipeError("revolve_profile_negative_radius");
          any(z, "revolve.z");
        });
        if (node.angle !== undefined) {
          const a = any(node.angle, "revolve.angle");
          if (a <= 0 || a > 360) throw new RecipeError("invalid_angle");
        }
        break;
      case "text":
        size(node.size, "text.size");
        size(node.height, "text.height");
        break;
      case "mesh":
        meshes.add(node.assetId);
        break;
      case "union":
      case "difference":
      case "intersection":
        node.children.forEach((c) => visit(c, depth + 1));
        return;
      case "translate":
        node.offset.forEach((v) => any(v, "translate"));
        break;
      case "rotate":
        node.angles.forEach((v) => any(v, "rotate"));
        break;
      case "scale":
        node.factors.forEach((v) => {
          const n = any(v, "scale");
          if (n <= 0 || n > 100) throw new RecipeError("invalid_scale");
        });
        break;
      case "mirror":
        if (node.normal.every((v) => any(v, "mirror") === 0))
          throw new RecipeError("invalid_mirror");
        break;
      case "linear_pattern":
        count(node.count);
        node.spacing.forEach((v) => any(v, "spacing"));
        break;
      case "circular_pattern":
        count(node.count);
        if (node.angle !== undefined) any(node.angle, "pattern.angle");
        break;
      case "fillet":
        size(node.radius, "fillet.radius");
        fusionOnly.add("fillet");
        break;
      case "shell":
        size(node.thickness, "shell.thickness");
        fusionOnly.add("shell");
        break;
    }
    if ("child" in node) visit(node.child, depth + 1);
  };
  visit(recipe.root, 0);
  return { nodes, depth: maxDepth, meshAssets: [...meshes], needsFusion: [...fusionOnly] };
}

/** Lane compatibility: OpenSCAD cannot fillet/shell; Fusion bridge does not import meshes. */
export function laneProblems(recipe: CadRecipe, lane: CadLane): readonly string[] {
  const analysis = analyzeRecipe(recipe);
  const problems: string[] = [];
  if (lane === "openscad")
    problems.push(...analysis.needsFusion.map((op) => `${op}_requires_fusion`));
  if (lane === "fusion" && analysis.meshAssets.length) problems.push("mesh_requires_openscad");
  if (lane === "openscad" && recipe.formats.includes("step")) problems.push("step_requires_fusion");
  if (lane === "openscad" && recipe.formats.includes("f3d")) problems.push("f3d_requires_fusion");
  return problems;
}

/** Picks the cheapest lane able to execute the recipe exactly. */
export function preferredLane(recipe: CadRecipe): CadLane {
  return laneProblems(recipe, "openscad").length === 0 ? "openscad" : "fusion";
}

/** Validate semantic safety after boundary decoding, including generated recipes. */
export function validateRecipe(recipe: CadRecipe): CadRecipe {
  analyzeRecipe(recipe);
  return recipe;
}

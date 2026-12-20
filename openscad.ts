import {
  laneProblems,
  resolveValue,
  RecipeError,
  type CadNode,
  type CadRecipe,
  type RecipeValue,
} from "./recipe";

/**
 * Compiles a validated recipe to OpenSCAD source. Mesh nodes reference local
 * STL files supplied by the worker (never customer-controlled paths).
 */
export function compileOpenScad(
  recipe: CadRecipe,
  meshFiles: Readonly<Record<string, string>> = {},
): string {
  const problems = laneProblems(recipe, "openscad").filter(
    (p) => !p.startsWith("step_") && !p.startsWith("f3d_"),
  );
  if (problems.length) throw new RecipeError(problems[0]!);
  const p = recipe.parameters;
  const n = (v: RecipeValue) => fmt(resolveValue(v, p));
  const v3 = (v: readonly [RecipeValue, RecipeValue, RecipeValue]) => `[${v.map(n).join(",")}]`;
  const ind = (depth: number) => "  ".repeat(depth);
  const emit = (node: CadNode, d: number): string => {
    const i = ind(d);
    switch (node.op) {
      case "box":
        return `${i}cube(${v3(node.size)}, center=${node.center ? "true" : "false"});`; // not-website-text
      case "cylinder":
        return `${i}cylinder(h=${n(node.height)}, r1=${n(node.radius)}, r2=${n(node.radiusTop ?? node.radius)}, center=${node.center ? "true" : "false"});`; // not-website-text
      case "sphere":
        return `${i}sphere(r=${n(node.radius)});`;
      case "extrude":
        return `${i}linear_extrude(height=${n(node.height)}) polygon(points=[${node.profile.map(([x, y]) => `[${n(x)},${n(y)}]`).join(",")}]);`; // not-website-text
      case "revolve":
        return `${i}rotate_extrude(angle=${node.angle === undefined ? 360 : n(node.angle)}) polygon(points=[${node.profile.map(([r, z]) => `[${n(r)},${n(z)}]`).join(",")}]);`; // not-website-text
      case "text": {
        const font = node.font === "serif" ? "Liberation Serif" : "Liberation Sans"; // not-website-text
        return `${i}linear_extrude(height=${n(node.height)}) text(${JSON.stringify(node.text)}, size=${n(node.size)}, font=${JSON.stringify(font)}, halign=${JSON.stringify(node.halign ?? "center")}, valign="center");`; // not-website-text
      }
      case "mesh": {
        const file = meshFiles[node.assetId];
        if (!file || !/^[A-Za-z0-9._/:\\-]+\.stl$/u.test(file))
          throw new RecipeError("mesh_file_missing");
        return `${i}import(${JSON.stringify(file.replace(/\\/gu, "/"))}, convexity=10);`; // not-website-text
      }
      case "union":
      case "difference":
      case "intersection":
        return `${i}${node.op}() {\n${node.children.map((c) => emit(c, d + 1)).join("\n")}\n${i}}`;
      case "translate":
        return `${i}translate(${v3(node.offset)})\n${emit(node.child, d + 1)}`; // not-website-text
      case "rotate":
        return `${i}rotate(${v3(node.angles)})\n${emit(node.child, d + 1)}`; // not-website-text
      case "scale":
        return `${i}scale(${v3(node.factors)})\n${emit(node.child, d + 1)}`; // not-website-text
      case "mirror":
        return `${i}mirror(${v3(node.normal)})\n${emit(node.child, d + 1)}`; // not-website-text
      case "linear_pattern": {
        const [x, y, z] = node.spacing.map((s) => resolveValue(s, p));
        return `${i}for (k = [0:${fmt(resolveValue(node.count, p) - 1)}]) translate([k*${fmt(x!)}, k*${fmt(y!)}, k*${fmt(z!)}])\n${emit(node.child, d + 1)}`; // not-website-text
      }
      case "circular_pattern": {
        const count = resolveValue(node.count, p),
          angle = node.angle === undefined ? 360 : resolveValue(node.angle, p);
        const step = angle >= 360 ? angle / count : count > 1 ? angle / (count - 1) : 0;
        return `${i}for (k = [0:${fmt(count - 1)}]) rotate([0, 0, k*${fmt(step)}])\n${emit(node.child, d + 1)}`; // not-website-text
      }
      case "fillet":
      case "shell":
        throw new RecipeError(`${node.op}_requires_fusion`);
    }
  };
  return [
    `// OmniTechs CAD recipe: ${recipe.title.replace(/[\r\n]/gu, " ")}`,
    "// Generated file. Units: millimetres.",
    "$fn = 96;",
    emit(recipe.root, 0),
    "",
  ].join("\n");
}

function fmt(value: number): string {
  if (!Number.isFinite(value)) throw new RecipeError("invalid_number");
  return Number(value.toFixed(6)).toString();
}

import { analyzeRecipe, compileOpenScad } from "../cad";
import { describe, expect, it } from "vitest";

import { normalizePartBuilderDesign, stableSerialize } from "../configuration";
import { cableManagementTemplate, cableManagementTemplateV1 } from "./cable-management";
import { electronicsEnclosureTemplate } from "./electronics-enclosure";
import { replacementKnobTemplate } from "./replacement-knob";
import { isProductionToolHolder, toolHolderTemplate } from "./tool-holder";

const templates = [
  electronicsEnclosureTemplate,
  cableManagementTemplate,
  toolHolderTemplate,
  replacementKnobTemplate,
] as const;

describe("Part Builder enclosure, cable, holder and knob templates", () => {
  it.each(templates)("builds deterministic bounded geometry for $id defaults", (template) => {
    const design = normalizePartBuilderDesign(template, {});
    expect(design.validation).toEqual({ state: "valid", issues: [] });

    const first = template.buildRecipe(design.configuration, { title: template.id });
    const second = template.buildRecipe(design.configuration, { title: template.id });
    const analysis = analyzeRecipe(first);

    expect(stableSerialize(first)).toBe(stableSerialize(second));
    expect(analysis.nodes).toBeGreaterThan(1);
    expect(analysis.nodes).toBeLessThanOrEqual(template.manufacturing.maximumRecipeNodes);
    expect(compileOpenScad(first)).toContain("$fn = 96;");
  });

  it("rejects enclosure posts that cannot retain a printable wall", () => {
    const result = normalizePartBuilderDesign(electronicsEnclosureTemplate, {
      postDiameter: 3,
      mountingPosts: [{ x: 4, y: 4, diameter: 2.8 }],
    });

    expect(result.validation.state).toBe("invalid");
    expect(result.validation.issues).toContainEqual(
      expect.objectContaining({ code: "post_wall_too_thin", parameter: "mountingPosts" }),
    );
  });

  it("opens only the crown and embeds the ring in the base while preserving legacy construction", () => {
    const design = normalizePartBuilderDesign(cableManagementTemplate, {});
    const compile = (template: typeof cableManagementTemplate) =>
      compileOpenScad(template.buildRecipe(design.configuration, { title: template.id }));
    expect(compile(cableManagementTemplateV1)).toContain("translate([-1.125,-5.7,-0.5])");
    expect(compile(cableManagementTemplate)).toContain("translate([-1.125,0,-0.5])");
    expect(compile(cableManagementTemplate)).toContain("translate([9.7,22,6.4])");
  });
  it("limits the tool-holder production contract to freestanding non-load-bearing bodies", () => {
    const { configuration } = normalizePartBuilderDesign(toolHolderTemplate, {});
    expect(isProductionToolHolder(configuration)).toBe(true);
    for (const change of [
      { mounting: "screw" },
      { mounting: "pegboard" },
      { loadBearingUse: true },
      { holderWidth: 221 },
      { wall: 2 },
    ]) {
      expect(isProductionToolHolder({ ...configuration, ...change })).toBe(false);
    }
  });

  it("expects a joined enclosure body and one separate lid only when selected", () => {
    const bare = normalizePartBuilderDesign(electronicsEnclosureTemplate, {}).configuration;
    expect(electronicsEnclosureTemplate.geometryExpectation?.evaluate(bare)).toMatchObject({
      components: 1,
      boundsMm: { max: { x: 90.8, y: 65.8, z: 28 } },
    });
    const withLid = electronicsEnclosureTemplate.geometryExpectation?.evaluate({
      ...bare,
      lidType: "snap",
    });
    expect(withLid).toMatchObject({
      components: 2,
      boundsMm: { max: { x: 191.6, y: 65.8, z: 28 } },
    });
  });

  it("uses the actual circular cutter envelope for tool holder clearances", () => {
    const design = normalizePartBuilderDesign(toolHolderTemplate, {
      toolPositions: [{ x: 12, y: 27.5, width: 4, depth: 22, shape: "round" }],
    });
    expect(design.validation.issues).toContainEqual(
      expect.objectContaining({ code: "tool_opening_breaks_edge", parameter: "toolPositions" }),
    );
  });

  it("requires one cable diameter for each configured cable", () => {
    const result = normalizePartBuilderDesign(cableManagementTemplate, {
      cableCount: 3,
      cableDiameters: [4, 5],
    });

    expect(result.validation.state).toBe("invalid");
    expect(result.validation.issues).toContainEqual(
      expect.objectContaining({ code: "cable_diameter_count_mismatch" }),
    );
  });

  it("detects colliding tool openings", () => {
    const result = normalizePartBuilderDesign(toolHolderTemplate, {
      toolPositions: [
        { x: 30, y: 25, width: 20, depth: 20, shape: "round" },
        { x: 38, y: 25, width: 20, depth: 20, shape: "round" },
      ],
    });

    expect(result.validation.state).toBe("invalid");
    expect(result.validation.issues).toContainEqual(
      expect.objectContaining({ code: "tool_openings_collide" }),
    );
  });

  it("routes safety-critical knob use to manual review", () => {
    const result = normalizePartBuilderDesign(replacementKnobTemplate, {
      safetyCriticalUse: true,
    });

    expect(result.validation.state).toBe("manual-review");
    expect(result.validation.issues).toContainEqual(
      expect.objectContaining({ code: "safety_critical_knob_requires_review" }),
    );
  });

  it.each([
    [electronicsEnclosureTemplate, { pcbWidth: 120 }],
    [cableManagementTemplate, { cableSpacing: 8 }],
    [toolHolderTemplate, { holderHeight: 36 }],
    [replacementKnobTemplate, { knobDiameter: 48 }],
  ] as const)("changes $id geometry when a dimensional input changes", (template, changes) => {
    const defaults = normalizePartBuilderDesign(template, {});
    const changed = normalizePartBuilderDesign(template, changes);
    const defaultRecipe = template.buildRecipe(defaults.configuration, { title: template.id });
    const changedRecipe = template.buildRecipe(changed.configuration, { title: template.id });

    expect(stableSerialize(changedRecipe.root)).not.toBe(stableSerialize(defaultRecipe.root));
  });
});

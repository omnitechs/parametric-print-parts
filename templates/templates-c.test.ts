import { describe, expect, it } from "vitest";

import { analyzeRecipe, compileOpenScad } from "../cad";

import { normalizePartBuilderDesign } from "../configuration";
import type { PartBuilderTemplate } from "../contracts";
import { customShapeTemplate } from "./custom-shape";
import { jigFixtureTemplate } from "./jig-fixture";
import { lithophaneTemplate, lithophaneTemplateV1 } from "./lithophane";
import {
  isProductionDryVase,
  vasePlanterTemplate,
  vasePlanterTemplateV1,
  vasePlanterTemplateV2,
} from "./vase-planter";

const templates: readonly PartBuilderTemplate[] = [
  vasePlanterTemplate,
  customShapeTemplate,
  lithophaneTemplate,
  jigFixtureTemplate,
];

describe("Part Builder templates C", () => {
  it.each(templates.map((template) => [template.id, template] as const))(
    "%s has a valid deterministic default recipe within its complexity budget",
    (_id, template) => {
      const first = normalizePartBuilderDesign(template, {});
      const second = normalizePartBuilderDesign(template, {});

      expect(first.validation.state).toBe("valid");
      expect(second.configurationFingerprint).toBe(first.configurationFingerprint);

      const firstRecipe = template.buildRecipe(first.configuration, { title: template.id });
      const secondRecipe = template.buildRecipe(second.configuration, { title: template.id });
      expect(secondRecipe).toEqual(firstRecipe);
      expect(analyzeRecipe(firstRecipe).nodes).toBeLessThanOrEqual(
        template.manufacturing.maximumRecipeNodes,
      );
      expect(compileOpenScad(firstRecipe)).toContain("$fn = 96;");
    },
  );

  it("limits vase pricing to the bounded dry decorative use", () => {
    const { configuration } = normalizePartBuilderDesign(vasePlanterTemplate, {});
    expect(isProductionDryVase(configuration)).toBe(true);
    for (const change of [
      { drainage: true },
      { watertightIntent: true },
      { productType: "planter" },
      { profile: "hourglass" },
      { wall: 1.2 },
      { height: 161 },
    ]) {
      expect(isProductionDryVase({ ...configuration, ...change })).toBe(false);
    }
  });

  it("anchors the rib at the waist of an hourglass while retaining the original recipe", () => {
    const { configuration } = normalizePartBuilderDesign(vasePlanterTemplateV2, {
      profile: "hourglass",
      twistAngle: 0,
    });
    const render = (template: PartBuilderTemplate) =>
      compileOpenScad(template.buildRecipe(configuration, { title: template.id }));
    // At half height the 85 mm bottom diameter gives a 30.6 mm waist radius.
    expect(render(vasePlanterTemplateV2)).toContain("translate([30.6,0,75])");
    expect(render(vasePlanterTemplateV1)).not.toContain("translate([30.6,0,75])");
  });
  it("rejects a self-intersecting sanitized outline without reading vector source content", () => {
    const design = normalizePartBuilderDesign(customShapeTemplate, {
      sanitizedOutline: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
        { x: 1, y: 0 },
      ],
    });

    expect(design.validation.state).toBe("invalid");
    expect(design.validation.issues.map((entry) => entry.code)).toContain(
      "outline_self_intersection",
    );
  });

  it("keeps food-contact craft use behind manual review", () => {
    const design = normalizePartBuilderDesign(customShapeTemplate, { foodContactUse: true });

    expect(design.validation.state).toBe("manual-review");
    expect(design.validation.issues.map((entry) => entry.code)).toContain(
      "food_contact_requires_validation",
    );
  });

  it("joins flat photo relief to a backing that sets the minimum thickness", () => {
    const { configuration } = normalizePartBuilderDesign(lithophaneTemplate, {});
    const render = (template: PartBuilderTemplate) =>
      compileOpenScad(template.buildRecipe(configuration, { title: template.id }));
    expect(render(lithophaneTemplate)).toContain("cube([120,0.8,90], center=true)");
    expect(render(lithophaneTemplateV1)).not.toContain("cube([120,0.8,90], center=true)");
  });

  it("rejects a private heightmap whose dimensions do not match its bounded samples", () => {
    const design = normalizePartBuilderDesign(lithophaneTemplate, {
      sampleColumns: 4,
      sampleRows: 4,
      heightmapSamples: [0, 0.5, 1],
    });

    expect(design.validation.state).toBe("invalid");
    expect(design.validation.issues.map((entry) => entry.code)).toContain(
      "heightmap_sample_count_mismatch",
    );
  });

  it("keeps industrial fixtures behind manual review", () => {
    const design = normalizePartBuilderDesign(jigFixtureTemplate, {
      applicationClass: "industrial-process",
    });

    expect(design.validation.state).toBe("manual-review");
    expect(design.validation.issues.map((entry) => entry.code)).toContain(
      "industrial_application_requires_review",
    );
  });

  it("does not claim watertightness without a reviewed process", () => {
    const design = normalizePartBuilderDesign(vasePlanterTemplate, {
      watertightIntent: true,
    });

    expect(design.validation.state).toBe("manual-review");
    expect(design.validation.issues.map((entry) => entry.code)).toContain(
      "watertight_process_requires_validation",
    );
  });
});

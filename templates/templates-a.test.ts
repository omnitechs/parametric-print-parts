import { describe, expect, it } from "vitest";

import { analyzeRecipe, compileOpenScad } from "../cad";

import { normalizePartBuilderDesign } from "../configuration";
import type { PartBuilderTemplate } from "../contracts";
import { adapterConnectorTemplate } from "./adapter-connector";
import { drawerOrganizerTemplate } from "./drawer-organizer";
import { isProductionNameplate, nameplateSignTemplate } from "./nameplate-sign";
import { isProductionStorageBox, storageBoxTemplate } from "./storage-box";

const templates: readonly PartBuilderTemplate[] = [
  drawerOrganizerTemplate,
  storageBoxTemplate,
  adapterConnectorTemplate,
  nameplateSignTemplate,
];

describe("Part Builder organization and connector templates", () => {
  it.each(templates.map((template) => [template.id, template] as const))(
    "%s has a valid deterministic default recipe",
    (_id, template) => {
      const design = normalizePartBuilderDesign(template, {});

      expect(design.validation).toEqual({ state: "valid", issues: [] });
      const first = template.buildRecipe(design.configuration, { title: "test" });
      const second = template.buildRecipe(design.configuration, { title: "test" });

      expect(compileOpenScad(first)).toBe(compileOpenScad(second));
      expect(analyzeRecipe(first).nodes).toBeLessThanOrEqual(
        template.manufacturing.maximumRecipeNodes,
      );
      expect(first.formats).toEqual(["stl", "3mf"]);
    },
  );

  it("uses individual row and column weights in drawer geometry", () => {
    const even = normalizePartBuilderDesign(drawerOrganizerTemplate, {});
    const weighted = normalizePartBuilderDesign(drawerOrganizerTemplate, {
      columnWeights: [1, 2, 1],
      rowWeights: [1, 2],
    });

    expect(weighted.validation.state).toBe("valid");
    expect(
      compileOpenScad(drawerOrganizerTemplate.buildRecipe(even.configuration, { title: "test" })),
    ).not.toBe(
      compileOpenScad(
        drawerOrganizerTemplate.buildRecipe(weighted.configuration, { title: "test" }),
      ),
    );
  });

  it("rejects a drawer layout whose weight count and grid disagree", () => {
    const design = normalizePartBuilderDesign(drawerOrganizerTemplate, {
      columns: 4,
      columnWeights: [1, 1, 1],
    });

    expect(design.validation.state).toBe("invalid");
    expect(design.validation.issues).toContainEqual(
      expect.objectContaining({
        code: "column_weights_count_mismatch",
        parameter: "columnWeights",
      }),
    );
  });

  it("holds drawer footprints outside the native production proof for manual review", () => {
    const design = normalizePartBuilderDesign(drawerOrganizerTemplate, { width: 231 });

    expect(design.validation.state).toBe("manual-review");
    expect(design.validation.issues).toContainEqual(
      expect.objectContaining({ code: "production_footprint_requires_review" }),
    );
  });

  it("holds fitted box options for physical review", () => {
    const design = normalizePartBuilderDesign(storageBoxTemplate, {
      topDesign: "loose-lid",
    });

    expect(design.validation.state).toBe("manual-review");
    expect(design.validation.issues).toContainEqual(
      expect.objectContaining({ code: "lid_fit_requires_validation" }),
    );
    expect(
      compileOpenScad(storageBoxTemplate.buildRecipe(design.configuration, { title: "test" })),
    ).toContain("translate([130,0,0])");
  });

  it("only admits the supported open shell to digital production", () => {
    const { configuration } = normalizePartBuilderDesign(storageBoxTemplate, {});
    expect(isProductionStorageBox(configuration)).toBe(true);
    for (const change of [
      { width: 231 },
      { depth: 181 },
      { height: 61 },
      { width: 44 },
      { columns: 2 },
      { rows: 2 },
      { topDesign: "loose-lid" },
      { openingPattern: "drainage" },
      { labelArea: true },
      { stackable: true },
      { bottomThickness: 1.2 },
      { wall: 1.2 },
      { cornerRadius: 2 },
    ]) {
      expect(isProductionStorageBox({ ...configuration, ...change }), JSON.stringify(change)).toBe(
        false,
      );
    }
  });

  it("holds tight adapter fits and retention features for review", () => {
    const design = normalizePartBuilderDesign(adapterConnectorTemplate, {
      fitTolerance: 0.1,
      retentionFeature: "bead",
    });

    expect(design.validation.state).toBe("manual-review");
    expect(design.validation.issues.map((entry) => entry.code)).toEqual(
      expect.arrayContaining(["fit_tolerance_tight", "retention_requires_validation"]),
    );
  });

  it("limits commercial nameplates to flat single-colour recessed lettering with a continuous backing", () => {
    const { configuration } = normalizePartBuilderDesign(nameplateSignTemplate, { text: "NORA" });
    expect(isProductionNameplate(configuration)).toBe(true);
    for (const change of [
      { text: "" },
      { letteringStyle: "raised" },
      { mounting: "desktop-stand" },
      { multipleColours: true },
      { letterDepth: 2 },
      { text: "Nóra" },
    ]) {
      expect(isProductionNameplate({ ...configuration, ...change })).toBe(false);
    }
  });

  it("rejects wide lettering that previously extended beyond the plate", () => {
    const wide = normalizePartBuilderDesign(nameplateSignTemplate, { text: "MMMMMMMMMM" });
    expect(wide.validation.issues).toContainEqual(
      expect.objectContaining({ code: "text_does_not_fit", parameter: "text" }),
    );
    expect(
      normalizePartBuilderDesign(nameplateSignTemplate, { text: "NORA" }).validation.state,
    ).toBe("valid");
  });
  it("rejects unsupported nameplate characters at the boundary", () => {
    const design = normalizePartBuilderDesign(nameplateSignTemplate, { text: "<script>" });

    expect(design.validation.state).toBe("invalid");
    expect(design.validation.issues).toContainEqual(
      expect.objectContaining({ code: "parameter_text_characters", parameter: "text" }),
    );
  });

  it("generates recessed lettering by subtracting real text geometry", () => {
    const design = normalizePartBuilderDesign(nameplateSignTemplate, {
      text: "A1",
      letteringStyle: "recessed",
    });
    const source = compileOpenScad(
      nameplateSignTemplate.buildRecipe(design.configuration, { title: "test" }),
    );

    expect(design.validation.state).toBe("valid");
    expect(source).toContain("difference()");
    expect(source).toContain('text("A1"');
  });
});

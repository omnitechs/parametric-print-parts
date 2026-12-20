import { analyzeRecipe } from "./cad";

import {
  fingerprintStableValue,
  normalizePartBuilderDesign,
  PartBuilderConfigurationError,
} from "./configuration";
import {
  partBuilderGeometryExpectationMeasurement,
  partBuilderGeometryExpectationSchema,
  type PartBuilderConfiguration,
  type PartBuilderGeneratorId,
  type PartBuilderGeometryExpectation,
  type PartBuilderGeometryContext,
  type PartBuilderManufacturingSnapshot,
  type PartBuilderTemplate,
} from "./contracts";
import { adapterConnectorTemplate } from "./templates/adapter-connector";
import { cableManagementTemplate, cableManagementTemplateV1 } from "./templates/cable-management";
import { customShapeTemplate, customShapeTemplateV1 } from "./templates/custom-shape";
import {
  drawerOrganizerTemplate,
  drawerOrganizerTemplateV1,
  drawerOrganizerTemplateV2,
  drawerOrganizerTemplateV3,
} from "./templates/drawer-organizer";
import {
  electronicsEnclosureTemplate,
  electronicsEnclosureTemplateV1,
} from "./templates/electronics-enclosure";
import { jigFixtureTemplate } from "./templates/jig-fixture";
import {
  lithophaneTemplate,
  lithophaneTemplateV1,
  lithophaneTemplateV2,
} from "./templates/lithophane";
import { nameplateSignTemplate, nameplateSignTemplateV1 } from "./templates/nameplate-sign";
import { replacementKnobTemplate } from "./templates/replacement-knob";
import { storageBoxTemplate, storageBoxTemplateV1 } from "./templates/storage-box";
import { toolHolderTemplate, toolHolderTemplateV1 } from "./templates/tool-holder";
import {
  vasePlanterTemplate,
  vasePlanterTemplateV1,
  vasePlanterTemplateV2,
} from "./templates/vase-planter";

const currentTemplates: readonly PartBuilderTemplate[] = [
  drawerOrganizerTemplate,
  storageBoxTemplate,
  adapterConnectorTemplate,
  nameplateSignTemplate,
  electronicsEnclosureTemplate,
  cableManagementTemplate,
  toolHolderTemplate,
  replacementKnobTemplate,
  vasePlanterTemplate,
  customShapeTemplate,
  lithophaneTemplate,
  jigFixtureTemplate,
];

// Keep retired versions here when a public template advances. Manufacturing and saved-design
// rebuilds address an exact version; removing an order version would break reproducibility.
const historicalTemplates: readonly PartBuilderTemplate[] = [
  storageBoxTemplateV1,
  cableManagementTemplateV1,
  vasePlanterTemplateV1,
  vasePlanterTemplateV2,
  lithophaneTemplateV1,
  lithophaneTemplateV2,
  customShapeTemplateV1,
  nameplateSignTemplateV1,
  toolHolderTemplateV1,
  electronicsEnclosureTemplateV1,
  drawerOrganizerTemplateV1,
  drawerOrganizerTemplateV2,
  drawerOrganizerTemplateV3,
];
const versionedTemplates = [...currentTemplates, ...historicalTemplates];
const templatesById = new Map(currentTemplates.map((template) => [template.id, template]));
const templatesByVersion = new Map(
  versionedTemplates.map((template) => [`${template.id}@${template.version}`, template]),
);

if (
  templatesById.size !== currentTemplates.length ||
  templatesByVersion.size !== versionedTemplates.length
) {
  throw new Error("part_builder_duplicate_template_id");
}

export function listPartBuilderTemplates(): readonly PartBuilderTemplate[] {
  return currentTemplates;
}

export function getPartBuilderTemplate(id: PartBuilderGeneratorId): PartBuilderTemplate {
  const template = templatesById.get(id);
  if (!template) throw new Error(`part_builder_template_not_found:${id}`);
  return template;
}

export function getPartBuilderTemplateVersion(
  id: PartBuilderGeneratorId,
  version: number,
): PartBuilderTemplate | null {
  return templatesByVersion.get(`${id}@${version}`) ?? null;
}

export function partBuilderTemplateContractFingerprint(template: PartBuilderTemplate): string {
  return fingerprintStableValue({
    id: template.id,
    version: template.version,
    category: template.category,
    nameKey: template.nameKey,
    descriptionKey: template.descriptionKey,
    seoTitleKey: template.seoTitleKey,
    seoDescriptionKey: template.seoDescriptionKey,
    geometryStrategy: template.geometryStrategy,
    parameters: template.parameters,
    presets: template.presets,
    manufacturing: template.manufacturing,
    ...(template.productionPlan === undefined ? {} : { productionPlan: template.productionPlan }),
    ...(template.geometryExpectation === undefined
      ? {}
      : { geometryExpectation: template.geometryExpectation.descriptor }),
  });
}

export function partBuilderTemplateManifest(): readonly {
  readonly generatorId: PartBuilderGeneratorId;
  readonly version: number;
  readonly contractFingerprint: string;
}[] {
  return currentTemplates.map((template) => ({
    generatorId: template.id,
    version: template.version,
    contractFingerprint: partBuilderTemplateContractFingerprint(template),
  }));
}

export function buildPartBuilderSnapshot(input: {
  readonly generatorId: PartBuilderGeneratorId;
  readonly templateVersion?: number;
  readonly configuration: Readonly<Record<string, unknown>>;
  readonly context: PartBuilderGeometryContext;
  readonly createdAt: string;
}): PartBuilderManufacturingSnapshot {
  const template =
    input.templateVersion === undefined
      ? getPartBuilderTemplate(input.generatorId)
      : getPartBuilderTemplateVersion(input.generatorId, input.templateVersion);
  if (!template) throw new Error("part_builder_template_version_not_found");
  const design = normalizePartBuilderDesign(template, input.configuration);
  if (design.validation.state === "invalid") {
    throw new PartBuilderConfigurationError(design.validation.issues);
  }
  const geometryExpectation = evaluateGeometryExpectation(template, design.configuration);
  const recipe = template.buildRecipe(design.configuration, input.context);
  const analysis = analyzeRecipe(recipe);
  if (analysis.nodes > template.manufacturing.maximumRecipeNodes) {
    throw new Error("part_builder_recipe_complexity_exceeded");
  }
  return {
    ...design,
    recipe,
    geometryExpectation,
    geometryFingerprint: geometryFingerprint(
      template,
      design.configuration,
      recipe.root,
      geometryExpectation,
    ),
    createdAt: input.createdAt,
  };
}

function geometryFingerprint(
  template: PartBuilderTemplate,
  configuration: PartBuilderConfiguration,
  root: unknown,
  geometryExpectation: PartBuilderGeometryExpectation | null,
): string {
  return fingerprintStableValue({
    generatorId: template.id,
    templateVersion: template.version,
    configuration,
    root,
    units: "mm",
    ...(geometryExpectation === null ? {} : { geometryExpectation }),
  });
}

const MAXIMUM_GEOMETRY_EXPECTATION_TOLERANCE_MM = 1;

function evaluateGeometryExpectation(
  template: PartBuilderTemplate,
  configuration: PartBuilderConfiguration,
): PartBuilderGeometryExpectation | null {
  const definition = template.geometryExpectation;
  if (definition === undefined) return null;

  const { descriptor } = definition;
  if (
    descriptor.schema !== partBuilderGeometryExpectationSchema ||
    descriptor.measurement !== partBuilderGeometryExpectationMeasurement ||
    descriptor.units !== "mm" ||
    !Number.isFinite(descriptor.toleranceMm) ||
    descriptor.toleranceMm <= 0 ||
    descriptor.toleranceMm > MAXIMUM_GEOMETRY_EXPECTATION_TOLERANCE_MM
  ) {
    throw new Error("part_builder_geometry_expectation_invalid");
  }

  const evaluation: unknown = definition.evaluate(configuration);
  if (!isRecord(evaluation)) throw new Error("part_builder_geometry_expectation_invalid");
  const bounds = evaluation.boundsMm;
  const components = evaluation.components;
  if (
    !isGeometryBounds(bounds) ||
    typeof components !== "number" ||
    !Number.isSafeInteger(components) ||
    components <= 0
  ) {
    throw new Error("part_builder_geometry_expectation_invalid");
  }

  return {
    schema: descriptor.schema,
    measurement: descriptor.measurement,
    units: descriptor.units,
    boundsMm: {
      min: { x: bounds.min.x, y: bounds.min.y, z: bounds.min.z },
      max: { x: bounds.max.x, y: bounds.max.y, z: bounds.max.z },
    },
    components,
    toleranceMm: descriptor.toleranceMm,
  };
}

function isGeometryBounds(value: unknown): value is PartBuilderGeometryExpectation["boundsMm"] {
  if (!isRecord(value) || !isGeometryPoint(value.min) || !isGeometryPoint(value.max)) return false;
  return value.max.x > value.min.x && value.max.y > value.min.y && value.max.z > value.min.z;
}

function isGeometryPoint(
  value: unknown,
): value is PartBuilderGeometryExpectation["boundsMm"]["min"] {
  return (
    isRecord(value) &&
    typeof value.x === "number" &&
    Number.isFinite(value.x) &&
    typeof value.y === "number" &&
    Number.isFinite(value.y) &&
    typeof value.z === "number" &&
    Number.isFinite(value.z)
  );
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

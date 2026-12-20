import type { CadRecipe } from "./cad";

export const partBuilderGeneratorIds = [
  "drawer-organizer",
  "storage-box",
  "adapter-connector",
  "nameplate-sign",
  "electronics-enclosure",
  "cable-management",
  "tool-holder",
  "replacement-knob",
  "vase-planter",
  "custom-shape",
  "lithophane",
  "jig-fixture",
] as const;

export type PartBuilderGeneratorId = (typeof partBuilderGeneratorIds)[number];

export type PartBuilderScalar = string | number | boolean;
export type PartBuilderObject = Readonly<Record<string, PartBuilderScalar>>;
export type PartBuilderParameterValue =
  PartBuilderScalar | readonly number[] | readonly string[] | readonly PartBuilderObject[];
export type PartBuilderConfiguration = Readonly<Record<string, PartBuilderParameterValue>>;

export type PartBuilderParameterKind =
  | "number"
  | "dimension"
  | "boolean"
  | "select"
  | "text"
  | "material"
  | "colour"
  | "image"
  | "number-list"
  | "repeating-group"
  | "position";

export interface PartBuilderCondition {
  readonly parameter: string;
  readonly equals: PartBuilderScalar;
}

interface ParameterBase {
  readonly key: string;
  readonly kind: PartBuilderParameterKind;
  readonly labelKey: string;
  readonly helpKey?: string;
  readonly advanced?: boolean;
  readonly required?: boolean;
  readonly visibleWhen?: PartBuilderCondition;
}

export interface NumericParameter extends ParameterBase {
  readonly kind: "number" | "dimension";
  readonly defaultValue: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit?: "mm" | "degrees" | "percent" | "count";
}

export interface BooleanParameter extends ParameterBase {
  readonly kind: "boolean";
  readonly defaultValue: boolean;
}

export interface SelectOption {
  readonly value: string;
  readonly labelKey: string;
}

export interface SelectParameter extends ParameterBase {
  readonly kind: "select";
  readonly defaultValue: string;
  readonly options: readonly SelectOption[];
}

export interface TextParameter extends ParameterBase {
  readonly kind: "text";
  readonly defaultValue: string;
  readonly minLength?: number;
  readonly maxLength: number;
  readonly allowedPattern?: string;
}

export interface DynamicChoiceParameter extends ParameterBase {
  readonly kind: "material" | "colour";
  readonly defaultValue: string;
}

export interface ImageParameter extends ParameterBase {
  readonly kind: "image";
  readonly defaultValue: string;
  readonly acceptedMediaTypes: readonly string[];
  readonly maxBytes: number;
}

export interface NumberListParameter extends ParameterBase {
  readonly kind: "number-list";
  readonly defaultValue: readonly number[];
  readonly minItems: number;
  readonly maxItems: number;
  readonly itemMin: number;
  readonly itemMax: number;
}

export interface RepeatingGroupField {
  readonly key: string;
  readonly kind: "number" | "boolean" | "select";
  readonly defaultValue: PartBuilderScalar;
  readonly min?: number;
  readonly max?: number;
  readonly options?: readonly string[];
}

export interface RepeatingGroupParameter extends ParameterBase {
  readonly kind: "repeating-group";
  readonly defaultValue: readonly PartBuilderObject[];
  readonly minItems: number;
  readonly maxItems: number;
  readonly fields: readonly RepeatingGroupField[];
}

export interface PositionParameter extends ParameterBase {
  readonly kind: "position";
  readonly defaultValue: readonly PartBuilderObject[];
  readonly minItems: number;
  readonly maxItems: number;
  readonly axes: readonly ("x" | "y" | "z" | "diameter" | "width" | "height")[];
}

export type PartBuilderParameterDefinition =
  | NumericParameter
  | BooleanParameter
  | SelectParameter
  | TextParameter
  | DynamicChoiceParameter
  | ImageParameter
  | NumberListParameter
  | RepeatingGroupParameter
  | PositionParameter;

export interface PartBuilderPreset {
  readonly id: string;
  readonly labelKey: string;
  readonly values: PartBuilderConfiguration;
}

export type PartBuilderValidationSeverity = "warning" | "manual-review" | "error";

export interface PartBuilderValidationIssue {
  readonly code: string;
  readonly severity: PartBuilderValidationSeverity;
  readonly parameter?: string;
  readonly values?: Readonly<Record<string, string | number>>;
}

export type PartBuilderValidationState = "valid" | "warning" | "manual-review" | "invalid";

export interface PartBuilderValidationResult {
  readonly state: PartBuilderValidationState;
  readonly issues: readonly PartBuilderValidationIssue[];
}

export interface PartBuilderManufacturingPolicy {
  readonly minimumWallMm: number;
  readonly minimumFeatureMm: number;
  readonly maximumDimensionsMm: readonly [number, number, number];
  readonly maximumRecipeNodes: number;
  readonly materialFamilies: readonly string[];
  readonly requiresPhysicalValidation: readonly string[];
}

export const partBuilderProductionPlanSchema = "part-builder/production-plan/v1" as const;

export type PartBuilderProductionMachineId = "p1s04" | "p1s08" | "a2l04";
export type PartBuilderProductionQualityId = "fast" | "standard" | "fine";
export type PartBuilderProductionUseId = "decorative" | "functional" | "strong";
export type PartBuilderProductionCustomerTypeId = "private" | "business";

/**
 * Exact server-owned manufacturing choices for a template version. These are
 * production policy, not hidden customer defaults; the manufacturing workflow
 * maps them to the shared slicer and pricing contracts.
 */
export interface PartBuilderProductionPlan {
  readonly schema: typeof partBuilderProductionPlanSchema;
  readonly machineId: PartBuilderProductionMachineId;
  readonly qualityId: PartBuilderProductionQualityId;
  readonly useId: PartBuilderProductionUseId;
  readonly autoOrient: boolean;
  readonly customerTypeId: PartBuilderProductionCustomerTypeId;
}

export const partBuilderGeometryExpectationSchema = "part-builder/geometry-expectation/v1" as const;
export const partBuilderGeometryExpectationMeasurement = "stl-edge-components/v1" as const;

export interface PartBuilderGeometryPointMm {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface PartBuilderGeometryBoundsMm {
  readonly min: PartBuilderGeometryPointMm;
  readonly max: PartBuilderGeometryPointMm;
}

export interface PartBuilderGeometryExpectationDescriptor {
  readonly schema: typeof partBuilderGeometryExpectationSchema;
  readonly measurement: typeof partBuilderGeometryExpectationMeasurement;
  readonly units: "mm";
  readonly toleranceMm: number;
}

export interface PartBuilderGeometryExpectationEvaluation {
  readonly boundsMm: PartBuilderGeometryBoundsMm;
  readonly components: number;
}

export interface PartBuilderGeometryExpectation
  extends PartBuilderGeometryExpectationDescriptor, PartBuilderGeometryExpectationEvaluation {}

export interface PartBuilderGeometryExpectationDefinition {
  readonly descriptor: PartBuilderGeometryExpectationDescriptor;
  readonly evaluate: (
    configuration: PartBuilderConfiguration,
  ) => PartBuilderGeometryExpectationEvaluation;
}

export type PartBuilderGeometryStrategy = "cad-recipe" | "sanitized-outline" | "private-heightmap";

export interface PartBuilderGeometryContext {
  readonly title: string;
  readonly assetIds?: Readonly<Record<string, string>>;
}

export interface PartBuilderTemplate {
  readonly id: PartBuilderGeneratorId;
  readonly version: number;
  readonly category: string;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly seoTitleKey: string;
  readonly seoDescriptionKey: string;
  readonly geometryStrategy: PartBuilderGeometryStrategy;
  readonly parameters: readonly PartBuilderParameterDefinition[];
  readonly presets: readonly PartBuilderPreset[];
  readonly manufacturing: PartBuilderManufacturingPolicy;
  readonly productionPlan?: PartBuilderProductionPlan;
  readonly geometryExpectation?: PartBuilderGeometryExpectationDefinition;
  readonly validate: (
    configuration: PartBuilderConfiguration,
  ) => readonly PartBuilderValidationIssue[];
  readonly buildRecipe: (
    configuration: PartBuilderConfiguration,
    context: PartBuilderGeometryContext,
  ) => CadRecipe;
}

export interface PartBuilderNormalizedDesign {
  readonly generatorId: PartBuilderGeneratorId;
  readonly templateVersion: number;
  readonly configuration: PartBuilderConfiguration;
  readonly configurationFingerprint: string;
  readonly validation: PartBuilderValidationResult;
}

export interface PartBuilderManufacturingSnapshot extends PartBuilderNormalizedDesign {
  readonly geometryFingerprint: string;
  readonly geometryExpectation: PartBuilderGeometryExpectation | null;
  readonly recipe: CadRecipe;
  readonly createdAt: string;
}

export interface PartBuilderCommercialSelection {
  readonly materialId: string;
  readonly colourId: string;
  readonly quantity: number;
}

export interface PartBuilderOrderSnapshot extends PartBuilderManufacturingSnapshot {
  readonly designId: string;
  readonly manufacturingAssetId: string;
  readonly manufacturingAssetSha256: string;
  readonly slicerProfileKey: string;
  readonly slicerProfileId: string;
  readonly pricingRevision: string;
  readonly commercialSelection: PartBuilderCommercialSelection;
}

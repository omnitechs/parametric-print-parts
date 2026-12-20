import type {
  PartBuilderConfiguration,
  PartBuilderNormalizedDesign,
  PartBuilderObject,
  PartBuilderParameterDefinition,
  PartBuilderParameterValue,
  PartBuilderTemplate,
  PartBuilderValidationIssue,
  PartBuilderValidationResult,
  PartBuilderValidationState,
} from "./contracts";

const MAX_CONFIGURATION_BYTES = 48 * 1024;
const MAX_CONFIGURATION_KEYS = 128;
const MAX_IDENTIFIER_LENGTH = 512;

export class PartBuilderConfigurationError extends Error {
  readonly issues: readonly PartBuilderValidationIssue[];

  constructor(issues: readonly PartBuilderValidationIssue[]) {
    super("part_builder_configuration_invalid");
    this.name = "PartBuilderConfigurationError";
    this.issues = issues;
  }
}

export function defaultPartBuilderConfiguration(
  template: Pick<PartBuilderTemplate, "parameters">,
): PartBuilderConfiguration {
  return Object.fromEntries(
    template.parameters.map((parameter) => [parameter.key, cloneValue(parameter.defaultValue)]),
  );
}

export function normalizePartBuilderDesign(
  template: PartBuilderTemplate,
  input: Readonly<Record<string, unknown>>,
): PartBuilderNormalizedDesign {
  const issues: PartBuilderValidationIssue[] = [];
  const definitions = new Map(template.parameters.map((parameter) => [parameter.key, parameter]));
  const inputKeys = Object.keys(input);

  if (
    inputKeys.length > MAX_CONFIGURATION_KEYS ||
    inputKeys.some((key) => key.length > MAX_IDENTIFIER_LENGTH)
  ) {
    issues.push(issue("configuration_too_large", "error"));
  } else {
    for (const key of inputKeys) {
      if (!definitions.has(key)) issues.push(issue("unknown_parameter", "error", key));
    }
  }

  const configuration: Record<string, PartBuilderParameterValue> = {};
  for (const parameter of template.parameters) {
    const raw = input[parameter.key] ?? defaultValue(parameter);
    const normalized = normalizeParameter(parameter, raw, issues);
    if (normalized !== undefined) configuration[parameter.key] = normalized;
  }

  const serialized = stableSerialize(configuration);
  if (new TextEncoder().encode(serialized).byteLength > MAX_CONFIGURATION_BYTES) {
    issues.push(issue("configuration_too_large", "error"));
  }

  issues.push(...template.validate(configuration));
  const validation = validationResult(issues);
  return {
    generatorId: template.id,
    templateVersion: template.version,
    configuration,
    configurationFingerprint: fingerprintStableValue({
      generatorId: template.id,
      templateVersion: template.version,
      configuration,
    }),
    validation,
  };
}

export function requireOrderableDesign(design: PartBuilderNormalizedDesign): void {
  if (design.validation.state === "invalid" || design.validation.state === "manual-review") {
    throw new PartBuilderConfigurationError(design.validation.issues);
  }
}

export function validationResult(
  issues: readonly PartBuilderValidationIssue[],
): PartBuilderValidationResult {
  const state: PartBuilderValidationState = issues.some((entry) => entry.severity === "error")
    ? "invalid"
    : issues.some((entry) => entry.severity === "manual-review")
      ? "manual-review"
      : issues.some((entry) => entry.severity === "warning")
        ? "warning"
        : "valid";
  return { state, issues };
}

export function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  const record = value as Readonly<Record<string, unknown>>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`)
    .join(",")}}`;
}

/** A deterministic identity hash; security tokens use cryptographic randomness at the storage boundary. */
export function fingerprintStableValue(value: unknown): string {
  const text = stableSerialize(value);
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return `fnv1a64:${hash.toString(16).padStart(16, "0")}`;
}

function normalizeParameter(
  definition: PartBuilderParameterDefinition,
  raw: unknown,
  issues: PartBuilderValidationIssue[],
): PartBuilderParameterValue | undefined {
  switch (definition.kind) {
    case "number":
    case "dimension": {
      if (typeof raw !== "number" || !Number.isFinite(raw)) {
        issues.push(issue("parameter_not_number", "error", definition.key));
        return definition.defaultValue;
      }
      if (raw < definition.min || raw > definition.max) {
        issues.push(
          issue("parameter_out_of_range", "error", definition.key, {
            min: definition.min,
            max: definition.max,
          }),
        );
      }
      return round(raw);
    }
    case "boolean":
      if (typeof raw !== "boolean") {
        issues.push(issue("parameter_not_boolean", "error", definition.key));
        return definition.defaultValue;
      }
      return raw;
    case "select":
      if (
        typeof raw !== "string" ||
        raw.length > MAX_IDENTIFIER_LENGTH ||
        !definition.options.some((option) => option.value === raw)
      ) {
        issues.push(issue("parameter_invalid_option", "error", definition.key));
        return definition.defaultValue;
      }
      return raw;
    case "text":
      if (typeof raw !== "string") {
        issues.push(issue("parameter_not_text", "error", definition.key));
        return definition.defaultValue;
      }
      if (
        raw.length > definition.maxLength ||
        (definition.minLength !== undefined && raw.length < definition.minLength)
      ) {
        issues.push(issue("parameter_text_length", "error", definition.key));
        return definition.defaultValue;
      }
      if (definition.allowedPattern && !new RegExp(definition.allowedPattern, "u").test(raw)) {
        issues.push(issue("parameter_text_characters", "error", definition.key));
      }
      return raw.normalize("NFC");
    case "material":
    case "colour":
    case "image":
      if (typeof raw !== "string") {
        issues.push(issue("parameter_not_identifier", "error", definition.key));
        return definition.defaultValue;
      }
      if (raw.length > MAX_IDENTIFIER_LENGTH) {
        issues.push(issue("parameter_identifier_length", "error", definition.key));
        return definition.defaultValue;
      }
      return raw;
    case "number-list":
      if (!Array.isArray(raw)) {
        issues.push(issue("parameter_not_number_list", "error", definition.key));
        return definition.defaultValue;
      }
      if (raw.length < definition.minItems || raw.length > definition.maxItems) {
        issues.push(issue("parameter_item_count", "error", definition.key));
        if (raw.length > definition.maxItems) return definition.defaultValue;
      }
      if (raw.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
        issues.push(issue("parameter_not_number_list", "error", definition.key));
        return definition.defaultValue;
      }
      if (raw.some((value) => value < definition.itemMin || value > definition.itemMax)) {
        issues.push(issue("parameter_list_item_out_of_range", "error", definition.key));
      }
      return raw.map((value) => round(value));
    case "repeating-group":
      return normalizeRepeatingGroup(definition, raw, issues);
    case "position":
      return normalizePosition(definition, raw, issues);
  }
}

function normalizeRepeatingGroup(
  definition: Extract<PartBuilderParameterDefinition, { kind: "repeating-group" }>,
  raw: unknown,
  issues: PartBuilderValidationIssue[],
): readonly PartBuilderObject[] | undefined {
  if (!Array.isArray(raw)) {
    issues.push(issue("parameter_not_group", "error", definition.key));
    return definition.defaultValue;
  }
  if (raw.length < definition.minItems || raw.length > definition.maxItems) {
    issues.push(issue("parameter_item_count", "error", definition.key));
    if (raw.length > definition.maxItems) return definition.defaultValue;
  }
  if (raw.some((value) => !isPlainRecord(value))) {
    issues.push(issue("parameter_not_group", "error", definition.key));
    return definition.defaultValue;
  }
  return raw.map((item, index) => {
    const source = item as Readonly<Record<string, unknown>>;
    const normalized: Record<string, string | number | boolean> = {};
    for (const field of definition.fields) {
      const value = source[field.key] ?? field.defaultValue;
      if (field.kind === "number") {
        if (typeof value !== "number" || !Number.isFinite(value)) {
          issues.push(issue("group_field_not_number", "error", definition.key, { index }));
          normalized[field.key] = Number(field.defaultValue);
        } else {
          if (
            (field.min !== undefined && value < field.min) ||
            (field.max !== undefined && value > field.max)
          ) {
            issues.push(issue("group_field_out_of_range", "error", definition.key, { index }));
          }
          normalized[field.key] = round(value);
        }
      } else if (field.kind === "boolean") {
        if (typeof value !== "boolean") {
          issues.push(issue("group_field_not_boolean", "error", definition.key, { index }));
          normalized[field.key] = Boolean(field.defaultValue);
        } else normalized[field.key] = value;
      } else {
        if (typeof value !== "string" || !field.options?.includes(value)) {
          issues.push(issue("group_field_invalid_option", "error", definition.key, { index }));
          normalized[field.key] = String(field.defaultValue);
        } else normalized[field.key] = value;
      }
    }
    return normalized;
  });
}

function normalizePosition(
  definition: Extract<PartBuilderParameterDefinition, { kind: "position" }>,
  raw: unknown,
  issues: PartBuilderValidationIssue[],
): readonly PartBuilderObject[] | undefined {
  if (!Array.isArray(raw)) {
    issues.push(issue("parameter_not_position_list", "error", definition.key));
    return definition.defaultValue;
  }
  if (raw.length < definition.minItems || raw.length > definition.maxItems) {
    issues.push(issue("parameter_item_count", "error", definition.key));
    if (raw.length > definition.maxItems) return definition.defaultValue;
  }
  if (raw.some((value) => !isPlainRecord(value))) {
    issues.push(issue("parameter_not_position_list", "error", definition.key));
    return definition.defaultValue;
  }
  return raw.map((item, index) => {
    const source = item as Readonly<Record<string, unknown>>;
    const normalized: Record<string, number> = {};
    for (const axis of definition.axes) {
      const value = source[axis];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        issues.push(issue("position_axis_invalid", "error", definition.key, { index }));
        normalized[axis] = 0;
      } else normalized[axis] = round(value);
    }
    return normalized;
  });
}

function defaultValue(definition: PartBuilderParameterDefinition): PartBuilderParameterValue {
  return definition.defaultValue;
}

function cloneValue(value: PartBuilderParameterValue): PartBuilderParameterValue {
  if (!Array.isArray(value)) return value;
  if (value.every((entry) => typeof entry !== "object" || entry === null))
    return [...value] as readonly number[] | readonly string[];
  return value.map((entry) => ({ ...entry })) as PartBuilderParameterValue;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function round(value: number): number {
  return Number(value.toFixed(6));
}

function issue(
  code: string,
  severity: PartBuilderValidationIssue["severity"],
  parameter?: string,
  values?: Readonly<Record<string, string | number>>,
): PartBuilderValidationIssue {
  return {
    code,
    severity,
    ...(parameter === undefined ? {} : { parameter }),
    ...(values === undefined ? {} : { values }),
  };
}

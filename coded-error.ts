/**
 * The shared contract for a failure that crosses a module boundary.
 *
 * A module raises a subclass that carries a stable machine `code`. A boundary
 * (an HTTP route, an MCP tool, another module) decides on that code through
 * `errorCode` or a module guard, and never parses `message`. The message stays
 * the code by default, so logs and existing responses read the same value.
 *
 * Recognition uses a registered symbol rather than `instanceof`: Next can load
 * two copies of one module (the instrumentation bundle and a route bundle) in a
 * single runtime, and an error raised by one copy must still be recognised by
 * the other.
 */
const codedErrorBrand = Symbol.for("omnitechs.coded-error");

export abstract class CodedError<Code extends string = string> extends Error {
  readonly [codedErrorBrand] = true;

  constructor(
    readonly code: Code,
    message: string = code,
  ) {
    super(message);
  }
}

/** True for an error raised through the shared contract, from any module. */
export function isCodedError(error: unknown): error is CodedError {
  return (
    error instanceof Error &&
    codedErrorBrand in error &&
    error[codedErrorBrand] === true &&
    "code" in error &&
    typeof error.code === "string"
  );
}

/** The machine code of a coded error; null for anything else, whatever its message says. */
export function errorCode(error: unknown): string | null {
  return isCodedError(error) ? error.code : null;
}

/**
 * True for a coded error whose class is called `name`, optionally with one of
 * `codes`. Module guards build on this so they also hold across bundle copies.
 */
export function isNamedCodedError(
  error: unknown,
  name: string,
  codes: readonly string[] = [],
): error is CodedError {
  return (
    isCodedError(error) && error.name === name && (codes.length === 0 || codes.includes(error.code))
  );
}

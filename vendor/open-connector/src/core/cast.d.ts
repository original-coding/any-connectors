/**
 * Error factory used by strict cast helpers.
 */
export type CastErrorFactory = (message: string) => Error;
/**
 * Default error raised by strict cast helpers.
 */
export declare class CastError extends Error {
}
/**
 * Return a shallow copy without undefined values. Example:
 * `compactObject({ a: 1, b: undefined }) => { a: 1 }`.
 */
export declare function compactObject<T extends Record<string, unknown>>(input: T): Partial<T>;
/**
 * Return a trimmed string when the value is a non-empty string. Examples:
 * `optionalString(" x ") => "x"`, `optionalString(" ") => undefined`,
 * `optionalString(1) => undefined`.
 */
export declare function optionalString(value: unknown): string | undefined;
/**
 * Return a string exactly as provided, including empty strings and surrounding whitespace. Examples:
 * `optionalRawString(" x ") => " x "`, `optionalRawString(1) => undefined`.
 */
export declare function optionalRawString(value: unknown): string | undefined;
/**
 * Return a string exactly as provided, including empty strings and surrounding whitespace, or throw.
 */
export declare function requiredRawString(value: unknown, fieldName: string, createError?: CastErrorFactory): string;
/**
 * Return a string or throw a caller-provided error. Examples:
 * `requiredString(" x ", "name") => "x"`, `requiredString("", "name")` throws.
 */
export declare function requiredString(value: unknown, fieldName: string, createError?: CastErrorFactory): string;
/**
 * Return a finite number or throw a caller-provided error. Examples:
 * `requiredNumber(1.5, "weight") => 1.5`; `requiredNumber("x", "weight")` throws.
 */
export declare function requiredNumber(value: unknown, fieldName: string, createError?: CastErrorFactory): number;
/**
 * Decode a strict non-empty Base64 string into bytes, or throw.
 */
export declare function base64Bytes(value: unknown, fieldName: string, createError?: CastErrorFactory): Uint8Array<ArrayBuffer>;
/**
 * Return a plain object record when the value can be used as JSON object data. Examples:
 * `optionalRecord({ a: 1 }) => { a: 1 }`, `optionalRecord([]) => undefined`.
 */
export declare function optionalRecord(value: unknown): Record<string, unknown> | undefined;
/**
 * Return a plain object record or throw a caller-provided error. Examples:
 * `requiredRecord({ a: 1 }, "body") => { a: 1 }`, `requiredRecord([], "body")` throws.
 */
export declare function requiredRecord(value: unknown, fieldName: string, createError?: CastErrorFactory): Record<string, unknown>;
/**
 * Keep only non-empty string values and trim them. Example:
 * `stringRecord({ a: " x ", b: 1, c: "" }) => { a: "x" }`.
 */
export declare function stringRecord(input: Record<string, unknown>): Record<string, string>;
/**
 * Return every array item converted with `String`, or throw. Examples:
 * `stringArray([1, "x"], "ids") => ["1", "x"]`, `stringArray("x", "ids")` throws.
 */
export declare function stringArray(value: unknown, fieldName: string, createError?: CastErrorFactory): string[];
/**
 * Return an array only when every item is already a string, or throw.
 * Unlike `stringArray`, this helper does not coerce scalar values.
 */
export declare function requiredStringArray(value: unknown, fieldName: string, createError?: CastErrorFactory): string[];
/**
 * Return an array only when every item is already a string. Invalid or absent
 * values return undefined.
 */
export declare function optionalStringArray(value: unknown): string[] | undefined;
/**
 * Return every array item as a plain object record, or throw. Examples:
 * `objectArray([{ a: 1 }], "items") => [{ a: 1 }]`, `objectArray([1], "items")` throws.
 */
export declare function objectArray(value: unknown, fieldName: string, createError?: CastErrorFactory): Array<Record<string, unknown>>;
/**
 * Return every array item as a plain object record, or an empty array when the
 * value is absent or not an array. Examples:
 * `optionalObjectArray([{ a: 1 }]) => [{ a: 1 }]`, `optionalObjectArray(null) => []`.
 */
export declare function optionalObjectArray(value: unknown, fieldName?: string, createError?: CastErrorFactory): Array<Record<string, unknown>>;
/**
 * Return a scalar value as a string when it is a string, number, or boolean.
 * Empty strings are preserved for APIs that distinguish them from omission.
 */
export declare function optionalScalarString(value: unknown): string | undefined;
/**
 * Return an integer if the value is already an integer number. Examples:
 * `optionalInteger(1) => 1`, `optionalInteger("1") => undefined`.
 */
export declare function optionalInteger(value: unknown): number | undefined;
/**
 * Return a finite number if the value is already a number. Examples:
 * `optionalNumber(1.2) => 1.2`, `optionalNumber("1") => undefined`.
 */
export declare function optionalNumber(value: unknown): number | undefined;
/**
 * Return a finite number from a number or numeric string when present. Examples:
 * `optionalNumberLike("1.5") => 1.5`, `optionalNumberLike("x") => undefined`.
 *
 * A blank or whitespace-only string is reported as missing rather than parsed, because
 * `Number(" ")` is `0` and a blank field would otherwise surface as a real zero.
 */
export declare function optionalNumberLike(value: unknown): number | undefined;
/**
 * Return an integer from a number or numeric string. Examples:
 * `integer("2", "count") => 2`, `integer("x", "count")` throws.
 *
 * A blank or whitespace-only string is rejected rather than parsed as zero.
 */
export declare function integer(value: unknown, fieldName: string, createError?: CastErrorFactory): number;
/**
 * Return an integer from a number or numeric string when present. Examples:
 * `optionalIntegerLike("2", "count") => 2`, `optionalIntegerLike("", "count") => undefined`.
 *
 * A blank or whitespace-only string is reported as missing rather than parsed, because
 * `Number(" ")` is `0` and a blank field would otherwise surface as a real zero.
 */
export declare function optionalIntegerLike(value: unknown, fieldName: string, createError?: CastErrorFactory): number | undefined;
/**
 * Return an integer, null, or undefined when the value is not an integer. Examples:
 * `nullableInteger(null) => null`, `nullableInteger(1.2) => undefined`.
 */
export declare function nullableInteger(value: unknown): number | null | undefined;
/**
 * Return a boolean if the value is already boolean. Examples:
 * `optionalBoolean(false) => false`, `optionalBoolean(1) => undefined`.
 */
export declare function optionalBoolean(value: unknown): boolean | undefined;
/**
 * Return a boolean or throw a caller-provided error.
 */
export declare function requiredBoolean(value: unknown, fieldName: string, createError?: CastErrorFactory): boolean;
/**
 * Return a boolean or null when the value is not boolean.
 */
export declare function optionalBooleanOrNull(value: unknown): boolean | null;
/**
 * Pick the first present boolean from a record. Examples:
 * `pickOptionalBoolean({ a: false }, "a") => false`, missing keys return undefined.
 */
export declare function pickOptionalBoolean(input: Record<string, unknown>, ...keys: string[]): boolean | undefined;
/**
 * Pick the first non-empty string from a record. Examples:
 * `pickOptionalString({ a: " x " }, "a") => "x"`, empty strings are skipped.
 */
export declare function pickOptionalString(input: Record<string, unknown>, ...keys: string[]): string | undefined;
/**
 * Pick the first integer-like value from a record. Examples:
 * `pickOptionalInteger({ a: "2" }, "a") => 2`.
 */
export declare function pickOptionalInteger(input: Record<string, unknown>, ...keys: string[]): number | undefined;
/**
 * Return a string, null, or undefined when the value is not a string. Examples:
 * `nullableString(null) => null`, `nullableString(" x ") => "x"`,
 * `nullableString(1) => undefined`.
 */
export declare function nullableString(value: unknown): string | null | undefined;
/**
 * Return a string exactly as provided, null, or undefined when the value is not a string. Examples:
 * `nullableRawString(null) => null`, `nullableRawString("") => ""`, `nullableRawString(1) => undefined`.
 */
export declare function nullableRawString(value: unknown): string | null | undefined;
/**
 * Return a boolean, null, or undefined when the value is not a boolean. Examples:
 * `nullableBoolean(null) => null`, `nullableBoolean(false) => false`, `nullableBoolean("true") => undefined`.
 */
export declare function nullableBoolean(value: unknown): boolean | null | undefined;
/**
 * Return a string or null when the value is not a string.
 */
export declare function optionalStringOrNull(value: unknown): string | null;
/**
 * Return an integer from an integer number or numeric string, or null. Examples:
 * `optionalIntegerOrNull("2") => 2`, `optionalIntegerOrNull("") => null`.
 *
 * A blank string is reported as missing rather than parsed, because `Number("")`
 * is `0` and an empty field would otherwise reach a provider as a real zero.
 */
export declare function optionalIntegerOrNull(value: unknown): number | null;
/**
 * Return a positive integer from a number or numeric string. Examples:
 * `positiveInteger("2", "page") => 2`, `positiveInteger(0, "page")` throws.
 */
export declare function positiveInteger(value: unknown, fieldName: string, createError?: CastErrorFactory): number;
/**
 * Return the value when it is an array, otherwise an empty array. Example:
 * `looseArray([1]) => [1]`, `looseArray("x") => []`.
 */
export declare function looseArray(value: unknown): unknown[];
/**
 * Return a string exactly as provided, or `null` for any other value. Examples:
 * `rawStringOrNull("") => ""`, `rawStringOrNull(1) => null`.
 */
export declare function rawStringOrNull(value: unknown): string | null;
/**
 * Return a plain object record, or an empty record for any other value. Example:
 * `recordOrEmpty([]) => {}`.
 */
export declare function recordOrEmpty(value: unknown): Record<string, unknown>;
/**
 * Return a boolean rendered as `"true"` / `"false"` for query parameters, or
 * undefined for any other value.
 */
export declare function booleanString(value: unknown): string | undefined;
/** Require an array while preserving provider-defined element shapes. */
export declare function requiredArray(value: unknown, fieldName: string, createError?: CastErrorFactory): unknown[];

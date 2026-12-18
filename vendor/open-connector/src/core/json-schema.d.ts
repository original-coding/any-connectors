import type { JsonSchema } from "./types.ts";
/**
 * Options shared by primitive JSON Schema helper functions.
 */
type JsonSchemaOptions = {
    description?: string;
    default?: unknown;
    format?: string;
    not?: JsonSchema;
};
type ObjectOptions = JsonSchemaOptions & {
    required?: string[];
    optional?: readonly string[];
    additionalProperties?: boolean | JsonSchema;
    defs?: Record<string, JsonSchema>;
    minProperties?: number;
    maxProperties?: number;
    propertyNames?: JsonSchema;
    dependentRequired?: Record<string, readonly string[]>;
    allOf?: JsonSchema[];
    anyOf?: JsonSchema[];
    oneOf?: JsonSchema[];
};
type ArrayOptions = JsonSchemaOptions & {
    minItems?: number;
    maxItems?: number;
    uniqueItems?: boolean;
    itemDescription?: string;
};
type StringOptions = JsonSchemaOptions & {
    minLength?: number;
    maxLength?: number;
    pattern?: string;
};
type NumberOptions = JsonSchemaOptions & {
    minimum?: number;
    maximum?: number;
    exclusiveMinimum?: number;
    exclusiveMaximum?: number;
    multipleOf?: number;
};
/**
 * JSON Schema helpers for provider action contracts.
 *
 * Provider definitions should use these helpers for common schema shapes and
 * drop to plain JSON Schema objects only for provider-specific edge cases.
 */
export declare const jsonSchema: {
    object(propertiesOrDescription: Record<string, JsonSchema> | string, optionsOrProperties?: ObjectOptions | Record<string, JsonSchema>, maybeOptions?: ObjectOptions): JsonSchema;
    requiredObject(description: string, properties: Record<string, JsonSchema>): JsonSchema;
    looseRequiredObject(description: string, properties: Record<string, JsonSchema>, options?: {
        optional?: readonly string[];
    }): JsonSchema;
    array(itemsOrDescription: JsonSchema | string, optionsOrItems?: ArrayOptions | JsonSchema, maybeOptions?: ArrayOptions): JsonSchema;
    string(optionsOrDescription?: StringOptions | string, maybeOptions?: Omit<StringOptions, "description">): JsonSchema;
    nonEmptyString(description: string, options?: Omit<StringOptions, "description" | "minLength">): JsonSchema;
    nonWhitespaceString(description: string, options?: Omit<StringOptions, "description" | "minLength" | "pattern">): JsonSchema;
    unknown(description: string): JsonSchema;
    url(description: string): JsonSchema;
    email(description: string, options?: Omit<StringOptions, "description" | "format">): JsonSchema;
    nullableString(description: string, options?: Omit<StringOptions, "description">): JsonSchema;
    nullableInteger(description: string, options?: Omit<NumberOptions, "description">): JsonSchema;
    nullableNumber(description: string, options?: Omit<NumberOptions, "description">): JsonSchema;
    nullableBoolean(description: string, options?: Omit<JsonSchemaOptions, "description">): JsonSchema;
    dateTime(description: string): JsonSchema;
    date(description: string, options?: Omit<StringOptions, "description" | "format">): JsonSchema;
    uuid(description: string): JsonSchema;
    stringPattern(pattern: string, options?: JsonSchemaOptions): JsonSchema;
    stringEnum(valuesOrDescription: readonly string[] | string, optionsOrValues?: JsonSchemaOptions | readonly string[], maybeOptions?: JsonSchemaOptions): JsonSchema;
    integer(optionsOrDescription?: NumberOptions | string, maybeOptions?: Omit<NumberOptions, "description">): JsonSchema;
    positiveInteger(description: string, options?: Omit<NumberOptions, "description" | "minimum">): JsonSchema;
    nonNegativeInteger(description: string, options?: Omit<NumberOptions, "description" | "minimum">): JsonSchema;
    number(optionsOrDescription?: NumberOptions | string, maybeOptions?: Omit<NumberOptions, "description">): JsonSchema;
    boolean(optionsOrDescription?: JsonSchemaOptions | string): JsonSchema;
    literal(value: string | number | boolean | null, options?: JsonSchemaOptions): JsonSchema;
    optional(schema: JsonSchema): JsonSchema;
    describe(schema: JsonSchema, description: string): JsonSchema;
    withDefault(schema: JsonSchema, defaultValue: unknown): JsonSchema;
    withExamples(schema: JsonSchema, examples: readonly unknown[]): JsonSchema;
    withEnum(schema: JsonSchema, values: readonly unknown[]): JsonSchema;
    /** Require at least one named property while preserving the base object schema. */
    requireAnyProperty(schema: JsonSchema, propertyNames: readonly [string, ...string[]]): JsonSchema;
    /** Require exactly one named property while preserving the base object schema. */
    requireExactlyOneProperty(schema: JsonSchema, propertyNames: readonly [string, ...string[]]): JsonSchema;
    tuple(items: JsonSchema[], options?: JsonSchemaOptions): JsonSchema;
    anyOf(schemasOrDescription: JsonSchema[] | string, optionsOrSchemas?: JsonSchemaOptions | JsonSchema[]): JsonSchema;
    union(schemas: JsonSchema[], options?: JsonSchemaOptions): JsonSchema;
    oneOf(schemas: JsonSchema[], options?: JsonSchemaOptions): JsonSchema;
    nullable(schema: JsonSchema): JsonSchema;
    ref(ref: string, options?: JsonSchemaOptions): JsonSchema;
    record(valuesOrDescription: JsonSchema | boolean | string, optionsOrValues?: JsonSchemaOptions | JsonSchema | boolean): JsonSchema;
    looseObject(propertiesOrDescription?: Record<string, JsonSchema> | string, optionsOrProperties?: ObjectOptions | Record<string, JsonSchema>, maybeOptions?: ObjectOptions): JsonSchema;
    unknownObject(description: string): JsonSchema;
    stringArray(description: string, options?: Omit<ArrayOptions, "description">): JsonSchema;
    transitFile(description?: string): JsonSchema;
    actionInput(properties: Record<string, JsonSchema>, required?: string[], description?: string): JsonSchema;
    actionOutput(properties: Record<string, JsonSchema>, description?: string, required?: string[]): JsonSchema;
};
/**
 * Short alias for provider schema definitions.
 */
export declare const s: typeof jsonSchema;
/**
 * Render a schema's value domain as the short type label shown to agents, for
 * example `string`, `"a" | "b"` for an enum, or the literal for a `const`.
 */
export declare function describeSchemaType(schema: JsonSchema | undefined): string;
/** Read an object schema's `properties` map, tolerating a missing or malformed value (including an array). */
export declare function readSchemaProperties(schema: JsonSchema): Record<string, JsonSchema>;
/** Read an object schema's `required` property names, tolerating a missing or malformed value. */
export declare function readSchemaRequired(schema: JsonSchema): string[];
export {};

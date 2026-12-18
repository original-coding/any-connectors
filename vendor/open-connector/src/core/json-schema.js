const optionalSchemas = new WeakSet();
/**
 * JSON Schema helpers for provider action contracts.
 *
 * Provider definitions should use these helpers for common schema shapes and
 * drop to plain JSON Schema objects only for provider-specific edge cases.
 */
export const jsonSchema = {
    object(propertiesOrDescription, optionsOrProperties = {}, maybeOptions = {}) {
        const properties = typeof propertiesOrDescription === "string"
            ? optionsOrProperties
            : propertiesOrDescription;
        const options = typeof propertiesOrDescription === "string"
            ? { ...maybeOptions, description: propertiesOrDescription }
            : optionsOrProperties;
        const required = options.required ??
            (options.optional
                ? Object.keys(properties).filter((key) => !options.optional?.includes(key) && !optionalSchemas.has(properties[key]))
                : Object.values(properties).some((schema) => optionalSchemas.has(schema))
                    ? Object.keys(properties).filter((key) => !optionalSchemas.has(properties[key]))
                    : undefined);
        const schema = {
            type: "object",
            properties,
            additionalProperties: options.additionalProperties ?? false,
        };
        if (required && required.length > 0)
            schema.required = required;
        if (options.defs)
            schema.$defs = options.defs;
        for (const key of [
            "minProperties",
            "maxProperties",
            "propertyNames",
            "dependentRequired",
            "allOf",
            "anyOf",
            "oneOf",
        ]) {
            if (options[key] !== undefined)
                schema[key] = options[key];
        }
        return withOptions(schema, options);
    },
    requiredObject(description, properties) {
        return this.object(properties, {
            required: Object.keys(properties).filter((key) => !optionalSchemas.has(properties[key])),
            description,
        });
    },
    looseRequiredObject(description, properties, options = {}) {
        return this.object(description, properties, {
            optional: options.optional ?? [],
            additionalProperties: true,
        });
    },
    array(itemsOrDescription, optionsOrItems = {}, maybeOptions = {}) {
        const items = typeof itemsOrDescription === "string" ? optionsOrItems : itemsOrDescription;
        const options = typeof itemsOrDescription === "string"
            ? { ...maybeOptions, description: itemsOrDescription }
            : optionsOrItems;
        const schema = { type: "array", items };
        withOptions(schema, options);
        if (options.minItems != null)
            schema.minItems = options.minItems;
        if (options.maxItems != null)
            schema.maxItems = options.maxItems;
        if (options.uniqueItems != null)
            schema.uniqueItems = options.uniqueItems;
        return schema;
    },
    string(optionsOrDescription = {}, maybeOptions = {}) {
        const options = typeof optionsOrDescription === "string"
            ? { ...maybeOptions, description: optionsOrDescription }
            : optionsOrDescription;
        const schema = { type: "string" };
        if (options.minLength != null)
            schema.minLength = options.minLength;
        if (options.maxLength != null)
            schema.maxLength = options.maxLength;
        withOptions(schema, options);
        if (options.pattern != null)
            schema.pattern = options.pattern;
        return schema;
    },
    nonEmptyString(description, options = {}) {
        return this.string({ ...options, minLength: 1, description });
    },
    nonWhitespaceString(description, options = {}) {
        return this.string({ ...options, minLength: 1, pattern: "\\S", description });
    },
    unknown(description) {
        return { description };
    },
    url(description) {
        return this.string({ format: "uri", description });
    },
    email(description, options = {}) {
        return this.string({ ...options, format: "email", description });
    },
    nullableString(description, options = {}) {
        return this.nullable(this.string({ ...options, description }));
    },
    nullableInteger(description, options = {}) {
        return this.nullable(this.integer({ ...options, description }));
    },
    nullableNumber(description, options = {}) {
        return this.nullable(this.number({ ...options, description }));
    },
    nullableBoolean(description, options = {}) {
        return this.nullable(this.boolean({ ...options, description }));
    },
    dateTime(description) {
        return this.string({ format: "date-time", description });
    },
    date(description, options = {}) {
        return this.string({ ...options, format: "date", description });
    },
    uuid(description) {
        return this.string({ format: "uuid", description });
    },
    stringPattern(pattern, options = {}) {
        return withOptions({ type: "string", pattern }, options);
    },
    stringEnum(valuesOrDescription, optionsOrValues = {}, maybeOptions = {}) {
        const values = typeof valuesOrDescription === "string" ? optionsOrValues : valuesOrDescription;
        const options = typeof valuesOrDescription === "string"
            ? { ...maybeOptions, description: valuesOrDescription }
            : optionsOrValues;
        return withOptions({ type: "string", enum: values }, options);
    },
    integer(optionsOrDescription = {}, maybeOptions = {}) {
        const options = typeof optionsOrDescription === "string"
            ? { ...maybeOptions, description: optionsOrDescription }
            : optionsOrDescription;
        const schema = { type: "integer" };
        if (options.minimum != null)
            schema.minimum = options.minimum;
        if (options.maximum != null)
            schema.maximum = options.maximum;
        if (options.exclusiveMinimum != null)
            schema.exclusiveMinimum = options.exclusiveMinimum;
        if (options.exclusiveMaximum != null)
            schema.exclusiveMaximum = options.exclusiveMaximum;
        if (options.multipleOf != null)
            schema.multipleOf = options.multipleOf;
        return withOptions(schema, options);
    },
    positiveInteger(description, options = {}) {
        return this.integer({ ...options, minimum: 1, description });
    },
    nonNegativeInteger(description, options = {}) {
        return this.integer({ ...options, minimum: 0, description });
    },
    number(optionsOrDescription = {}, maybeOptions = {}) {
        const options = typeof optionsOrDescription === "string"
            ? { ...maybeOptions, description: optionsOrDescription }
            : optionsOrDescription;
        const schema = { type: "number" };
        if (options.minimum != null)
            schema.minimum = options.minimum;
        if (options.maximum != null)
            schema.maximum = options.maximum;
        if (options.exclusiveMinimum != null)
            schema.exclusiveMinimum = options.exclusiveMinimum;
        if (options.exclusiveMaximum != null)
            schema.exclusiveMaximum = options.exclusiveMaximum;
        if (options.multipleOf != null)
            schema.multipleOf = options.multipleOf;
        return withOptions(schema, options);
    },
    boolean(optionsOrDescription = {}) {
        const options = typeof optionsOrDescription === "string" ? { description: optionsOrDescription } : optionsOrDescription;
        return withOptions({ type: "boolean" }, options);
    },
    literal(value, options = {}) {
        return withOptions({ const: value, type: value === null ? "null" : typeof value }, options);
    },
    optional(schema) {
        const optionalSchema = { ...schema };
        optionalSchemas.add(optionalSchema);
        return optionalSchema;
    },
    describe(schema, description) {
        return cloneSchema(schema, { description });
    },
    withDefault(schema, defaultValue) {
        return cloneSchema(schema, { default: defaultValue });
    },
    withExamples(schema, examples) {
        return cloneSchema(schema, { examples: [...examples] });
    },
    withEnum(schema, values) {
        return cloneSchema(schema, { enum: [...values] });
    },
    /** Require at least one named property while preserving the base object schema. */
    requireAnyProperty(schema, propertyNames) {
        return cloneSchema(schema, {
            anyOf: propertyNames.map((propertyName) => ({ required: [propertyName] })),
        });
    },
    /** Require exactly one named property while preserving the base object schema. */
    requireExactlyOneProperty(schema, propertyNames) {
        return cloneSchema(schema, {
            oneOf: propertyNames.map((propertyName) => ({ required: [propertyName] })),
        });
    },
    tuple(items, options = {}) {
        return withOptions({
            type: "array",
            prefixItems: items,
            minItems: items.length,
            maxItems: items.length,
        }, options);
    },
    anyOf(schemasOrDescription, optionsOrSchemas = {}) {
        const schemas = typeof schemasOrDescription === "string" ? optionsOrSchemas : schemasOrDescription;
        const options = typeof schemasOrDescription === "string"
            ? { description: schemasOrDescription }
            : optionsOrSchemas;
        return withOptions({ anyOf: schemas }, options);
    },
    union(schemas, options = {}) {
        return withOptions({ anyOf: schemas }, options);
    },
    oneOf(schemas, options = {}) {
        return withOptions({ oneOf: schemas }, options);
    },
    nullable(schema) {
        const nullableSchema = { anyOf: [schema, { type: "null" }] };
        // Tool schemas and the action guide read a property's description from the
        // property schema itself, so surface the inner description on the wrapper.
        if (typeof schema.description === "string") {
            nullableSchema.description = schema.description;
        }
        return nullableSchema;
    },
    ref(ref, options = {}) {
        return withOptions({ $ref: ref }, options);
    },
    record(valuesOrDescription, optionsOrValues = {}) {
        const values = typeof valuesOrDescription === "string" ? optionsOrValues : valuesOrDescription;
        const options = typeof valuesOrDescription === "string"
            ? { description: valuesOrDescription }
            : optionsOrValues;
        return withOptions({ type: "object", additionalProperties: values }, options);
    },
    looseObject(propertiesOrDescription = {}, optionsOrProperties = {}, maybeOptions = {}) {
        const properties = typeof propertiesOrDescription === "string"
            ? optionsOrProperties
            : propertiesOrDescription;
        const resolvedOptions = typeof propertiesOrDescription === "string"
            ? {
                ...maybeOptions,
                description: propertiesOrDescription,
            }
            : optionsOrProperties;
        return this.object(properties, { ...resolvedOptions, additionalProperties: true });
    },
    unknownObject(description) {
        return {
            type: "object",
            additionalProperties: true,
            description,
        };
    },
    stringArray(description, options = {}) {
        const { itemDescription, ...arrayOptions } = options;
        return this.array(this.string({ minLength: 1, description: itemDescription }), {
            ...arrayOptions,
            description,
        });
    },
    transitFile(description = "A file previously uploaded to the local transit file API.") {
        return this.object({
            fileId: this.nonEmptyString("The transit file identifier returned by POST /api/files."),
            name: this.nonEmptyString("Optional filename override to send to the provider."),
            mimeType: this.nonEmptyString("Optional MIME type override to send to the provider."),
        }, { optional: ["name", "mimeType"], description });
    },
    actionInput(properties, required = [], description = "Action input.") {
        return this.object(properties, { required, description });
    },
    actionOutput(properties, description = "Action output.", required = Object.keys(properties)) {
        return this.object(properties, { required, description });
    },
};
function cloneSchema(schema, properties) {
    const clone = { ...schema, ...properties };
    if (optionalSchemas.has(schema))
        optionalSchemas.add(clone);
    return clone;
}
/**
 * Short alias for provider schema definitions.
 */
export const s = jsonSchema;
/**
 * Render a schema's value domain as the short type label shown to agents, for
 * example `string`, `"a" | "b"` for an enum, or the literal for a `const`.
 */
export function describeSchemaType(schema) {
    if (!schema) {
        return "unknown";
    }
    if (schema.const !== undefined) {
        return JSON.stringify(schema.const);
    }
    if (Array.isArray(schema.enum)) {
        return schema.enum.map((value) => JSON.stringify(value)).join(" | ");
    }
    if (Array.isArray(schema.anyOf)) {
        return schema.anyOf.map((value) => describeSchemaType(value)).join(" | ");
    }
    return typeof schema.type === "string" ? schema.type : "unknown";
}
/** Read an object schema's `properties` map, tolerating a missing or malformed value (including an array). */
export function readSchemaProperties(schema) {
    return schema.properties && typeof schema.properties === "object" && !Array.isArray(schema.properties)
        ? schema.properties
        : {};
}
/** Read an object schema's `required` property names, tolerating a missing or malformed value. */
export function readSchemaRequired(schema) {
    return Array.isArray(schema.required)
        ? schema.required.filter((value) => typeof value === "string")
        : [];
}
function withOptions(schema, options) {
    if (options.description)
        schema.description = options.description;
    if (options.default !== undefined)
        schema.default = options.default;
    if (options.format)
        schema.format = options.format;
    if (options.not !== undefined)
        schema.not = options.not;
    return schema;
}

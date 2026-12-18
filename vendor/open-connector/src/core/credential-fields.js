import { optionalRawString, optionalString } from "./cast.js";
/**
 * Normalize values after enforcing a provider field contract.
 * Custom credentials preserve secrets; API keys and OAuth configuration retain trimming.
 *
 * This keeps local connection APIs aligned with the public provider catalog:
 * callers may only submit fields declared by the provider, and required fields
 * must contain non-empty string values.
 */
export function normalizeCredentialValues(options) {
    const values = {};
    const fieldsByKey = new Map(options.fields.map((field) => [field.key, field]));
    for (const [key, value] of Object.entries(options.values)) {
        const field = fieldsByKey.get(key);
        const text = options.preserveSecrets && field?.secret ? optionalRawString(value) : optionalString(value);
        if (!text)
            continue;
        if (!field) {
            throw options.createError(`Unexpected credential field: ${key}.`);
        }
        values[key] = text;
    }
    for (const field of options.fields) {
        if (field.required && !values[field.key]) {
            throw options.createError(`${field.key} is required.`);
        }
    }
    return values;
}

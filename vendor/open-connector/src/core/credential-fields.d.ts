import type { CredentialDefinition } from "./types.ts";
/**
 * Error factory used when credential field validation fails.
 */
export type CredentialFieldErrorFactory = (message: string) => Error;
/**
 * Options for normalizing provider-declared credential fields.
 */
type NormalizeCredentialValuesOptions = {
    fields: CredentialDefinition[];
    values: Record<string, unknown>;
    createError: CredentialFieldErrorFactory;
    preserveSecrets?: boolean;
};
/**
 * Normalize values after enforcing a provider field contract.
 * Custom credentials preserve secrets; API keys and OAuth configuration retain trimming.
 *
 * This keeps local connection APIs aligned with the public provider catalog:
 * callers may only submit fields declared by the provider, and required fields
 * must contain non-empty string values.
 */
export declare function normalizeCredentialValues(options: NormalizeCredentialValuesOptions): Record<string, string>;
export {};

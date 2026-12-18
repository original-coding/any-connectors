import type { ActionDefinition } from "./types.ts";
import type { OutputUnit } from "@cfworker/json-schema";
/**
 * Result of validating an action input against its JSON Schema.
 */
export type ActionInputValidationResult = {
    valid: boolean;
    errors: OutputUnit[];
};
/**
 * Validate unknown user input against an action's declared input schema.
 */
export declare function validateActionInput(action: ActionDefinition, input: unknown): ActionInputValidationResult;

import { Validator } from "@cfworker/json-schema";
import { ExecutionError } from "../../core/execution-error.js";
export function resolveTriggerConfig(inputs, config, partial = false) {
    const fields = inputs.filter((input) => "handle" in input);
    const known = new Set(fields.map((field) => field.handle));
    if (Object.keys(config).some((key) => !known.has(key)))
        throw new ExecutionError("invalid_input", "Unknown Trigger configuration field.", "invalid_input");
    return Object.fromEntries(fields
        .filter((field) => !partial || config[field.handle] !== undefined || field.value !== undefined)
        .map((field) => {
        const value = config[field.handle] !== undefined ? config[field.handle] : (field.value ?? null);
        if (!(value === null && field.nullable) &&
            !new Validator(field.jsonSchema, "2020-12").validate(value).valid)
            throw new ExecutionError("invalid_input", `Invalid Trigger configuration: ${field.handle}`, "invalid_input");
        return [field.handle, value];
    }));
}

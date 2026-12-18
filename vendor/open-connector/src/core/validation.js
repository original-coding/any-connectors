import { Validator } from "@cfworker/json-schema";
const validators = new WeakMap();
/**
 * Validate unknown user input against an action's declared input schema.
 */
export function validateActionInput(action, input) {
    const result = validatorFor(action).validate(input);
    return {
        valid: result.valid,
        errors: result.errors,
    };
}
function validatorFor(action) {
    let validator = validators.get(action);
    if (validator === undefined) {
        // shortCircuit: false so one response lists every invalid property. Stopping
        // at the first keeps a caller fixing input one field per round trip.
        validator = new Validator(action.inputSchema, "2020-12", false);
        validators.set(action, validator);
    }
    return validator;
}

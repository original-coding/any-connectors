import { measureExecutionPhaseSync } from "./execution-timing.js";
import { validateActionInput } from "./validation.js";
export const unavailableActionExecutor = async () => ({
    ok: false,
    error: {
        code: "executor_unavailable",
        message: "Execution for this action is not available in the local runtime yet.",
    },
});
/**
 * Validate input and run a local executor for an action.
 *
 * When `executor` is undefined, the action is treated as catalog-only and a
 * stable `executor_unavailable` error is returned.
 */
export async function executeAction(action, executor, input, context) {
    if (!executor) {
        return unavailableActionExecutor(input, context);
    }
    const validation = measureExecutionPhaseSync("schemaMs", () => validateActionInput(action, input));
    if (!validation.valid) {
        return {
            ok: false,
            error: {
                code: "invalid_input",
                message: "Action input does not match the action schema.",
                details: validation.errors,
            },
        };
    }
    return executor(input, context);
}

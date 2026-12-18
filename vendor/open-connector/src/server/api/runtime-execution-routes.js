import { Hono } from "hono";
import { ConnectionError } from "../../connection-error.js";
import { HttpRequestError, readConnectionName, readJsonBody } from "./http-utils.js";
import { mapConnectionErrorStatus, serializeRuntimeActionResult, serializeRuntimeFailure, unknownActionFailure, writeRuntimeActionHttpResult, writeRuntimeFailure, } from "./runtime-api.js";
/** Action execution routes under /v1. */
export function createRuntimeExecutionRoutes({ catalog, actions, getPolicySnapshot, }) {
    const app = new Hono();
    const executeRuntimeAction = async (actionId, input, connectionName, policy, signal) => {
        try {
            const run = await actions.run({
                actionId,
                input,
                caller: "http",
                connectionName,
                policy,
                signal,
            });
            if (!run) {
                return serializeRuntimeFailure(unknownActionFailure(actionId));
            }
            return serializeRuntimeActionResult({
                actionId,
                failureKind: run.failureKind,
                retryAfter: run.retryAfter,
                result: run.result,
            });
        }
        catch (error) {
            if (error instanceof ConnectionError) {
                return serializeRuntimeFailure({
                    status: mapConnectionErrorStatus(error),
                    errorCode: error.code,
                    message: error.message,
                    meta: { actionId },
                });
            }
            throw error;
        }
    };
    app.post("/actions/:actionId", async (context) => {
        const actionId = context.req.param("actionId");
        const action = catalog.actionsById.get(actionId);
        if (!action) {
            return writeRuntimeFailure(context, unknownActionFailure(actionId));
        }
        const body = await readJsonBody(context);
        const input = body.input ?? {};
        let connectionName;
        try {
            connectionName = readConnectionName(context, body);
        }
        catch (error) {
            if (error instanceof HttpRequestError) {
                return writeRuntimeFailure(context, {
                    status: error.status,
                    errorCode: error.code,
                    message: error.message,
                    meta: { actionId },
                });
            }
            throw error;
        }
        let policy;
        try {
            policy = await getPolicySnapshot(context);
        }
        catch {
            return writeRuntimeFailure(context, {
                status: 500,
                errorCode: "internal_error",
                message: "Runtime policy is unavailable.",
                meta: { actionId },
            });
        }
        return writeRuntimeActionHttpResult(context, await executeRuntimeAction(actionId, input, connectionName, policy, context.req.raw.signal));
    });
    return app;
}

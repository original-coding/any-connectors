import { ConnectionError } from "../../connection-error.js";
import { ExecutionError, ExecutionPolicyError } from "../../core/execution-error.js";
import { getExecutionTimings, measureExecutionPhase, withExecutionTimings } from "../../core/execution-timing.js";
import { executeAction as executeProviderAction, unavailableActionExecutor } from "../../core/execution.js";
import { withRuntimeExecution } from "../../core/runtime-execution.js";
import { resolveExecutionTarget } from "../../execution-target.js";
import { ProviderDispatchRequestError, toProviderExecutionError, withProviderHttpDispatchResult, } from "../../providers/provider-runtime.js";
/**
 * Shared execution boundary for HTTP and MCP callers.
 *
 * The minimal runtime keeps no run history: executions are not persisted to
 * the `runs` table and results carry no execution or audit identifiers.
 */
export class ActionRunner {
    options;
    constructor(options) {
        this.options = options;
    }
    async run(input) {
        const action = this.options.catalog.actionsById.get(input.actionId);
        const run = () => this.runAction(input);
        return withRuntimeExecution(this.options, { operation: "action", service: action?.service, actionId: action?.id }, () => (this.options.logger ? withExecutionTimings(run) : run()));
    }
    async runAction(input) {
        const action = this.options.catalog.actionsById.get(input.actionId);
        if (!action) {
            this.options.logger?.warn({
                actionId: input.actionId,
                caller: input.caller,
                errorCode: "unknown_action",
            }, "action run rejected");
            return undefined;
        }
        const logContext = {
            actionId: action.id,
            service: action.service,
            caller: input.caller,
            requestId: getExecutionTimings()?.requestId,
        };
        this.options.logger?.info(logContext, "action run started");
        const startedAtMs = Date.now();
        let policy = input.policy.evaluate(action);
        let connection;
        let result;
        let failureKind;
        let retryAfter;
        if (!policy.allowed) {
            result = { ok: false, error: { code: policy.code, message: policy.message } };
        }
        else if (input.signal?.aborted) {
            result = cancelledExecutionResult();
        }
        else {
            try {
                const definition = await measureExecutionPhase("schemaMs", () => this.options.catalog.getAction(action.id));
                if (!definition)
                    throw new ExecutionError("unknown_action", `Unknown action: ${action.id}`, "not_found");
                input.signal?.throwIfAborted();
                result = await executeProviderAction(definition, async (actionInput, context) => {
                    connection = await resolveExecutionTarget({
                        connections: this.options.connections,
                        service: action.service,
                        connectionName: input.connectionName,
                        operation: "action",
                        actionId: action.id,
                        policy: input.policy,
                        signal: input.signal,
                    });
                    const executor = action.execution.locallyExecutable && connection.kind === "local"
                        ? await measureExecutionPhase("executorLoadMs", () => this.options.providerLoader.loadActionExecutor(action.service, action.id, this.options.catalog.providers.find((provider) => provider.service === action.service)
                            ?.displayName))
                        : undefined;
                    input.signal?.throwIfAborted();
                    const target = connection;
                    return measureExecutionPhase("providerMs", () => withProviderHttpDispatchResult({
                        operation: "action",
                        service: action.service,
                        actionId: action.id,
                        connectionId: target.summary?.id,
                        connectionName: target.summary?.connectionName,
                    }, async () => {
                        if (target.kind !== "local")
                            throw new ExecutionError("connection_not_found", "Only local default connections are supported.", "not_found");
                        return (executor ?? unavailableActionExecutor)(actionInput, context);
                    }, this.options.providerHttpDispatch));
                }, input.input, this.createExecutionContext(async (service) => (connection?.kind === "local" ? connection.getCredential(service) : undefined), input.signal));
                if (input.signal?.aborted) {
                    result = cancelledExecutionResult();
                }
            }
            catch (error) {
                if (input.signal?.aborted) {
                    result = cancelledExecutionResult();
                }
                else if (error instanceof ExecutionError) {
                    failureKind = error.kind;
                    if (error instanceof ExecutionPolicyError)
                        policy = error.decision;
                    result = { ok: false, error: { code: error.code, message: error.message } };
                }
                else if (error instanceof ProviderDispatchRequestError) {
                    result = toProviderExecutionError(error, error.message);
                }
                else {
                    result = error instanceof ConnectionError
                        ? { ok: false, error: { code: error.code, message: error.message } }
                        : {
                            ok: false,
                            error: { code: "internal_error", message: "Action execution failed unexpectedly." },
                        };
                }
            }
        }
        const durationMs = Date.now() - startedAtMs;
        const completedLogContext = {
            ...logContext,
            connectionId: connection?.summary?.id,
            durationMs,
            ok: result.ok,
            errorCode: result.error?.code,
            timings: getExecutionTimings(),
        };
        if (result.ok) {
            this.options.logger?.info(completedLogContext, "action run completed");
        }
        else if (result.error?.code === "execution_cancelled") {
            this.options.logger?.info(completedLogContext, "action run cancelled");
        }
        else {
            this.options.logger?.warn(completedLogContext, "action run failed");
        }
        return {
            failureKind,
            retryAfter,
            result,
        };
    }
    createExecutionContext(getCredential, signal) {
        return {
            getCredential,
            signal,
            logger: this.options.logger,
        };
    }
}
function cancelledExecutionResult() {
    return {
        ok: false,
        error: {
            code: "execution_cancelled",
            message: "Action execution was cancelled.",
        },
    };
}

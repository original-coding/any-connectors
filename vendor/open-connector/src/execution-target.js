import { ConnectionError } from "./connection-error.js";
import { waitForSignal } from "./core/cancellation.js";
import { connectionExecutionError, ExecutionError, ExecutionPolicyError } from "./core/execution-error.js";
import { measureExecutionPhase } from "./core/execution-timing.js";
export async function resolveExecutionTarget(input) {
    return measureExecutionPhase("credentialMs", async () => {
        const authorize = (summary) => {
            if (input.operation !== "trigger" && summary?.authType === "no_auth")
                return;
            const decision = input.policy?.evaluateConnection(summary);
            if (decision && !decision.allowed)
                throw new ExecutionPolicyError(decision);
        };
        try {
            input.signal?.throwIfAborted();
            const summary = await input.connections.getConnectionSummary(input.service, input.connectionName);
            input.signal?.throwIfAborted();
            authorize(summary);
            const connection = await waitForSignal(input.connections.resolveConnection(input.service, input.connectionName), input.signal);
            input.signal?.throwIfAborted();
            authorize(connection.summary);
            if (connection.source !== "local") {
                throw new ExecutionError("connection_not_found", "Only local connections are supported.", "not_found");
            }
            return {
                kind: "local",
                summary: connection.summary,
                getCredential: async (service) => (service === input.service ? connection.credential : undefined),
            };
        }
        catch (error) {
            if (error instanceof ConnectionError) {
                if (error.code === "connection_not_found")
                    authorize(undefined);
                throw connectionExecutionError(error);
            }
            throw error;
        }
    });
}

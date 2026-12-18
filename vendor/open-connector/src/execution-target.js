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
            const within = input.policy?.within;
            const summary = await input.connections.getConnectionSummary(input.service, input.connectionName, input.connectionId, within);
            input.signal?.throwIfAborted();
            authorize(summary);
            const connection = await waitForSignal(input.connections.resolveConnection(input.service, input.connectionName, input.connectionId, within), input.signal);
            input.signal?.throwIfAborted();
            authorize(connection.summary);
            if (input.operation === "trigger" && connection.source !== "local") {
                throw new ExecutionError("trigger_source_not_supported", "Triggers require a local connection; this connection source is not supported.", "unsupported");
            }
            switch (connection.source) {
                case "local":
                    return {
                        kind: "local",
                        summary: connection.summary,
                        getCredential: async (service) => (service === input.service ? connection.credential : undefined),
                    };
                case "saas":
                    return { kind: "saas", summary: connection.summary, reference: connection.reference };
            }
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

import { z } from "zod";
import { ExecutionError } from "../core/execution-error.js";
import { sourceOperationSchema } from "./sources/operation.js";
import { persistentSourceRequestSchema } from "./sources/persistent.js";
const config = z.record(z.string(), z.json());
const subscriptionId = z.string().min(1).max(128);
const requestKey = z.string().min(1).max(512);
const requestSchema = z.discriminatedUnion("operation", [
    z.strictObject({ operation: z.literal("sourceReference"), request: persistentSourceRequestSchema }),
    z.strictObject({ operation: z.literal("source"), request: sourceOperationSchema }),
    z.strictObject({ operation: z.literal("options"), config, field: z.string().min(1).max(128) }),
    z.strictObject({ operation: z.literal("read"), config, checkpoint: z.json() }),
    z.strictObject({
        operation: z.literal("reconcile"),
        config,
        subscriptionId: subscriptionId.optional(),
        requestKey,
        endpointUrl: z.url().max(4096),
        active: z.boolean(),
    }),
    z.strictObject({
        operation: z.literal("receive"),
        subscriptionId,
        method: z.enum(["GET", "POST", "HEAD", "PUT", "PATCH", "DELETE"]),
        headers: z.record(z.string(), z.string().max(8192)),
        query: z.record(z.string(), z.string().max(8192)),
        rawBody: z
            .string()
            .max(1_398_104)
            .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
        admit: z.boolean(),
        current: z.boolean(),
    }),
    z.strictObject({ operation: z.literal("resource"), config, requestKey, active: z.boolean() }),
]);
export function readTriggerRequest(value) {
    const result = requestSchema.safeParse(value);
    if (!result.success)
        throw new ExecutionError("invalid_input", "Invalid Trigger operation input.");
    if (result.data.operation === "read" && Buffer.byteLength(JSON.stringify(result.data.checkpoint)) > 65536)
        throw new ExecutionError("invalid_input", "Trigger checkpoint exceeds 64 KiB.");
    if (result.data.operation === "receive") {
        const headers = {};
        for (const [key, value] of Object.entries(result.data.headers)) {
            const name = key.toLowerCase();
            if (name in headers)
                throw new ExecutionError("invalid_input", "Duplicate webhook header.");
            headers[name] = value;
        }
        result.data.headers = headers;
    }
    return result.data;
}
export function triggerOperationSchema() {
    return z.toJSONSchema(requestSchema);
}

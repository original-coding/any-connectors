import { isJsonObject, isJsonValue } from "./json.js";
export const maximumIntegrationBodyBytes = 64 * 1024;
export const maximumIntegrationDeliveryPages = 5;
const encoder = new TextEncoder();
export function validateListenerPage(value) {
    if (!isJsonObject(value) ||
        value.checkpoint == null ||
        !isJsonValue(value.checkpoint) ||
        typeof value.hasMore != "boolean") {
        throw new TypeError("Listener page must contain a JSON checkpoint and a boolean hasMore.");
    }
    if (typeof value.dedupeKey != "string" ||
        value.dedupeKey.length == 0 ||
        encoder.encode(value.dedupeKey).byteLength > 1024) {
        throw new TypeError("Listener page identity must contain between 1 and 1024 bytes.");
    }
    if (value.outputs !== null && !isJsonObject(value.outputs))
        throw new TypeError("Listener page outputs must be an object or null.");
    if (encoder.encode(JSON.stringify(value.checkpoint)).byteLength > 64 * 1024) {
        throw new TypeError("Listener checkpoint exceeds 64 KiB.");
    }
}
export class IntegrationConnectionError extends Error {
    name = "IntegrationConnectionError";
}
export class PermanentIntegrationError extends Error {
    name = "PermanentIntegrationError";
    reason;
    constructor(message, reason) {
        super(message);
        this.reason = reason;
    }
}
export class TransientIntegrationError extends Error {
    name = "TransientIntegrationError";
}

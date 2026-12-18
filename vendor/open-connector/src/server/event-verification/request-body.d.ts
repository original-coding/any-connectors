/** Maximum inbound event request body size, consistent with existing event sources. */
export declare const eventRequestMaximumBodyBytes: number;
/**
 * Reads a request body without buffering more than the event limit.
 *
 * Returns undefined when the request exceeds the limit. The actual stream size is
 * enforced even when Content-Length is absent or understated.
 */
export declare function readEventRequestBody(request: Request): Promise<Uint8Array | undefined>;

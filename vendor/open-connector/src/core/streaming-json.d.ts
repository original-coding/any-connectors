interface StreamingJsonOptions {
    maxBytes: number;
    maxMetadataChars: number;
    signal?: AbortSignal;
    streamString(path: readonly (string | number)[]): boolean;
    consumeString(chunks: AsyncIterable<string>): Promise<unknown>;
}
/** Parse bounded JSON while handing selected string values to a backpressured consumer. */
export declare function parseStreamingJson(body: ReadableStream<Uint8Array>, options: StreamingJsonOptions): Promise<unknown>;
export {};

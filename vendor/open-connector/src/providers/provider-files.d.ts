import type { TransitFileWriter } from "../core/types.ts";
import type { ProviderRequestContext } from "./provider-runtime.ts";
interface FileTransferContext extends ProviderRequestContext {
    transitFiles?: TransitFileWriter;
}
export interface ProviderTransitFile {
    fileId: string;
    downloadUrl: string;
    sizeBytes: number;
    name: string;
    mimeType: string;
}
interface ProviderInputFile {
    fileId: string;
    file: File;
    name: string;
    mimeType: string;
    sizeBytes: number;
}
interface UploadSourceInput {
    url: string;
    fetcher: typeof fetch;
    fieldName: string;
    maximumBytes?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
}
/** Download an upload source through public-only egress with a bounded body. */
export declare function downloadUploadSource(input: UploadSourceInput): Promise<{
    bytes: Uint8Array;
    contentType?: string;
}>;
/**
 * Store a provider-hosted file in the local transit file service when enabled.
 */
export declare function uploadProviderUrlToTransitFile(input: {
    url: string;
    name: string;
    source: string;
}, context: FileTransferContext): Promise<ProviderTransitFile | null>;
/**
 * Read a user-uploaded transit file reference from action input.
 */
export declare function readTransitFileInput(input: unknown, context: Pick<FileTransferContext, "transitFiles">): Promise<ProviderInputFile>;
interface StagedUploadSourceInput {
    url: string;
    fieldName: string;
    maximumBytes: number;
}
interface StagedUploadSource {
    contentType?: string;
    body: ReadableStream<Uint8Array>;
    size: number;
}
/** Stage an unknown-length upload in scoped transit storage and remove it after use. */
export declare function withStagedUploadSource<T>(input: StagedUploadSourceInput, context: FileTransferContext, upload: (file: StagedUploadSource) => Promise<T>): Promise<T>;
export {};

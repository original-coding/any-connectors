import type { TransitFileAccess, TransitFileRead, TransitFileStore, TransitFileUpload } from "../../core/types.ts";
/** The user-facing name and MIME type every backend keeps beside a transit file's bytes. */
export interface TransitFileDescriptor {
    name: string;
    mimeType: string;
}
/** A descriptor plus the byte size every upload answer and download response reports. */
export interface TransitFileInfo extends TransitFileDescriptor {
    sizeBytes: number;
}
/** Stored side-car metadata for one transit file. */
export interface TransitFileMetadata extends TransitFileInfo {
    createdAt: string;
    /** Scope the file is bound to, absent for an unscoped file. */
    scope?: string;
}
export interface StagedTransitFile {
    path: string;
    sizeBytes: number;
    name: string;
    mimeType: string;
    scope?: string;
}
export interface ITransitFileService extends TransitFileStore {
    response(fileId: string, access?: TransitFileAccess): Promise<Response>;
    cleanupExpired(): Promise<void>;
    /** Delete every file bound to `scope` and report how many were removed. */
    deleteByScope(scope: string): Promise<number>;
}
export interface IStagedTransitFileService extends ITransitFileService {
    createFromPath(file: StagedTransitFile): Promise<TransitFileUpload>;
}
export declare class TransitFileError extends Error {
    readonly status: 400 | 404 | 413;
    readonly code: string;
    constructor(status: 400 | 404 | 413, code: string, message: string);
}
/** Operator access (no `access`) sees every file; any other caller sees only files of its own scope. */
export declare function canAccessFile(fileScope: string | undefined, access: TransitFileAccess | undefined): boolean;
/** Report a file the caller may not see as missing, with the same error as a file that does not exist. */
export declare function assertFileAccess(fileScope: string | undefined, access: TransitFileAccess | undefined): void;
/** Wrap a store so every call is bound to one scope: new files carry it and reads only see files of that scope. */
export declare function bindTransitFilesToScope(store: TransitFileStore, scope: string | undefined): TransitFileStore;
/** Reject a payload larger than the backend's configured upload limit. */
export declare function assertFileSize(size: number, maxBytes: number): void;
/** Wrap a transit file's bytes in the download response every backend serves. */
export declare function transitFileResponse(body: BodyInit, info: TransitFileInfo): Response;
/** Materialize a transit file's bytes as the `File` the executor-facing read contract returns. */
export declare function transitFileRead(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>, info: TransitFileInfo): TransitFileRead;
/** Describe a stored transit file to its uploader, with a download URL rooted at `publicOrigin`. */
export declare function uploadResult(publicOrigin: string, fileId: string, info: TransitFileInfo): TransitFileUpload;
/**
 * Build the `content-disposition` value for a transit file download.
 *
 * Header values are ByteStrings, so a name holding a character above U+00FF
 * throws while the response is constructed and the download fails. Such names
 * travel in the RFC 6266 `filename*` parameter, and `filename` keeps an
 * ASCII-only form for clients that do not read `filename*`.
 */
export declare function contentDispositionForFileName(name: string): string;
export declare function contentTypeFromFileId(fileId: string): string;
/** Transit file ids are generated locally, so a well-formed id is `<32 hex>[.<extension>]`. */
export declare function isSafeFileId(fileId: string): boolean;
/** Reject an id that could escape the backend key space, reporting it as a missing file. */
export declare function assertSafeFileId(fileId: string): void;
/** Keep the uploaded name's extension when it is short and alphanumeric, otherwise drop it. */
export declare function safeExtension(name: string): string;
/** Hex-encode `byteLength` cryptographically random bytes from Web Crypto. */
export declare function randomHex(byteLength: number): string;
/** Key holding a transit file's bytes, shared by the KV, R2 and S3 backends. */
export declare function objectKey(fileId: string): string;
/** Key holding a transit file's side-car metadata, shared by the KV and R2 backends. */
export declare function metadataKey(fileId: string): string;
/** Trim a stored name and MIME type, substituting the matching fallback for a missing or blank value. */
export declare function normalizeDescriptor(input: Partial<TransitFileDescriptor>, fallback?: TransitFileDescriptor): TransitFileDescriptor;
/** Decode a stored metadata document, filling in every field a backend may have written partially or not at all. */
export declare function normalizeMetadata(input: Partial<TransitFileMetadata>): TransitFileMetadata;
/**
 * Delete every file of one scope from a store that keeps metadata in `transit/<id>.meta.json` sidecars (KV, R2).
 * `listPage` returns one page of keys under `transit/` and the cursor of the next page.
 */
export declare function deleteScopedSidecarFiles(scope: string, listPage: (cursor: string | undefined) => Promise<{
    keys: string[];
    cursor?: string;
}>, readScope: (fileId: string) => Promise<string | undefined>, remove: (fileId: string) => Promise<unknown>): Promise<number>;

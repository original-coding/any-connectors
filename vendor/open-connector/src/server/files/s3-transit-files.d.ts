import type { TransitFileAccess, TransitFileRead, TransitFileUpload } from "../../core/types.ts";
import type { IStagedTransitFileService, StagedTransitFile } from "./transit-file-store.ts";
import { S3Client } from "@aws-sdk/client-s3";
interface S3TransitFileOptions {
    client: S3Client;
    bucket: string;
    publicOrigin: string;
    ttlSeconds: number;
    maxBytes: number;
}
export interface S3TransitFileCredentials {
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken?: string;
}
/** S3 client settings as the Node server reads them from OOMOL_CONNECT_S3_*. */
export interface S3TransitClientOptions {
    region: string;
    endpoint?: string;
    forcePathStyle: boolean;
    credentials?: S3TransitFileCredentials;
}
/**
 * Build the S3 client for the transit-file backend. Checksum calculation stays opt-in so S3-compatible stores
 * without CRC support keep working. The server imports this module only when OOMOL_CONNECT_TRANSIT_FILE_BACKEND=s3,
 * so the AWS SDK stays out of the default startup graph.
 */
export declare function createS3TransitClient(options: S3TransitClientOptions): S3Client;
export declare class S3TransitFileService implements IStagedTransitFileService {
    private readonly client;
    private readonly bucket;
    private readonly publicOrigin;
    private readonly ttlMs;
    readonly maxBytes: number;
    constructor(options: S3TransitFileOptions);
    create(file: File, options?: TransitFileAccess): Promise<TransitFileUpload>;
    createFromPath(file: StagedTransitFile): Promise<TransitFileUpload>;
    read(fileId: string, access?: TransitFileAccess): Promise<TransitFileRead>;
    response(fileId: string, access?: TransitFileAccess): Promise<Response>;
    delete(fileId: string, access?: TransitFileAccess): Promise<boolean>;
    deleteByScope(scope: string): Promise<number>;
    cleanupExpired(): Promise<void>;
    private readObject;
    private getObject;
    private headObject;
    private isExpired;
}
export {};

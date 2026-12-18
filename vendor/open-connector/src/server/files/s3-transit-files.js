import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client, S3ServiceException, } from "@aws-sdk/client-s3";
import { createReadStream } from "node:fs";
import { assertFileAccess, canAccessFile, assertFileSize, assertSafeFileId, isSafeFileId, contentTypeFromFileId, normalizeDescriptor, objectKey, randomHex, safeExtension, TransitFileError, transitFileRead, transitFileResponse, uploadResult, } from "./transit-file-store.js";
/**
 * Build the S3 client for the transit-file backend. Checksum calculation stays opt-in so S3-compatible stores
 * without CRC support keep working. The server imports this module only when OOMOL_CONNECT_TRANSIT_FILE_BACKEND=s3,
 * so the AWS SDK stays out of the default startup graph.
 */
export function createS3TransitClient(options) {
    return new S3Client({
        region: options.region,
        endpoint: options.endpoint,
        forcePathStyle: options.forcePathStyle,
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
        credentials: options.credentials,
    });
}
export class S3TransitFileService {
    client;
    bucket;
    publicOrigin;
    ttlMs;
    maxBytes;
    constructor(options) {
        this.client = options.client;
        this.bucket = options.bucket;
        this.publicOrigin = options.publicOrigin;
        this.ttlMs = options.ttlSeconds * 1000;
        this.maxBytes = options.maxBytes;
    }
    async create(file, options) {
        assertFileSize(file.size, this.maxBytes);
        const fileId = `${randomHex(16)}${safeExtension(file.name)}`;
        const metadata = {
            ...normalizeDescriptor({ name: file.name || fileId, mimeType: file.type || contentTypeFromFileId(fileId) }),
            sizeBytes: file.size,
        };
        const scope = options?.scope;
        await this.client.send(new PutObjectCommand({
            Bucket: this.bucket,
            Key: objectKey(fileId),
            Body: new Uint8Array(await file.arrayBuffer()),
            ContentLength: file.size,
            ContentType: metadata.mimeType,
            Metadata: objectMetadata(metadata.name, scope),
        }));
        return uploadResult(this.publicOrigin, fileId, metadata);
    }
    async createFromPath(file) {
        assertFileSize(file.sizeBytes, this.maxBytes);
        const fileId = `${randomHex(16)}${safeExtension(file.name)}`;
        const metadata = {
            ...normalizeDescriptor({ name: file.name || fileId, mimeType: file.mimeType || contentTypeFromFileId(fileId) }),
            sizeBytes: file.sizeBytes,
        };
        await this.client.send(new PutObjectCommand({
            Bucket: this.bucket,
            Key: objectKey(fileId),
            Body: createReadStream(file.path),
            ContentLength: file.sizeBytes,
            ContentType: metadata.mimeType,
            Metadata: objectMetadata(metadata.name, file.scope),
        }));
        return uploadResult(this.publicOrigin, fileId, metadata);
    }
    async read(fileId, access) {
        const { object, metadata } = await this.readObject(fileId, access);
        return transitFileRead(Uint8Array.from(await object.Body.transformToByteArray()), metadata);
    }
    async response(fileId, access) {
        const { object, metadata } = await this.readObject(fileId, access);
        return transitFileResponse(object.Body.transformToWebStream(), metadata);
    }
    async delete(fileId, access) {
        assertSafeFileId(fileId);
        const head = await this.headObject(fileId);
        const existing = head !== undefined;
        if (access !== undefined && (!head || !canAccessFile(head.Metadata?.scope, access)))
            return false;
        await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: objectKey(fileId) }));
        return existing;
    }
    async deleteByScope(scope) {
        let deleted = 0;
        let token;
        do {
            const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: "transit/", ContinuationToken: token }));
            for (const item of page.Contents ?? []) {
                const fileId = item.Key?.slice("transit/".length);
                if (!fileId || !isSafeFileId(fileId))
                    continue;
                if ((await this.headObject(fileId))?.Metadata?.scope !== scope)
                    continue;
                await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: objectKey(fileId) }));
                deleted += 1;
            }
            token = page.IsTruncated ? page.NextContinuationToken : undefined;
        } while (token);
        return deleted;
    }
    async cleanupExpired() { }
    async readObject(fileId, access) {
        assertSafeFileId(fileId);
        const object = await this.getObject(objectKey(fileId));
        if (!object?.Body || !object.LastModified || this.isExpired(object.LastModified)) {
            await this.delete(fileId);
            throw new TransitFileError(404, "file_not_found", "Transit file was not found.");
        }
        try {
            assertFileAccess(object.Metadata?.scope, access);
        }
        catch (error) {
            // The body stream holds a pooled socket until it is consumed or released (Node streams and web streams).
            const body = object.Body;
            if (body.destroy)
                body.destroy();
            else
                await body.cancel?.().catch(() => undefined);
            throw error;
        }
        return {
            object,
            metadata: {
                ...normalizeDescriptor({
                    name: decodeFileName(object.Metadata?.filename) ?? fileId,
                    mimeType: object.ContentType || contentTypeFromFileId(fileId),
                }),
                sizeBytes: object.ContentLength ?? 0,
            },
        };
    }
    async getObject(key) {
        try {
            return await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
        }
        catch (error) {
            if (isNotFound(error)) {
                return undefined;
            }
            throw error;
        }
    }
    async headObject(fileId) {
        try {
            return await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: objectKey(fileId) }));
        }
        catch (error) {
            if (isNotFound(error)) {
                return undefined;
            }
            throw error;
        }
    }
    isExpired(lastModified) {
        return Date.now() - lastModified.getTime() > this.ttlMs;
    }
}
function objectMetadata(name, scope) {
    return { filename: encodeFileName(name), ...(scope === undefined ? {} : { scope }) };
}
function encodeFileName(name) {
    return Buffer.from(name, "utf8").toString("base64url");
}
function decodeFileName(value) {
    if (!value) {
        return undefined;
    }
    const name = Buffer.from(value, "base64url").toString("utf8");
    return name || undefined;
}
function isNotFound(error) {
    return (error instanceof S3ServiceException &&
        (error.$metadata.httpStatusCode === 404 || error.name === "NoSuchKey" || error.name === "NotFound"));
}

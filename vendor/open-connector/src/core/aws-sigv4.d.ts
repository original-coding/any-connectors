import { Buffer } from "node:buffer";
/**
 * Access key material used by AWS Signature Version 4.
 */
export interface AwsSigV4Credential {
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken?: string;
}
/**
 * Query-string presign input. `url` must already contain the signed host and
 * path; existing search parameters are replaced with the SigV4 query.
 */
export interface AwsSigV4PresignInput {
    credential: AwsSigV4Credential;
    method: string;
    url: URL;
    region: string;
    expiresSeconds: number;
    service?: string;
    headers?: Record<string, string | undefined>;
    now?: Date;
}
/**
 * `Authorization` header signing input. `url` supplies the signed host, path,
 * and query; the query is signed verbatim, so callers canonicalize it with
 * {@link canonicalizeSearchParams} before signing and send exactly that URL.
 * `payloadHash` is the SHA-256 hex of the body (or `UNSIGNED-PAYLOAD`).
 */
export interface AwsSigV4SignInput {
    credential: AwsSigV4Credential;
    method: string;
    url: URL;
    region: string;
    payloadHash: string;
    service?: string;
    headers?: HeadersInit;
    now?: Date;
}
/**
 * Sign a request with the SigV4 `Authorization` header scheme. Returns the
 * headers to send: a copy of the input headers plus `host`, `x-amz-date`,
 * `x-amz-security-token` (when the credential carries a session token), and
 * `authorization`. Signing is local; the function does not send a network
 * request.
 */
export declare function signAwsSigV4Request(input: AwsSigV4SignInput): Headers;
/**
 * Build an AWS SigV4 query-string presigned URL. Signing is local; the function
 * does not send a network request.
 */
export declare function createAwsSigV4PresignedUrl(input: AwsSigV4PresignInput): string;
/**
 * Encode a value with the RFC 3986 rules AWS SigV4 uses for canonical query
 * strings and S3 object-key segments.
 */
export declare function encodeRfc3986(value: string): string;
/**
 * Encode an S3 object key, preserving `/` as a path delimiter.
 */
export declare function encodeS3ObjectKey(value: string): string;
/**
 * Encode query parameters and sort them by code point, the byte order AWS SigV4
 * canonical requests require.
 */
export declare function canonicalizeSearchParams(searchParams: URLSearchParams): string;
/**
 * Lowercase header names, collapse whitespace in header values, and sort the
 * headers by code point for a SigV4 canonical request.
 */
export declare function buildCanonicalHeaders(headers: Headers): Record<string, string>;
/**
 * SHA-256 hex digest used by SigV4 payload and string-to-sign hashes.
 */
export declare function sha256Hex(value: string | Uint8Array): string;
/** Compute the hexadecimal HMAC-SHA256 signature of a UTF-8 message. */
export declare function hmacHex(key: string | Buffer, value: string): string;

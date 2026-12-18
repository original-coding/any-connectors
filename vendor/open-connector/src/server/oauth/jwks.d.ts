import type { OAuthSigningKeyRecord, IOAuthSigningKeyStore } from "../storage/oauth-as-stores.ts";
/**
 * Opaque credentials (authorization codes, refresh tokens, client secrets) are
 * stored only as SHA-256 digests, the same discipline as `RuntimeTokenService`.
 */
export declare function hashToken(token: string): string;
export declare function randomToken(bytes?: number): string;
/**
 * ES256 (P-256) signing keys, generated on first use and persisted so access
 * tokens survive process restarts. Rotation retires the old `kid` only after
 * every access token it signed has expired, so verification never needs a key
 * that is gone.
 */
export declare function ensureSigningKey(store: IOAuthSigningKeyStore): Promise<OAuthSigningKeyRecord>;
export interface JsonWebKeySet {
    keys: Array<JsonWebKey & {
        kid: string;
        alg: string;
        use: string;
    }>;
}
export declare function toJwks(keys: OAuthSigningKeyRecord[]): JsonWebKeySet;
export interface AccessTokenClaims {
    iss: string;
    sub: string;
    aud: string;
    clientId: string;
    scope: string;
    runtimeTokenId: string;
    jti: string;
    iat: number;
    exp: number;
}
export declare function signAccessToken(input: {
    key: OAuthSigningKeyRecord;
    issuer: string;
    audience: string;
    clientId: string;
    scope: string;
    runtimeTokenId: string;
    ttlSeconds: number;
    tokenId: string;
}): Promise<{
    token: string;
    claims: AccessTokenClaims;
}>;
export interface VerifiedAccessToken {
    claims: AccessTokenClaims;
    tokenId: string;
}
/**
 * Signature-and-expiry check only. Revocation is a database lookup
 * (`oauthTokenStore.findByAccessTokenHash`) and must never be skipped: a JWT is
 * valid until it expires otherwise.
 */
export declare function verifyAccessToken(token: string, store: IOAuthSigningKeyStore, issuer: string): Promise<VerifiedAccessToken | undefined>;
/** Used by the signing-key store default and by tests that need a fresh key. */
export declare function generateSigningKeyRecord(): Promise<Omit<OAuthSigningKeyRecord, "kid"> & {
    kid: string;
}>;

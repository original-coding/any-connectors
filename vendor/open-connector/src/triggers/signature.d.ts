export declare function bytes(value: string): Uint8Array<ArrayBuffer>;
export declare function sameSecret(candidate: string | undefined, expected: string): boolean;
export declare function verifyBase64Hmac(secret: string | Uint8Array, parts: readonly Uint8Array[], signature: string | undefined, hash?: string): Promise<boolean>;
export declare function verifyHexHmac(secret: string | Uint8Array, parts: readonly Uint8Array[], signature: string | undefined, hash?: string): Promise<boolean>;

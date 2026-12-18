export declare function verifySourceHmac(bytes: Uint8Array, signature: string, secret: string, hash?: "SHA-1" | "SHA-256"): Promise<boolean>;

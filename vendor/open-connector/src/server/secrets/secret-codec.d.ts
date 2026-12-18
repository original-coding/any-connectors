import type { ISecretCodec } from "./secret-codec-core.ts";
export type { ISecretCodec } from "./secret-codec-core.ts";
export { PlainTextSecretCodec } from "./secret-codec-core.ts";
export declare class AesGcmSecretCodec implements ISecretCodec {
    readonly encrypted = true;
    private readonly key;
    constructor(passphrase: string);
    encode(plaintext: string): Promise<string>;
    decode(stored: string): Promise<string>;
}
export declare function createSecretCodec(encryptionKey: string | undefined): ISecretCodec;

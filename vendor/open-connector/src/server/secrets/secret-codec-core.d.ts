export interface ISecretCodec {
    readonly encrypted: boolean;
    encode(plaintext: string): Promise<string>;
    decode(stored: string): Promise<string>;
}
export declare class PlainTextSecretCodec implements ISecretCodec {
    readonly encrypted = false;
    encode(plaintext: string): Promise<string>;
    decode(stored: string): Promise<string>;
}

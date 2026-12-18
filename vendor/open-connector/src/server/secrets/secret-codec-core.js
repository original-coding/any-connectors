export class PlainTextSecretCodec {
    encrypted = false;
    async encode(plaintext) {
        return plaintext;
    }
    async decode(stored) {
        return stored;
    }
}

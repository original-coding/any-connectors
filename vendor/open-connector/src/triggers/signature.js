const encoder = new TextEncoder();
export function bytes(value) {
    return encoder.encode(value);
}
export function sameSecret(candidate, expected) {
    return candidate != null && sameBytes(encoder.encode(candidate), encoder.encode(expected));
}
export async function verifyBase64Hmac(secret, parts, signature, hash = "SHA-256") {
    const candidate = signature == null ? undefined : base64(signature);
    return candidate != null && sameBytes(candidate, await hmac(secret, parts, hash));
}
export async function verifyHexHmac(secret, parts, signature, hash = "SHA-256") {
    const candidate = signature == null ? undefined : hex(signature);
    return candidate != null && sameBytes(candidate, await hmac(secret, parts, hash));
}
async function hmac(secret, parts, hash = "SHA-256") {
    const key = await crypto.subtle.importKey("raw", typeof secret == "string" ? encoder.encode(secret) : secret, { hash, name: "HMAC" }, false, ["sign"]);
    const size = parts.reduce((total, part) => total + part.byteLength, 0);
    const source = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
        source.set(part, offset);
        offset += part.byteLength;
    }
    return new Uint8Array(await crypto.subtle.sign("HMAC", key, source));
}
function base64(value) {
    try {
        return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
    }
    catch {
        return;
    }
}
function hex(value) {
    if (value.length == 0 || value.length % 2 != 0 || !/^[0-9a-f]+$/i.test(value))
        return;
    return Uint8Array.from({ length: value.length / 2 }, (_, index) => Number.parseInt(value.slice(index * 2, index * 2 + 2), 16));
}
function sameBytes(left, right) {
    let difference = left.byteLength ^ right.byteLength;
    const length = Math.max(left.byteLength, right.byteLength);
    for (let index = 0; index < length; index += 1)
        difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
    return difference == 0;
}

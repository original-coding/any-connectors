import { sha256Hex } from "../../core/aws-sigv4.js";
const encoder = new TextEncoder();
function canonicalText(value) {
    if (value == null || typeof value == "boolean" || typeof value == "string" || typeof value == "number")
        return JSON.stringify(value);
    if (Array.isArray(value))
        return `[${value.map(canonicalText).join(",")}]`;
    const object = value;
    return `{${Object.keys(object)
        .toSorted()
        .map((key) => `${JSON.stringify(key)}:${canonicalText(object[key])}`)
        .join(",")}}`;
}
export function canonicalJsonBytes(value) {
    return encoder.encode(canonicalText(value));
}
export async function digestBytes(bytes) {
    return `sha256:${sha256Hex(bytes)}`;
}

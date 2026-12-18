import type { JsonValue } from "./types.ts";
export declare function canonicalJsonBytes(value: JsonValue): Uint8Array;
export declare function digestBytes(bytes: Uint8Array): Promise<string>;

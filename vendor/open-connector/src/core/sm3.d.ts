/**
 * SM3 (GB/T 32905-2016), the Chinese national cryptographic hash standard.
 *
 * Node's OpenSSL exposes SM3 through `createHash("sm3")`, but the Cloudflare
 * Workers runtime is built on BoringSSL and has no SM3 digest, so a provider
 * signing with SM3 would only work on some of the deployment targets this
 * project supports. The algorithm is therefore written out in full here, so the
 * same bytes come out on Node, Docker, Fly, and Workers alike.
 *
 * The construction mirrors SHA-256: the same length padding, a 256-bit chaining
 * value, and a 64-round compression function. It differs in the message
 * expansion, the round constants, and the permutations P0/P1.
 */
/**
 * Hash a message with SM3 and return the 64-character lowercase hex digest.
 *
 * A string is hashed as its UTF-8 bytes, which is what every SM3 reference
 * sample and the SF Express signing documentation assume.
 */
export declare function sm3Hex(message: string | Uint8Array): string;

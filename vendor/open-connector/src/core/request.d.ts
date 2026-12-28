import type { TransitFileUpload, TransitFileWriter } from "./types.ts";
/**
 * Query parameter values accepted by provider HTTP helpers.
 */
export type QueryValue = string | number | boolean | null | undefined;
/**
 * Convert defined scalar values into URL query strings.
 *
 * Empty strings, null, and undefined are omitted because provider list APIs
 * usually treat them as absent filters rather than meaningful values.
 */
export declare function queryParams(input: Record<string, QueryValue>): Record<string, string>;
/**
 * Convert boolean query flags where true is encoded as "1" and false as "0".
 */
export declare function queryFlag(value: boolean | undefined): string | undefined;
/**
 * Encode one provider path segment after converting provider input to string.
 */
export declare function encodePathSegment(value: unknown): string;
/**
 * Report whether a URL path (query and fragment are ignored) contains a dot segment that an
 * upstream could use to leave the path prefix a proxy endpoint was checked against.
 *
 * Each `/`-separated segment is percent-decoded once and then split again on `/` and `\`;
 * any resulting `.` or `..` counts as traversal. WHATWG URL joining keeps `%2F` encoded, so
 * `..%2F..%2Fv3` would otherwise reach upstreams that decode `%2F` before normalizing the
 * path. An encoded separator inside an ordinary segment, such as GitLab's
 * `projects/group%2Fproject`, still passes. Malformed percent encoding counts as traversal
 * because how an upstream decodes it is undefined.
 */
export declare function hasPathTraversalSegment(path: string): boolean;
/**
 * Return a shallow JSON object without undefined values.
 */
export declare function jsonObject(input: Record<string, unknown>): Record<string, unknown>;
/**
 * Return JSON-compatible data with undefined object properties removed at every
 * depth. Array slots are preserved because provider APIs often treat array
 * position as meaningful.
 */
export declare function compactJson(value: unknown): unknown;
interface BoundedResponseBytesOptions {
    maxBytes: number;
    fieldName: string;
    createError: (message: string) => Error;
    signal?: AbortSignal;
}
/**
 * Read a response body into memory while enforcing a byte limit.
 */
export declare function readBoundedResponseBytes(response: Response, options: BoundedResponseBytesOptions): Promise<Uint8Array<ArrayBuffer>>;
interface TransitResponseOptions {
    /** Optional provider limit, further bounded by the storage limit. */
    maxBytes?: number;
    /** Name the stored transit file carries. */
    name: string;
    mimeType: string;
    /** Used in the size-limit error, as in {@link readBoundedResponseBytes}. */
    fieldName: string;
    createError: (message: string) => Error;
    signal?: AbortSignal;
}
/**
 * Store a provider download in transit storage without holding it in memory.
 *
 * A backend that accepts unknown-length streams (the filesystem store) gets the
 * response body piped straight to disk, so memory stays flat whatever the file
 * size or the number of concurrent downloads; the store enforces `maxBytes` as
 * the bytes arrive. Any other backend keeps the buffered path, bounded exactly
 * as before.
 */
export declare function storeResponseInTransit(response: Response, transitFiles: TransitFileWriter, options: TransitResponseOptions): Promise<TransitFileUpload>;
interface PublicHttpUrlOptions {
    fieldName: string;
    createError: (message: string) => Error;
    /** Allow RFC 1918, shared-address-space, and private hostname targets while retaining reserved-target guards. */
    allowPrivateNetwork?: boolean;
    /** Allow loopback targets (127/8, ::1, localhost) for this explicit call. */
    allowLoopback?: boolean;
}
/**
 * Read the active asynchronous runtime context’s private-network permission.
 * Self-hosted providers opt into this permission through their URL and transport guards.
 *
 * Off by default so a shared/multi-tenant runtime keeps a public-only SSRF guard
 * and a tenant cannot turn a self-hosted connection into an SSRF pivot into the
 * operator's internal network. Single-tenant, self-hosted operators enable it
 * through the `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK` environment variable.
 *
 * Even when enabled, reserved, loopback, link-local, cloud-metadata, multicast,
 * and IPv6 targets remain blocked by {@link assertPublicHttpUrl}.
 */
export declare function isPrivateNetworkAccessAllowed(): boolean;
/** Parse the `OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK` flag; only explicit truthy values enable it. */
export declare function parsePrivateNetworkAccessFlag(value: string | undefined): boolean;
/**
 * Whether the active runtime trusts this hostname's private or VPN-mapped DNS answers.
 * No hosts are trusted outside a configured runtime context.
 *
 * An entry starting with `.` matches the domain and its subdomains; other entries
 * match exactly. The exception applies only to DNS answers, not literal IP URLs.
 * It supports corporate VPNs that map public domains into private or benchmark
 * ranges. Loopback, link-local, cloud-metadata and other unsafe addresses remain blocked.
 */
export declare function isEgressTrustedHost(hostname: string): boolean;
/**
 * Parse the `OOMOL_CONNECT_EGRESS_TRUSTED_HOSTS` flag: a comma-separated
 * host list, e.g. `".feishu.cn,.larksuite.com,api.example.com"`. Blank entries
 * are dropped so a trailing comma cannot produce an entry that matches nothing
 * (or, worse, everything).
 */
export declare function parseEgressTrustedHosts(value: string | undefined): string[];
/**
 * Parse a user-supplied URL and reject unsafe network targets.
 *
 * This is a local runtime SSRF guard for provider actions that fetch remote
 * user-supplied content before uploading it to an upstream provider. Callers
 * may explicitly allow private networks for trusted self-hosted services, but
 * loopback, link-local, reserved, multicast, and IPv6 targets remain blocked.
 */
export declare function assertPublicHttpUrl(value: string, options: PublicHttpUrlOptions): URL;
export type IpAddressClass = "public" | "private" | "loopback" | "vpn-mapped" | "always-blocked";
/**
 * Classify one resolved IPv4 or IPv6 address for the shared egress policy.
 *
 * IPv6 ranges that embed an IPv4 address (v4-mapped, NAT64, 6to4, Teredo)
 * inherit the embedded IPv4 classification. Unparseable input fails closed.
 */
export declare function classifyIpAddress(address: string): IpAddressClass;
/**
 * Return whether a resolved IP address is blocked by the default egress policy.
 *
 * This complements {@link assertPublicHttpUrl}: the URL guard validates literal
 * hostnames before a request, while this check validates the addresses a
 * hostname actually resolves to. Private addresses may be enabled explicitly;
 * VPN-mapped and always-blocked ranges remain closed here.
 */
export declare function isBlockedIpAddress(address: string, allowPrivateNetwork?: boolean, allowLoopback?: boolean): boolean;
/**
 * Whether a hostname is a canonical dotted-decimal IPv4 literal (each octet
 * 0-255), matching exactly what {@link assertPublicHttpUrl} validates as a
 * literal IPv4. Callers use this to decide a hostname is already an
 * address-validated literal and does not need DNS resolution — it must not
 * over-match looser numeric forms (octal, out-of-range) that resolvers would
 * still interpret as an address.
 */
export declare function isIpv4Address(hostname: string): boolean;
/**
 * Whether a string parses as an IPv4 or IPv6 address literal. Callers use this
 * to tell real addresses apart from other strings a resolver may hand back, so
 * {@link isBlockedIpAddress}'s "unparseable is blocked" rule only ever judges
 * values that were meant to be addresses.
 */
export declare function isIpAddress(value: string): boolean;
export {};

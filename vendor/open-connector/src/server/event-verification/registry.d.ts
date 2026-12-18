import type { ChannelEventVerifier } from "./contract.ts";
type ChannelEventVerifierLoader = () => Promise<ChannelEventVerifier<unknown>>;
/** Every registered channel with its verifier loader, in registration order. */
export declare function listChannelEventVerifiers(): [service: string, load: ChannelEventVerifierLoader][];
/**
 * Whether a request targets a registered channel's verify route. That route checks
 * the dedicated event verification token itself, so the global admin/runtime
 * middleware must let it through; unregistered services stay behind normal auth.
 */
export declare function isChannelEventVerifyRequest(path: string, method: string): boolean;
export {};

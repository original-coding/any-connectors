import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
/** Render only escaped client metadata; the browser posts the opaque consent handle. */
export declare function renderMcpConsentPage(details: ConsentDescription, handle: string, grantedScopes: readonly string[]): string;

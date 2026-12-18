/**
 * PKCE (RFC 7636) support. Only `S256` is accepted: `plain` transmits the
 * verifier itself on the authorize URL, which defeats the point when the
 * authorization response crosses an intermediary the client does not control.
 */
export declare function verifyPkceS256(challenge: string, verifier: string): boolean;
export declare function isValidCodeChallenge(challenge: string | undefined): boolean;

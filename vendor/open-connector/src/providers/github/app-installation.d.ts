interface GitHubAppInstallationCredential {
    appId: string;
    installationId: string;
    /** PKCS#8 PEM, converted from the PKCS#1 PEM GitHub downloads when needed. */
    privateKey: string;
}
interface GitHubInstallationToken {
    token: string;
    /** ISO timestamp from GitHub; tokens live one hour. */
    expiresAt: string;
    permissions: Record<string, string>;
    repositorySelection: string | undefined;
}
interface GitHubAppInstallation {
    id: number;
    /** Numeric App ID the installation belongs to. */
    app_id?: number;
    account: Record<string, unknown>;
    permissions: Record<string, string>;
    repository_selection: string;
    [key: string]: unknown;
}
export declare function readGitHubAppInstallationCredential(values: Record<string, string>): GitHubAppInstallationCredential;
/**
 * Wrap a PKCS#1 RSAPrivateKey in the PKCS#8 PrivateKeyInfo structure WebCrypto
 * imports. The wrapper is fixed for RSA: version 0, the rsaEncryption algorithm
 * identifier with a NULL parameter, then the PKCS#1 DER as an OCTET STRING.
 */
export declare function pkcs1ToPkcs8Pem(pkcs1Pem: string): string;
/** Sign the App JWT GitHub's App endpoints and the token mint take as bearer. */
export declare function signGitHubAppJwt(credential: GitHubAppInstallationCredential): Promise<string>;
/** Describe the installation the credential names, authenticated as the App. */
export declare function fetchGitHubAppInstallation(credential: GitHubAppInstallationCredential, fetcher: typeof fetch, signal?: AbortSignal): Promise<GitHubAppInstallation>;
/** Mint an installation access token with the App's full granted permissions. */
export declare function mintGitHubInstallationToken(credential: GitHubAppInstallationCredential, fetcher: typeof fetch, signal?: AbortSignal): Promise<GitHubInstallationToken>;
export declare function clearGitHubInstallationTokenCache(): void;
/** Resolve installation tokens without letting one caller cancel a shared mint. */
export declare function createGitHubInstallationTokenResolver(values: Record<string, string>, fetcher: typeof fetch): (signal?: AbortSignal) => Promise<string>;
export {};

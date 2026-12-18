/**
 * Normalize a connection-supplied certificate authority to PEM for
 * {@link createCustomCaFetch}. Accepts PEM, or the base64 encoding of it that
 * kubeconfig files and Kubernetes Secrets store, wrapped lines included.
 * Returns undefined when no CA is configured.
 */
export declare function normalizeCertificateAuthority(value: unknown, fieldName: string): string | undefined;
/**
 * Create a base fetch transport that verifies servers against `caPem` instead
 * of the platform trust store, for self-hosted services such as Kubernetes API
 * servers whose certificates come from a private certificate authority.
 *
 * This is a raw transport: wrap it with `createProviderFetch` so the shared
 * SSRF guard still checks every hop. It accepts URL or string input only.
 * Node uses an undici Agent, loaded on first use; Bun uses its native `tls`
 * fetch option. Cloudflare Workers cannot supply a custom trust store, so a
 * request there fails with a 400 instead of falling back to the default one.
 */
export declare function createCustomCaFetch(caPem: string): typeof fetch;

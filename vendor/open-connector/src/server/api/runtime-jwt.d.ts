export interface RuntimeJwtConfig {
    jwksUri?: string;
    issuer?: string;
    audience?: string;
}
export type RuntimeJwtVerifier = (token: string) => Promise<boolean>;
/**
 * Creates a JWT access-token verifier when all runtime JWT settings are configured.
 * jose is imported only once the settings pass validation, so a runtime without JWT authentication never loads it.
 */
export declare function createRuntimeJwtVerifier(config: RuntimeJwtConfig): Promise<RuntimeJwtVerifier | undefined>;

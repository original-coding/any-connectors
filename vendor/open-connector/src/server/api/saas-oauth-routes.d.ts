import type { SaasOAuthService } from "../../saas/saas-oauth-service.ts";
import type { SaasProjectService } from "../../saas/saas-project-service.ts";
import { Hono } from "hono";
interface SaasOAuthRoutesOptions {
    saasProject: SaasProjectService;
    saasOAuth: SaasOAuthService;
}
/** Complete SaaS OAuth flow and browser-initiated connection sync. */
export declare function createSaasOAuthRoutes({ saasProject, saasOAuth }: SaasOAuthRoutesOptions): Hono;
export {};

import type { SaasProjectService } from "../../saas/saas-project-service.ts";
import { Hono } from "hono";
interface SaasProjectRoutesOptions {
    saasProject: SaasProjectService;
}
/** Managed project configuration for SaaS OAuth sources. */
export declare function createSaasProjectRoutes({ saasProject }: SaasProjectRoutesOptions): Hono;
export {};

import type { SaasConnectionReference } from "../connection-store.ts";
import type { SaasActionResult, SaasProxyResult } from "./saas-client.ts";
import type { SaasProjectService } from "./saas-project-service.ts";
import { SaasClient } from "./saas-client.ts";
interface SaasExecutionServiceOptions {
    projects: SaasProjectService;
    client: SaasClient;
}
/** Resolves capabilities for the selected connection without fetching provider credentials or profiles. */
export declare class SaasExecutionService {
    private readonly options;
    constructor(options: SaasExecutionServiceOptions);
    executeAction(reference: SaasConnectionReference, service: string, actionId: string, input: unknown, signal?: AbortSignal): Promise<SaasActionResult>;
    executeProxy(reference: SaasConnectionReference, service: string, input: unknown, signal?: AbortSignal): Promise<SaasProxyResult>;
    private execute;
}
export {};

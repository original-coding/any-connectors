import type { CatalogStore } from "../catalog-store.ts";
import type { ISecretCodec } from "../server/secrets/secret-codec-core.ts";
import type { ManagedProject, SaasProjectStore } from "../server/storage/saas-project-store.ts";
import type { SaasProviderConfig } from "./saas-client.ts";
import { SaasClient } from "./saas-client.ts";
export interface SaasProjectState {
    configured: boolean;
    managedProjectId: string | null;
    projectId: string | null;
    baseUrl: string | null;
    status: "unconfigured" | "available" | "unavailable" | "auth_error";
    cleanup: {
        pending: number;
        manual: number;
        paused: boolean;
    };
}
export type OAuthSource = {
    mode: "local";
} | {
    mode: "saas";
    managedProjectId: string;
    projectId: string;
    providerConfigId: string;
};
interface SaasProjectServiceOptions {
    catalog: CatalogStore;
    store: SaasProjectStore;
    secretCodec: ISecretCodec;
    configuredOrigin?: string;
    client?: SaasClient;
}
/** Owns configuration and capability checks; account lifecycle stays in the connection request service. */
export declare class SaasProjectService {
    private readonly options;
    private readonly client;
    private discovery;
    constructor(options: SaasProjectServiceOptions);
    requireOrigin(): string;
    externalUserId(): Promise<string>;
    getState(signal?: AbortSignal): Promise<SaasProjectState>;
    configure(input: unknown, signal?: AbortSignal): Promise<SaasProjectState>;
    remove(): Promise<void>;
    listProviderConfigs(signal?: AbortSignal): Promise<{
        projectId: string;
        providerConfigs: SaasProviderConfig[];
    }>;
    listSources(): Promise<Map<string, OAuthSource>>;
    getSource(service: string): Promise<OAuthSource>;
    setSource(service: string, input: unknown, signal?: AbortSignal): Promise<OAuthSource>;
    resolveConfig(service: string, configId: string, managedProjectId?: string, signal?: AbortSignal): Promise<{
        project: ManagedProject;
        config: SaasProviderConfig;
    }>;
    resolveExecutionConfig(service: string, configId: string, managedProjectId: string | undefined, signal?: AbortSignal): Promise<{
        project: ManagedProject;
        config: SaasProviderConfig;
    }>;
    /** Invalidate rejected capabilities without evicting a replacement project's snapshot. */
    invalidateDiscovery(project: ManagedProject): void;
    private findConfig;
    requireProject(managedProjectId?: string): Promise<ManagedProject>;
    private discoveryKey;
    private discover;
    private waitForDiscovery;
    private getProvider;
}
export {};

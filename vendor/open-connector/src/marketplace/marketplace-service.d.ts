import type { CatalogStore } from "../catalog-store.ts";
import type { ExecutionResult } from "../core/types.ts";
import type { ISecretCodec } from "../server/secrets/secret-codec-core.ts";
export type MarketplacePricing = "free" | "metered";
export type MarketplaceStatus = "disabled" | "available" | "unavailable" | "auth_error";
export interface MarketplaceDiscovery {
    version: 1;
    id: string;
    name: string;
    pricing: MarketplacePricing;
    validate: string;
    endpoint: string;
    actions: string[];
}
export interface StoredMarketplaceConfig {
    discoveryUrl: string;
    apiKeyEncrypted: string;
    enabled: boolean;
    createdAt: string;
    updatedAt: string;
}
export interface MarketplaceConfigInput {
    discoveryUrl?: string;
    apiKey?: string;
    enabled?: boolean;
}
export interface ProviderPreference {
    service: string;
    enabled: boolean;
    createdAt: string;
    updatedAt: string;
}
export interface IMarketplaceStore {
    getConfig(): Promise<StoredMarketplaceConfig | undefined>;
    setConfig(config: StoredMarketplaceConfig): Promise<void>;
    deleteConfig(): Promise<void>;
    listProviderPreferences(): Promise<ProviderPreference[]>;
    setProviderPreference(preference: ProviderPreference): Promise<void>;
}
export interface MarketplaceSnapshot {
    discoveryUrl: string;
    definition: MarketplaceDiscovery;
    apiKey: string;
    compatibleActions: ReadonlySet<string>;
    actionsByService: ReadonlyMap<string, ReadonlySet<string>>;
}
export interface MarketplaceDiscoverySummary {
    version: 1;
    name: string;
    actions: string[];
}
export interface MarketplaceState {
    configured: boolean;
    enabled: boolean;
    discoveryUrl: string;
    status: MarketplaceStatus;
    marketplace?: Omit<MarketplaceDiscovery, "validate" | "endpoint" | "actions">;
    compatibleActionCount: number;
    compatibleProviderCount: number;
    error?: string;
}
interface MarketplaceServiceOptions {
    catalog: CatalogStore;
    store: IMarketplaceStore;
    secretCodec: ISecretCodec;
    fetcher?: typeof fetch;
}
export declare class MarketplaceError extends Error {
    readonly code: string;
    readonly status: number;
    constructor(code: string, message: string, status?: number);
}
/** Owns the validated Marketplace configuration and current process snapshot. */
export declare class MarketplaceService {
    private readonly options;
    private snapshot?;
    private state;
    constructor(options: MarketplaceServiceOptions);
    initialize(): Promise<void>;
    getState(): MarketplaceState;
    getSnapshot(): MarketplaceSnapshot | undefined;
    getDefaultDiscovery(signal?: AbortSignal): Promise<MarketplaceDiscoverySummary>;
    supportsAction(actionId: string): boolean;
    configure(input: MarketplaceConfigInput): Promise<MarketplaceState>;
    remove(): Promise<void>;
    listProviderPreferences(): Promise<ProviderPreference[]>;
    setProviderEnabled(service: string, enabled: boolean): Promise<ProviderPreference>;
    execute(actionId: string, input: unknown, signal?: AbortSignal): Promise<ExecutionResult>;
    private activate;
    private disable;
    private discover;
    private validateApiKey;
    private ensureProviderPreferences;
}
export {};

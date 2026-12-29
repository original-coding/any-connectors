import type { CredentialProfile, ResolvedCredential } from "./core/types.ts";
export type StoredConnection = StoredLocalConnection;
export interface StoredLocalConnection {
    id: string;
    revision: string;
    service: string;
    credential: ResolvedCredential;
    profile?: CredentialProfile;
    healthCheckedAt?: string;
    healthErrorCode?: string;
}
/**
 * Storage contract for the single default connection of each provider.
 */
export interface IConnectionStore {
    get(service: string): Promise<StoredConnection | undefined>;
    getById(id: string): Promise<StoredConnection | undefined>;
    getRetirementGeneration(service: string): Promise<string>;
    setIfCurrentGeneration(service: string, credential: ResolvedCredential, retirementGeneration: string): Promise<StoredLocalConnection | undefined>;
    set(service: string, credential: ResolvedCredential): Promise<StoredLocalConnection>;
    updateCredential(input: StoredLocalConnection, refresh?: boolean): Promise<boolean>;
    updateHealth(service: string, id: string, revision: string, health: {
        checkedAt: string;
        errorCode?: string | null;
    }): Promise<boolean>;
    /** When a target is supplied, reject changes to its identity or revision. */
    delete(service: string, target?: Pick<StoredConnection, "id" | "revision">): Promise<void>;
    list(): Promise<StoredConnection[]>;
}

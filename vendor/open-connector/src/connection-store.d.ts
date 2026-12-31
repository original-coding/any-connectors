import type { CredentialProfile, ResolvedCredential } from "./core/types.ts";
export type StoredConnection = StoredLocalConnection;
export interface StoredLocalConnection {
    id: string;
    revision: string;
    service: string;
    connectionName: string;
    enabled: boolean;
    default: boolean;
    credential: ResolvedCredential;
    profile?: CredentialProfile;
    healthCheckedAt?: string;
    healthErrorCode?: string;
}
/**
 * Storage contract for named local connections per provider.
 */
export interface IConnectionStore {
    get(service: string, connectionName: string): Promise<StoredConnection | undefined>;
    getById(id: string): Promise<StoredConnection | undefined>;
    getDefault(service: string): Promise<StoredConnection | undefined>;
    ensureDefault(service: string, connectionName: string): Promise<boolean>;
    setDefault(service: string, connectionName: string): Promise<boolean>;
    rename(service: string, oldConnectionName: string, newConnectionName: string): Promise<boolean>;
    getRetirementGeneration(service: string, connectionName: string): Promise<string>;
    setIfCurrentGeneration(service: string, connectionName: string, credential: ResolvedCredential, retirementGeneration: string): Promise<StoredLocalConnection | undefined>;
    set(service: string, connectionName: string, credential: ResolvedCredential): Promise<StoredLocalConnection>;
    updateCredential(input: StoredLocalConnection, refresh?: boolean): Promise<boolean>;
    setEnabled(service: string, connectionName: string, enabled: boolean): Promise<boolean>;
    updateHealth(service: string, id: string, revision: string, health: {
        checkedAt: string;
        errorCode?: string | null;
    }): Promise<boolean>;
    /** When a target is supplied, reject changes to its identity or revision. */
    delete(service: string, connectionName: string, target?: Pick<StoredConnection, "id" | "revision">): Promise<void>;
    list(): Promise<StoredConnection[]>;
}

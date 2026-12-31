import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { IConnectionStore, StoredConnection } from "../../connection-store.ts";
import type { RequestTransaction } from "./request-transaction.ts";
/** Named-connection SQLite store; `connections` is keyed by (service, connection_name). */
export declare class SqlConnectionStore implements IConnectionStore {
    private readonly transaction;
    private readonly codec;
    constructor(transaction: RequestTransaction, codec: ISecretCodec);
    private read;
    get(service: string, connectionName: string): Promise<StoredConnection | undefined>;
    getById(id: string): Promise<StoredConnection | undefined>;
    getDefault(service: string): Promise<StoredConnection | undefined>;
    ensureDefault(service: string, connectionName: string): Promise<boolean>;
    setDefault(service: string, connectionName: string): Promise<boolean>;
    rename(service: string, oldConnectionName: string, newConnectionName: string): Promise<boolean>;
    list(): Promise<StoredConnection[]>;
    private selectOne;
    getRetirementGeneration(service: string, connectionName: string): Promise<string>;
    set(service: string, connectionName: string, credential: StoredConnection["credential"]): Promise<StoredConnection>;
    setIfCurrentGeneration(service: string, connectionName: string, credential: StoredConnection["credential"], retirementGeneration: string): Promise<StoredConnection | undefined>;
    private writeCredential;
    updateCredential(input: StoredConnection, refresh?: boolean): Promise<boolean>;
    setEnabled(service: string, connectionName: string, enabled: boolean): Promise<boolean>;
    updateHealth(service: string, id: string, revision: string, health: {
        checkedAt: string;
        errorCode?: string | null;
    }): Promise<boolean>;
    delete(service: string, connectionName: string, target?: Pick<StoredConnection, "id" | "revision">): Promise<void>;
}

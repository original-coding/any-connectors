import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { IConnectionStore, StoredConnection } from "../../connection-store.ts";
import type { RequestTransaction } from "./request-transaction.ts";
/** Single-connection SQLite store; `connections` is keyed by service. */
export declare class SqlConnectionStore implements IConnectionStore {
    private readonly transaction;
    private readonly codec;
    constructor(transaction: RequestTransaction, codec: ISecretCodec);
    private read;
    get(service: string): Promise<StoredConnection | undefined>;
    getById(id: string): Promise<StoredConnection | undefined>;
    list(): Promise<StoredConnection[]>;
    private selectOne;
    getRetirementGeneration(service: string): Promise<string>;
    set(service: string, credential: StoredConnection["credential"]): Promise<StoredConnection>;
    setIfCurrentGeneration(service: string, credential: StoredConnection["credential"], retirementGeneration: string): Promise<StoredConnection | undefined>;
    private writeCredential;
    updateCredential(input: StoredConnection, refresh?: boolean): Promise<boolean>;
    updateHealth(service: string, id: string, revision: string, health: {
        checkedAt: string;
        errorCode?: string | null;
    }): Promise<boolean>;
    delete(service: string, target?: Pick<StoredConnection, "id" | "revision">): Promise<void>;
}

import type { IConnectionStore, StoredConnection, StoredLocalConnection } from "../../connection-store.ts";
import type { ScopeFilter } from "../../core/scope.ts";
import type { ResolvedCredential } from "../../core/types.ts";
import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { RequestTransaction } from "./connection-request-store.ts";
/** Connection writes share the request transaction so replacing/deleting remote references cannot lose cleanup work. */
export declare class SqlConnectionStore implements IConnectionStore {
    private readonly transaction;
    private readonly codec;
    constructor(transaction: RequestTransaction, codec: ISecretCodec);
    private read;
    get(service: string, connectionName: string, within?: ScopeFilter): Promise<StoredConnection | undefined>;
    getById(id: string, within?: ScopeFilter): Promise<StoredConnection | undefined>;
    list(within?: ScopeFilter): Promise<StoredConnection[]>;
    private selectOne;
    getRetirementGeneration(service: string, connectionName: string): Promise<string>;
    set(service: string, connectionName: string, credential: ResolvedCredential, scope?: string): Promise<StoredLocalConnection>;
    setIfCurrentGeneration(service: string, connectionName: string, credential: ResolvedCredential, retirementGeneration: string, scope?: string): Promise<StoredLocalConnection | undefined>;
    private writeCredential;
    updateCredential(input: StoredLocalConnection, refresh?: boolean): Promise<boolean>;
    delete(service: string, connectionName: string, target?: Pick<StoredConnection, "id" | "revision">): Promise<void>;
}

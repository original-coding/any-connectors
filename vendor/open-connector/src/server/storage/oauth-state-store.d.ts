import type { IOAuthStateStore, OAuthAuthorizationState } from "../../oauth/oauth-flow-service.ts";
import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { RequestTransaction } from "./connection-request-store.ts";
/** Pending OAuth state shares the same durable fence and transaction as credential retirement. */
export declare class SqlOAuthStateStore implements IOAuthStateStore {
    private readonly transaction;
    private readonly codec;
    constructor(transaction: RequestTransaction, codec: ISecretCodec);
    deleteCreatedBefore(cutoff: string): Promise<void>;
    set(state: OAuthAuthorizationState): Promise<void>;
    take(state: string): Promise<OAuthAuthorizationState | undefined>;
}

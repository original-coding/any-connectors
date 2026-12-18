import type { SourceApplication } from "../../triggers/sources/persistent.ts";
import type { TriggerSubscription, TriggerStore } from "../../triggers/store.ts";
import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { RequestTransaction } from "./connection-request-store.ts";
export declare class SqlTriggerStore implements TriggerStore {
    private readonly transaction;
    private readonly codec;
    constructor(transaction: RequestTransaction, codec: ISecretCodec);
    getSourceApplication(owner: string, id: string): Promise<{
        revision: number;
        application: SourceApplication;
    } | null>;
    saveSourceApplication(owner: string, id: string, revision: number | null, application: SourceApplication): Promise<boolean>;
    private read;
    list(scope?: string): Promise<TriggerSubscription[]>;
    listFlowTriggersForMaintenance(now: number, limit: number): Promise<TriggerSubscription[]>;
    getFlowTrigger(id: string): Promise<TriggerSubscription | null>;
    insertFlowTrigger(record: TriggerSubscription): Promise<TriggerSubscription>;
    claimFlowTrigger(id: string, owner: string, now: number, until: number): Promise<boolean>;
    saveFlowTrigger(record: TriggerSubscription, owner: string, now: number): Promise<boolean>;
    releaseFlowTrigger(id: string, owner: string): Promise<void>;
}

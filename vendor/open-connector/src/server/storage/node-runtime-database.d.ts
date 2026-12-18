import type { RuntimeLogger } from "../../core/types.ts";
import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { RuntimeDatabase } from "./runtime-database.ts";
export interface NodeRuntimeDatabase extends Pick<RuntimeDatabase, "customMcpStore" | "connectionStore" | "oauthClientConfigStore" | "oauthStateStore"> {
    close(): void | Promise<void>;
}
interface CommonOptions {
    logger?: RuntimeLogger;
    secretCodec?: ISecretCodec;
    schemaFile?: string;
}
interface SqliteOptions extends CommonOptions {
    backend: "sqlite";
    path: string;
}
type NodeRuntimeDatabaseOptions = SqliteOptions;
export declare function createNodeRuntimeDatabase(options: NodeRuntimeDatabaseOptions): Promise<NodeRuntimeDatabase>;
export declare const sqliteSchemaNotice = "The local SQLite schema is created automatically when the runtime database opens.";
export {};

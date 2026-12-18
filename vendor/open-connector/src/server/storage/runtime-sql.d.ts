/**
 * Row decoding and query helpers shared by the SQL-backed runtime stores (SQLite, PostgreSQL and D1).
 */
import type { OAuthClientConfig } from "../../oauth/oauth-client-config-service.ts";
import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { RuntimePolicyRecord } from "./runtime-policy-store.ts";
import type { RunLog, RunLogListInput, RunLogPage } from "./runtime-store.ts";
import type { RuntimeTokenRecord } from "./runtime-token-service.ts";
/** One row a runtime store backend read back from its database driver. */
export type RuntimeRow = Record<string, unknown>;
export declare function decodeOAuthClientConfigs(rows: RuntimeRow[], codec: ISecretCodec, excludedServices?: ReadonlySet<string>): Promise<OAuthClientConfig[]>;
/** The `runtime_tokens` columns every token query reads back, in the order `readRuntimeTokenRow` decodes. */
export declare const runtimeTokenColumns = "id, name, token_hash, allowed_actions, blocked_actions, allowed_proxies, allowed_connections, allowed_triggers, created_at, last_used_at, scope, allow_connect";
/** Read a column the query selected as a string, rejecting anything the schema cannot produce. */
export declare function readString(row: RuntimeRow, key: string): string;
/** Parse a JSON column, trusting the shape the store wrote. */
export declare function parseJson<T>(value: string): T;
/** Decode a `runs` row, preferring the indexed `service` column over the serialized copy. */
export declare function readRunLogRow(row: RuntimeRow): RunLog;
/** Decode a `runtime_tokens` row into the record the token service stores. */
export declare function readRuntimeTokenRow(row: RuntimeRow): RuntimeTokenRecord;
/** Decode the single `runtime_policy` row into the record the policy store returns. */
export declare function readRuntimePolicyRow(row: RuntimeRow): RuntimePolicyRecord;
/**
 * List one page of `runs` with the query shared by every backend.
 *
 * `placeholder` renders the bind marker for a one-based parameter position, which is `?` on
 * SQLite and D1 and `$n` on PostgreSQL. The query asks for one row more than the page size so
 * the caller can tell a full page from the last one. `execute` runs the finished SQL against the
 * backend, synchronously or asynchronously, and returns the raw rows including that lookahead row.
 */
export declare function listRunLogs(input: RunLogListInput, maxLimit: number, placeholder: (position: number) => string, execute: (sql: string, values: Array<string | number>) => readonly RuntimeRow[] | Promise<readonly RuntimeRow[]>): Promise<RunLogPage>;

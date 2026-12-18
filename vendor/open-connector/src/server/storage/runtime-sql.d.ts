/**
 * Row decoding and query helpers shared by the SQL-backed runtime stores.
 */
import type { OAuthClientConfig } from "../../oauth/oauth-client-config-service.ts";
import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
/** One row a runtime store backend read back from its database driver. */
export type RuntimeRow = Record<string, unknown>;
export declare function decodeOAuthClientConfigs(rows: RuntimeRow[], codec: ISecretCodec, excludedServices?: ReadonlySet<string>): Promise<OAuthClientConfig[]>;
/** Read a column the query selected as a string, rejecting anything the schema cannot produce. */
export declare function readString(row: RuntimeRow, key: string): string;
/** Parse a JSON column, trusting the shape the store wrote. */
export declare function parseJson<T>(value: string): T;

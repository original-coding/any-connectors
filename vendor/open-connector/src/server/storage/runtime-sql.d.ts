import type { OAuthClientConfig } from "../../oauth/oauth-client-config-service.ts";
import type { ISecretCodec } from "../secrets/secret-codec-core.ts";
import type { RuntimeRow } from "./sqlite/runtime-store.ts";
export declare function decodeOAuthClientConfigs(rows: RuntimeRow[], codec: ISecretCodec, excludedServices?: ReadonlySet<string>): Promise<OAuthClientConfig[]>;
export declare function readString(row: RuntimeRow, key: string): string;
export declare function parseJson<T = unknown>(value: string): T;

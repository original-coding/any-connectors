import { customMcpNameKey } from "../../custom-mcp/definition.js";
import { HttpRequestError } from "../api/http-utils.js";
import { parseJson, readString } from "./runtime-sql.js";
/** Persist each service and its tool snapshot atomically using the shared runtime SQL dialect. */
export class CustomMcpStore {
    transaction;
    secretCodec;
    read;
    constructor(options) {
        this.transaction = options.transaction;
        this.secretCodec = options.secretCodec;
        this.read = options.read;
    }
    async version() {
        const rows = await this.read("select service, revision from custom_mcp order by service");
        return JSON.stringify(rows.map((row) => [row.service, row.revision]));
    }
    async list() {
        const rows = await this.read("select * from custom_mcp order by service");
        return rows.map((row) => ({
            service: readString(row, "service"),
            displayName: readString(row, "display_name"),
            endpoint: readString(row, "endpoint"),
            transport: readString(row, "transport"),
            auth: parseJson(readString(row, "auth_json")),
            enabled: row.enabled === 1,
            actions: parseJson(readString(row, "actions_json")),
            syncConnectionId: row.sync_connection_id == null ? undefined : readString(row, "sync_connection_id"),
            syncedAt: row.last_synced_at == null ? undefined : readString(row, "last_synced_at"),
            syncError: row.sync_error == null ? undefined : readString(row, "sync_error"),
            revision: readString(row, "revision"),
        }));
    }
    async create(record, oauthClient) {
        const statements = [
            {
                sql: `insert into custom_mcp (service, name_key, display_name, endpoint, transport, auth_json, enabled, actions_json, revision)
        values (?, ?, ?, ?, ?, ?, ?, '[]', ?) on conflict do nothing returning service`,
                values: [
                    record.service,
                    customMcpNameKey(record.displayName),
                    record.displayName,
                    record.endpoint,
                    record.transport,
                    JSON.stringify(record.auth),
                    record.enabled ? 1 : 0,
                    record.revision,
                ],
            },
        ];
        if (oauthClient) {
            const value = await this.secretCodec.encode(JSON.stringify(oauthClient));
            statements.push({
                sql: `insert into oauth_client_configs (service, value, updated_at)
          select service, ?, ? from custom_mcp where service = ? and revision = ?
          on conflict(service) do update set value = excluded.value, updated_at = excluded.updated_at returning service`,
                values: [value, new Date().toISOString(), record.service, record.revision],
            });
        }
        await this.write(statements);
    }
    async updateSettings(record, expectedRevision) {
        const nameKey = customMcpNameKey(record.displayName);
        await this.write([
            {
                sql: `update custom_mcp set name_key = ?, display_name = ?, enabled = ?, revision = ?
        where service = ? and revision = ? and not exists (select 1 from custom_mcp where name_key = ? and service <> ?) returning service`,
                values: [
                    nameKey,
                    record.displayName,
                    record.enabled ? 1 : 0,
                    record.revision,
                    record.service,
                    expectedRevision,
                    nameKey,
                    record.service,
                ],
            },
        ]);
    }
    async publishTools(record, expectedRevision) {
        await this.write([
            // Match connection deletion's lock order so it cannot leave a stale sync reference.
            {
                sql: "update connections set revision = revision where id = ? and service = ?",
                values: [record.syncConnectionId ?? null, record.service],
            },
            {
                sql: `update custom_mcp set actions_json = ?, sync_connection_id = (select id from connections where id = ? and service = ?),
          last_synced_at = ?, sync_error = null, revision = ? where service = ? and revision = ? returning service`,
                values: [
                    JSON.stringify(record.actions),
                    record.syncConnectionId ?? null,
                    record.service,
                    record.syncedAt,
                    record.revision,
                    record.service,
                    expectedRevision,
                ],
            },
        ]);
    }
    async recordSyncFailure(record, expectedRevision) {
        await this.write([
            {
                sql: "update custom_mcp set sync_error = ?, revision = ? where service = ? and revision = ? returning service",
                values: [record.syncError, record.revision, record.service, expectedRevision],
            },
        ]);
    }
    async write(statements) {
        const results = await this.transaction(statements);
        if (!results.at(-1)?.length)
            throw new HttpRequestError("custom_mcp_conflict", "The MCP service changed or its name or identifier is already in use. Reload and try again.", 409);
    }
    /**
     * Delete a record unless the service still has connections. `keepConnections` deletes it anyway, for a record whose
     * service id now belongs to a catalog provider that owns those connections.
     */
    async delete(service, revision, options = {}) {
        if (options.keepConnections) {
            const [[deleted]] = await this.transaction([
                {
                    sql: "delete from custom_mcp where service = ? and revision = ? returning service",
                    values: [service, revision],
                },
            ]);
            if (!deleted)
                throw new HttpRequestError("custom_mcp_conflict", "The MCP service changed. Reload and try again.", 409);
            return;
        }
        const [[deleted]] = await this.transaction([
            {
                sql: "delete from custom_mcp where service = ? and revision = ? and not exists (select 1 from connections where service = ?) returning service",
                values: [service, revision, service],
            },
        ]);
        if (!deleted)
            throw new HttpRequestError("custom_mcp_in_use", "Remove the service connections first, then reload and try again.", 409);
    }
}

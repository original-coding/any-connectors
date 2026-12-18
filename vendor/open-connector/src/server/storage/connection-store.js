import { ConnectionError } from "../../connection-error.js";
import { HttpRequestError } from "../api/http-utils.js";
import { initializeRetirement, lockRetirement, retirementMatches } from "./connection-retirement.js";
import { queueSaasConnections, readSaasConnection } from "./saas-project-store.js";
/** Connection writes share the request transaction so replacing/deleting remote references cannot lose cleanup work. */
export class SqlConnectionStore {
    transaction;
    codec;
    constructor(transaction, codec) {
        this.transaction = transaction;
        this.codec = codec;
    }
    async read(row) {
        if (row.source === "saas")
            return readSaasConnection(row, this.codec);
        return {
            id: row.id,
            revision: row.revision,
            service: row.service,
            connectionName: row.connection_name,
            credential: JSON.parse(await this.codec.decode(row.value)),
            ...(typeof row.scope === "string" ? { scope: row.scope } : {}),
        };
    }
    async get(service, connectionName, within) {
        return this.selectOne("service = ? and connection_name = ?", [service, connectionName], within);
    }
    async getById(id, within) {
        return this.selectOne("id = ?", [id], within);
    }
    async list(within) {
        const where = scopeWhere("1 = 1", [], within);
        const [rows] = await this.transaction([
            { sql: `select * from connections where ${where.sql} order by service, connection_name`, values: where.values },
        ]);
        return Promise.all(rows.map((row) => this.read(row)));
    }
    async selectOne(sql, values, within) {
        const where = scopeWhere(sql, values, within);
        const [[row]] = await this.transaction([
            { sql: `select * from connections where ${where.sql}`, values: where.values },
        ]);
        return row ? this.read(row) : undefined;
    }
    async getRetirementGeneration(service, connectionName) {
        const [, [row]] = await this.transaction([
            initializeRetirement(service, connectionName, crypto.randomUUID()),
            {
                sql: "select generation from connection_retirements where service = ? and connection_name = ?",
                values: [service, connectionName],
            },
        ]);
        return row.generation;
    }
    async set(service, connectionName, credential, scope) {
        const stored = await this.writeCredential(service, connectionName, credential, undefined, scope);
        if (!stored)
            throw new Error("Connection upsert did not return the stored row.");
        return stored;
    }
    async setIfCurrentGeneration(service, connectionName, credential, retirementGeneration, scope) {
        return this.writeCredential(service, connectionName, credential, retirementGeneration, scope);
    }
    async writeCredential(service, connectionName, credential, retirementGeneration, scope) {
        const fence = retirementGeneration === undefined
            ? { sql: "1 = 1", values: [] }
            : retirementMatches(service, connectionName, retirementGeneration);
        const value = await this.codec.encode(JSON.stringify(credential));
        const [[accepted], , , [row], [existing]] = await this.transaction([
            retirementGeneration === undefined
                ? { sql: "select 1", values: [] }
                : lockRetirement(service, connectionName, retirementGeneration),
            {
                sql: "update connections set revision = revision where service = ? and connection_name = ?",
                values: [service, connectionName],
            },
            // A SaaS connection is unscoped, so only an unscoped write may replace it.
            queueSaasConnections(`service = ? and connection_name = ? and scope is not distinct from ? and ${fence.sql}`, [
                service,
                connectionName,
                scope ?? null,
                ...fence.values,
            ]),
            {
                sql: `insert into connections (id, revision, service, connection_name, value, updated_at, provider_account_id, scope)
          select ?, ?, ?, ?, ?, ?, ?, ? where ${fence.sql} on conflict (service, connection_name) do update set
          revision = excluded.revision, value = excluded.value, updated_at = excluded.updated_at, scope = excluded.scope,
          source = 'local', managed_project_id = null, provider_config_id = null, external_user_id = null,
          remote_account_id = null, local_request_id = null, provider_account_id = excluded.provider_account_id
          where connections.scope is not distinct from excluded.scope
          and (not exists (select 1 from trigger_subscriptions where connection_id = connections.id and mode <> 'resource-set' and status in ('active', 'deleting'))
          or (connections.provider_account_id is not null and connections.provider_account_id = excluded.provider_account_id)) returning id, revision`,
                values: [
                    crypto.randomUUID(),
                    crypto.randomUUID(),
                    service,
                    connectionName,
                    value,
                    new Date().toISOString(),
                    credential.authType !== "no_auth" && credential.metadata.providerAccountVerified === true
                        ? credential.profile.accountId
                        : null,
                    scope ?? null,
                    ...fence.values,
                ],
            },
            {
                sql: "select scope from connections where service = ? and connection_name = ?",
                values: [service, connectionName],
            },
        ]);
        if (!accepted)
            return undefined;
        // Checked in the same transaction as the write, so two scopes racing for one name cannot take it over.
        if (!row && (existing?.scope ?? undefined) !== scope)
            throw new HttpRequestError("connection_scope_conflict", `${service} connection ${connectionName} already exists in a different scope.`, 409);
        if (!row)
            throw new HttpRequestError("connection_has_subscriptions", "Cancel or abandon remote Trigger subscriptions before replacing this connection.", 409);
        return {
            id: row.id,
            revision: row.revision,
            service,
            connectionName,
            credential,
            ...(scope === undefined ? {} : { scope }),
        };
    }
    async updateCredential(input, refresh = false) {
        const value = await this.codec.encode(JSON.stringify(input.credential));
        const [, [row]] = await this.transaction([
            { sql: "update connections set revision = revision where id = ?", values: [input.id] },
            {
                sql: `update connections set revision = ?, value = ?, updated_at = ?, provider_account_id = ?
        where service = ? and connection_name = ? and id = ? and revision = ? and source = 'local'
        and (? = 1 or not exists (select 1 from trigger_subscriptions where connection_id = connections.id and mode <> 'resource-set' and status in ('active', 'deleting'))
        or (provider_account_id is not null and provider_account_id = ?)) returning id`,
                values: [
                    crypto.randomUUID(),
                    value,
                    new Date().toISOString(),
                    input.credential.authType !== "no_auth" && input.credential.metadata.providerAccountVerified === true
                        ? input.credential.profile.accountId
                        : null,
                    input.service,
                    input.connectionName,
                    input.id,
                    input.revision,
                    refresh ? 1 : 0,
                    input.credential.authType !== "no_auth" && input.credential.metadata.providerAccountVerified === true
                        ? input.credential.profile.accountId
                        : null,
                ],
            },
        ]);
        return row !== undefined;
    }
    async delete(service, connectionName, target) {
        // Only a matching, unblocked target can authorize this transaction's retirement and cleanup.
        const generation = crypto.randomUUID();
        const retirement = retirementMatches(service, connectionName, generation);
        const retired = `not exists (select 1 from connections where service = ? and connection_name = ?) and ${retirement.sql}`;
        const subscriptions = `exists (select 1 from trigger_subscriptions where connection_id = connections.id
      and mode <> 'resource-set' and status in ('active', 'deleting'))`;
        const eligible = target
            ? `exists (select 1 from connections where service = ? and connection_name = ? and id = ? and revision = ? and not ${subscriptions})`
            : `not exists (select 1 from connections where service = ? and connection_name = ? and ${subscriptions})`;
        const eligibilityValues = target
            ? [service, connectionName, target.id, target.revision]
            : [service, connectionName];
        const results = await this.transaction([
            initializeRetirement(service, connectionName, crypto.randomUUID()),
            {
                sql: "update connection_retirements set generation = generation where service = ? and connection_name = ?",
                values: [service, connectionName],
            },
            {
                sql: "update connections set revision = revision where service = ? and connection_name = ?",
                values: [service, connectionName],
            },
            {
                sql: `update connection_retirements set generation = ? where service = ? and connection_name = ? and ${eligible}`,
                values: [generation, service, connectionName, ...eligibilityValues],
            },
            queueSaasConnections(`service = ? and connection_name = ? and ${retirement.sql}`, [
                service,
                connectionName,
                ...retirement.values,
            ]),
            {
                sql: `delete from connections where service = ? and connection_name = ? and ${retirement.sql} returning id`,
                values: [service, connectionName, ...retirement.values],
            },
            {
                sql: `update custom_mcp set sync_connection_id = null, revision = ? where service = ?
          and sync_connection_id is not null and not exists (select 1 from connections where id = custom_mcp.sync_connection_id)
          and ${retired}`,
                values: [crypto.randomUUID(), service, service, connectionName, ...retirement.values],
            },
            {
                sql: `delete from oauth_states where service = ? and connection_name = ? and ${retired}`,
                values: [service, connectionName, service, connectionName, ...retirement.values],
            },
            {
                sql: `update connection_requests set phase = 'completed', status = 'failed', error_code = 'connection_retired',
          error_message = 'The connection was disconnected during authorization.', value = null, updated_at = ?
          where kind = 'local' and service = ? and connection_name = ? and phase in ('pending', 'processing') and ${retired}`,
                values: [Date.now(), service, connectionName, service, connectionName, ...retirement.values],
            },
            {
                sql: "select id, revision from connections where service = ? and connection_name = ?",
                values: [service, connectionName],
            },
        ]);
        const current = results.at(-1)[0];
        if (target && !results[5][0] && (current?.id !== target.id || current?.revision !== target.revision))
            throw new ConnectionError("connection_changed", "The connection changed before it could be disconnected.");
        if (current)
            throw new HttpRequestError("connection_has_subscriptions", "Cancel or abandon remote Trigger subscriptions before disconnecting this connection.", 409);
    }
}
/** Another scope's row is never read, so it is indistinguishable from a missing one. */
function scopeWhere(sql, values, within) {
    return within
        ? { sql: `${sql} and scope is not distinct from ?`, values: [...values, within.scope ?? null] }
        : { sql, values };
}

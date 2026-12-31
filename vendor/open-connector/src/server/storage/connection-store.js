import { ConnectionError } from "../../connection-error.js";
import { HttpRequestError } from "../api/http-utils.js";
import { initializeRetirement, lockRetirement, retirementMatches } from "./connection-retirement.js";
/** Named local connections per provider; the default connection is named `default`. */
export class SqlConnectionStore {
    transaction;
    codec;
    constructor(transaction, codec) {
        this.transaction = transaction;
        this.codec = codec;
    }
    async read(row) {
        return {
            id: row.id,
            revision: row.revision,
            service: row.service,
            connectionName: row.connection_name,
            enabled: row.enabled !== 0,
            default: row.is_default === 1,
            credential: JSON.parse(await this.codec.decode(row.value)),
            healthCheckedAt: row.health_checked_at ?? undefined,
            healthErrorCode: row.health_error ?? undefined,
        };
    }
    async get(service, connectionName) {
        return this.selectOne("service = ? and connection_name = ?", [service, connectionName]);
    }
    async getById(id) {
        return this.selectOne("id = ?", [id]);
    }
    async list() {
        const [rows] = await this.transaction([
            { sql: "select * from connections order by service, connection_name", values: [] },
        ]);
        return Promise.all(rows.map((row) => this.read(row)));
    }
    async getDefault(service) {
        return this.selectOne("service = ? and is_default = 1", [service]);
    }
    async selectOne(sql, values) {
        const [[row]] = await this.transaction([
            { sql: `select * from connections where ${sql}`, values },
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
    async set(service, connectionName, credential) {
        const stored = await this.writeCredential(service, connectionName, credential, undefined);
        if (!stored)
            throw new Error("Connection upsert did not return the stored row.");
        return stored;
    }
    async setIfCurrentGeneration(service, connectionName, credential, retirementGeneration) {
        return this.writeCredential(service, connectionName, credential, retirementGeneration);
    }
    async writeCredential(service, connectionName, credential, retirementGeneration) {
        const value = await this.codec.encode(JSON.stringify(credential));
        const fence = retirementGeneration === undefined
            ? { sql: "1 = 1", values: [] }
            : retirementMatches(service, connectionName, retirementGeneration);
        const [, [row]] = await this.transaction([
            retirementGeneration === undefined
                ? { sql: "select 1", values: [] }
                : lockRetirement(service, connectionName, retirementGeneration),
            {
                sql: `insert into connections (id, revision, service, connection_name, value, updated_at, health_checked_at, health_error)
          select ?, ?, ?, ?, ?, ?, null, null where ${fence.sql}
          on conflict(service, connection_name) do update set
            revision = excluded.revision, value = excluded.value, updated_at = excluded.updated_at,
            health_checked_at = null, health_error = null
          returning id, revision, enabled, is_default`,
                values: [
                    crypto.randomUUID(),
                    crypto.randomUUID(),
                    service,
                    connectionName,
                    value,
                    new Date().toISOString(),
                    ...fence.values,
                ],
            },
        ]);
        if (!row)
            return undefined;
        return {
            id: row.id,
            revision: row.revision,
            service,
            connectionName,
            enabled: row.enabled !== 0,
            default: row.is_default === 1,
            credential,
        };
    }
    async updateCredential(input, _refresh = false) {
        const value = await this.codec.encode(JSON.stringify(input.credential));
        const [, [row]] = await this.transaction([
            { sql: "update connections set revision = revision where id = ?", values: [input.id] },
            {
                sql: `update connections set revision = ?, value = ?, updated_at = ?
          where id = ? and revision = ? returning id`,
                values: [crypto.randomUUID(), value, new Date().toISOString(), input.id, input.revision],
            },
        ]);
        return row !== undefined;
    }
    async ensureDefault(service, connectionName) {
        const [updated] = await this.transaction([
            {
                sql: `update connections set is_default = 1
          where service = ? and connection_name = ?
            and not exists (select 1 from connections where service = ? and is_default = 1)
          returning id`,
                values: [service, connectionName, service],
            },
        ]);
        return updated.length > 0;
    }
    async setDefault(service, connectionName) {
        const results = await this.transaction([
            { sql: "update connections set is_default = 0 where service = ? and is_default = 1", values: [service] },
            {
                sql: "update connections set is_default = 1 where service = ? and connection_name = ? returning id",
                values: [service, connectionName],
            },
        ]);
        return results[1].length > 0;
    }
    async rename(service, oldConnectionName, newConnectionName) {
        const results = await this.transaction([
            {
                sql: "delete from oauth_states where service = ? and connection_name in (?, ?)",
                values: [service, oldConnectionName, newConnectionName],
            },
            {
                sql: "delete from connection_retirements where service = ? and connection_name in (?, ?)",
                values: [service, oldConnectionName, newConnectionName],
            },
            {
                sql: "update connections set connection_name = ? where service = ? and connection_name = ? returning id",
                values: [newConnectionName, service, oldConnectionName],
            },
        ]);
        return results[2].length > 0;
    }
    async setEnabled(service, connectionName, enabled) {
        const [[row]] = await this.transaction([
            {
                sql: "update connections set enabled = ? where service = ? and connection_name = ? returning id",
                values: [enabled ? 1 : 0, service, connectionName],
            },
        ]);
        return row !== undefined;
    }
    async updateHealth(service, id, revision, { checkedAt, errorCode }) {
        const [[row]] = await this.transaction([
            {
                sql: `update connections set health_checked_at = ?, health_error = ?
          where service = ? and id = ? and revision = ? returning id`,
                values: [checkedAt, errorCode ?? null, service, id, revision],
            },
        ]);
        return row !== undefined;
    }
    async delete(service, connectionName, target) {
        // Only a matching target can authorize this transaction's retirement and cleanup.
        const generation = crypto.randomUUID();
        const retirement = retirementMatches(service, connectionName, generation);
        const eligible = target
            ? "exists (select 1 from connections where service = ? and connection_name = ? and id = ? and revision = ?)"
            : "1 = 1";
        const eligibilityValues = target ? [service, connectionName, target.id, target.revision] : [];
        const results = await this.transaction([
            initializeRetirement(service, connectionName, crypto.randomUUID()),
            { sql: "update connection_retirements set generation = generation where service = ? and connection_name = ?", values: [service, connectionName] },
            { sql: "update connections set revision = revision where service = ? and connection_name = ?", values: [service, connectionName] },
            {
                sql: `update connection_retirements set generation = ? where service = ? and connection_name = ? and ${eligible}`,
                values: [generation, service, connectionName, ...eligibilityValues],
            },
            {
                sql: `delete from connections where service = ? and connection_name = ? and ${retirement.sql} returning id`,
                values: [service, connectionName, ...retirement.values],
            },
            {
                sql: `delete from oauth_states where service = ? and connection_name = ? and ${retirement.sql}`,
                values: [service, connectionName, ...retirement.values],
            },
            { sql: "select id, revision from connections where service = ? and connection_name = ?", values: [service, connectionName] },
        ]);
        const deleted = results[4][0];
        const current = results.at(-1)[0];
        if (target && !deleted && (current?.id !== target.id || current?.revision !== target.revision))
            throw new ConnectionError("connection_changed", "The connection changed before it could be disconnected.");
        if (current)
            throw new HttpRequestError("connection_changed", "The connection changed before it could be disconnected.", 409);
    }
}

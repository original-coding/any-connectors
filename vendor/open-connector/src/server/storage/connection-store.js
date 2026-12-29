import { ConnectionError } from "../../connection-error.js";
import { HttpRequestError } from "../api/http-utils.js";
import { initializeRetirement, lockRetirement, retirementMatches } from "./connection-retirement.js";
/** Single default connection per provider, stored in `connections` keyed by service. */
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
            credential: JSON.parse(await this.codec.decode(row.value)),
            healthCheckedAt: row.health_checked_at ?? undefined,
            healthErrorCode: row.health_error ?? undefined,
        };
    }
    async get(service) {
        return this.selectOne("service = ?", [service]);
    }
    async getById(id) {
        return this.selectOne("id = ?", [id]);
    }
    async list() {
        const [rows] = await this.transaction([
            { sql: "select * from connections order by service", values: [] },
        ]);
        return Promise.all(rows.map((row) => this.read(row)));
    }
    async selectOne(sql, values) {
        const [[row]] = await this.transaction([
            { sql: `select * from connections where ${sql}`, values },
        ]);
        return row ? this.read(row) : undefined;
    }
    async getRetirementGeneration(service) {
        const [, [row]] = await this.transaction([
            initializeRetirement(service, crypto.randomUUID()),
            { sql: "select generation from connection_retirements where service = ?", values: [service] },
        ]);
        return row.generation;
    }
    async set(service, credential) {
        const stored = await this.writeCredential(service, credential, undefined);
        if (!stored)
            throw new Error("Connection upsert did not return the stored row.");
        return stored;
    }
    async setIfCurrentGeneration(service, credential, retirementGeneration) {
        return this.writeCredential(service, credential, retirementGeneration);
    }
    async writeCredential(service, credential, retirementGeneration) {
        const value = await this.codec.encode(JSON.stringify(credential));
        const id = crypto.randomUUID();
        const revision = crypto.randomUUID();
        const fence = retirementGeneration === undefined
            ? { sql: "1 = 1", values: [] }
            : retirementMatches(service, retirementGeneration);
        const [, [row]] = await this.transaction([
            retirementGeneration === undefined
                ? { sql: "select 1", values: [] }
                : lockRetirement(service, retirementGeneration),
            {
                sql: `insert into connections (service, id, revision, value, updated_at)
          select ?, ?, ?, ?, ? where ${fence.sql}
          on conflict(service) do update set
            revision = excluded.revision, value = excluded.value, updated_at = excluded.updated_at,
            health_checked_at = null, health_error = null
          returning id, revision`,
                values: [service, id, revision, value, new Date().toISOString(), ...fence.values],
            },
        ]);
        if (!row)
            return undefined;
        return {
            id: row.id,
            revision: row.revision,
            service,
            credential,
        };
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
    async updateCredential(input, _refresh = false) {
        const value = await this.codec.encode(JSON.stringify(input.credential));
        const [, [row]] = await this.transaction([
            { sql: "update connections set revision = revision where service = ?", values: [input.service] },
            {
                sql: `update connections set revision = ?, value = ?, updated_at = ?
          where service = ? and id = ? and revision = ? returning id`,
                values: [
                    crypto.randomUUID(),
                    value,
                    new Date().toISOString(),
                    input.service,
                    input.id,
                    input.revision,
                ],
            },
        ]);
        return row !== undefined;
    }
    async delete(service, target) {
        // Only a matching target can authorize this transaction's retirement and cleanup.
        const generation = crypto.randomUUID();
        const retirement = retirementMatches(service, generation);
        const eligible = target
            ? "exists (select 1 from connections where service = ? and id = ? and revision = ?)"
            : "1 = 1";
        const eligibilityValues = target ? [service, target.id, target.revision] : [];
        const results = await this.transaction([
            initializeRetirement(service, crypto.randomUUID()),
            { sql: "update connection_retirements set generation = generation where service = ?", values: [service] },
            { sql: "update connections set revision = revision where service = ?", values: [service] },
            {
                sql: `update connection_retirements set generation = ? where service = ? and ${eligible}`,
                values: [generation, service, ...eligibilityValues],
            },
            {
                sql: `delete from connections where service = ? and ${retirement.sql} returning id`,
                values: [service, ...retirement.values],
            },
            {
                sql: `delete from oauth_states where service = ? and ${retirement.sql}`,
                values: [service, ...retirement.values],
            },
            { sql: "select id, revision from connections where service = ?", values: [service] },
        ]);
        const deleted = results[4][0];
        const current = results.at(-1)[0];
        if (target && !deleted && (current?.id !== target.id || current?.revision !== target.revision))
            throw new ConnectionError("connection_changed", "The connection changed before it could be disconnected.");
        if (current)
            throw new HttpRequestError("connection_changed", "The connection changed before it could be disconnected.", 409);
    }
}

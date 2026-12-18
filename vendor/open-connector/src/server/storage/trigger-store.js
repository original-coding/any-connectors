import { HttpRequestError } from "../api/http-utils.js";
export class SqlTriggerStore {
    transaction;
    codec;
    constructor(transaction, codec) {
        this.transaction = transaction;
        this.codec = codec;
    }
    async getSourceApplication(owner, id) {
        const [[row]] = await this.transaction([
            {
                sql: "select revision, value from trigger_source_applications where owner = ? and id = ?",
                values: [owner, id],
            },
        ]);
        return row
            ? {
                revision: Number(row.revision),
                application: JSON.parse(await this.codec.decode(row.value)),
            }
            : null;
    }
    async saveSourceApplication(owner, id, revision, application) {
        const value = await this.codec.encode(JSON.stringify(application));
        const [[row]] = await this.transaction([
            revision === null
                ? {
                    sql: "insert into trigger_source_applications (id, owner, revision, value) values (?, ?, 1, ?) on conflict (id) do nothing returning id",
                    values: [id, owner, value],
                }
                : {
                    sql: "update trigger_source_applications set revision = revision + 1, value = ? where id = ? and owner = ? and revision = ? returning id",
                    values: [value, id, owner, revision],
                },
        ]);
        return !!row;
    }
    async read(row) {
        return JSON.parse(await this.codec.decode(row.value));
    }
    async list(scope) {
        const [rows] = await this.transaction([
            scope === undefined
                ? { sql: "select value from trigger_subscriptions order by id", values: [] }
                : {
                    sql: `select value from trigger_subscriptions
              where connection_id in (select id from connections where scope = ?) order by id`,
                    values: [scope],
                },
        ]);
        return Promise.all(rows.map((row) => this.read(row)));
    }
    async listFlowTriggersForMaintenance(now, limit) {
        const [rows] = await this.transaction([
            {
                sql: `select value from trigger_subscriptions where mode <> 'resource-set'
      and status in ('active', 'deleting') and maintenance_at <= ? and (lease_until is null or lease_until <= ?)
      order by maintenance_at, id limit ?`,
                values: [now, now, limit],
            },
        ]);
        return Promise.all(rows.map((row) => this.read(row)));
    }
    async getFlowTrigger(id) {
        const [[row]] = await this.transaction([
            { sql: "select value from trigger_subscriptions where id = ?", values: [id] },
        ]);
        return row ? this.read(row) : null;
    }
    async insertFlowTrigger(record) {
        const value = await this.codec.encode(JSON.stringify(record));
        const [, , [row]] = await this.transaction([
            {
                sql: "update connections set revision = revision where id = ? and revision = ? and source = 'local' returning id",
                values: [record.connectionId, record.connectionRevision],
            },
            { sql: "update runtime_tokens set name = name where id = ? returning id", values: [record.tokenId] },
            {
                sql: `insert into trigger_subscriptions (id, mode, token_id, connection_id, trigger_id, status, reconcile_at, value)
        select ?, ?, ?, ?, ?, ?, ?, ? where exists (select 1 from connections where id = ? and revision = ? and source = 'local')
        and (? = 'resource-set' or exists (select 1 from runtime_tokens where id = ?))
        on conflict (id) do nothing returning value`,
                values: [
                    record.id,
                    record.mode,
                    record.tokenId,
                    record.connectionId,
                    record.triggerId,
                    record.status,
                    record.reconcileAt,
                    value,
                    record.connectionId,
                    record.connectionRevision,
                    record.mode,
                    record.tokenId,
                ],
            },
        ]);
        const existing = row ? await this.read(row) : await this.getFlowTrigger(record.id);
        if (!existing)
            throw new HttpRequestError("trigger_connection_error", "The connection or runtime token changed while creating the subscription.", 409);
        return existing;
    }
    async claimFlowTrigger(id, owner, now, until) {
        const [[row]] = await this.transaction([
            {
                sql: `update trigger_subscriptions set lease_owner = ?, lease_until = ?
      where id = ? and (lease_until is null or lease_until <= ?) returning id`,
                values: [owner, until, id, now],
            },
        ]);
        return !!row;
    }
    async saveFlowTrigger(record, owner, now) {
        const value = await this.codec.encode(JSON.stringify(record));
        const [[row]] = await this.transaction([
            {
                sql: `update trigger_subscriptions set status = ?, reconcile_at = ?, maintenance_at = ?, value = ?
      where id = ? and lease_owner = ? and lease_until > ? returning id`,
                values: [record.status, record.reconcileAt, now + 60_000, value, record.id, owner, now],
            },
        ]);
        return !!row;
    }
    async releaseFlowTrigger(id, owner) {
        await this.transaction([
            {
                sql: "update trigger_subscriptions set lease_owner = null, lease_until = null where id = ? and lease_owner = ?",
                values: [id, owner],
            },
        ]);
    }
}

import { initializeRetirement, lockRetirement, retirementMatches } from "./connection-retirement.js";
import { queueSaasConnections, queueSaasRequests } from "./saas-project-store.js";
/** Shared SQL lifecycle for SQLite, PostgreSQL and D1. Secrets use the runtime's codec. */
/** The owner of connection requests started for a scope, by its tenant token or by the admin. */
export function scopeOwner(scope) {
    return `scope:${scope}`;
}
export class ConnectionRequestStore {
    transaction;
    secretCodec;
    constructor(transaction, secretCodec) {
        this.transaction = transaction;
        this.secretCodec = secretCodec;
    }
    async create(pending) {
        const now = Date.parse(pending.createdAt);
        const value = await this.secretCodec.encode(JSON.stringify(pending));
        const fence = retirementMatches(pending.service, pending.connectionName, pending.retirementGeneration);
        await this.transaction([
            initializeRetirement(pending.service, pending.connectionName, pending.retirementGeneration),
            lockRetirement(pending.service, pending.connectionName, pending.retirementGeneration),
            ...this.retireRequests(pending.owner, pending.service, now, fence),
            {
                sql: `insert into connection_requests (id, owner, service, state, phase, status, value, expires_at, created_at, updated_at, connection_name)
          select ?, ?, ?, ?, 'pending', 'initiated', ?, ?, ?, ?, ? where ${fence.sql}`,
                values: [
                    pending.connectionRequestId,
                    pending.owner,
                    pending.service,
                    pending.state,
                    value,
                    pending.expiresAt,
                    now,
                    now,
                    pending.connectionName,
                    ...fence.values,
                ],
            },
        ]);
    }
    async get(id, owner) {
        const now = Date.now();
        const [[row]] = await this.transaction([
            {
                sql: `select id, service, status, app_id, error_code, error_message, expires_at, created_at, updated_at from connection_requests where id = ? and ${owner === undefined ? "1 = 1" : "owner = ?"} and expires_at > ?`,
                values: [id, ...(owner === undefined ? [] : [owner]), new Date(now - 86_400_000).toISOString()],
            },
        ]);
        if (!row)
            return undefined;
        return {
            connectionRequestId: row.id,
            service: row.service,
            status: row.status === "initiated" && Date.parse(row.expires_at) <= now
                ? "expired"
                : row.status,
            appId: row.app_id,
            errorCode: row.error_code,
            errorMessage: row.error_message,
            expiresAt: row.expires_at,
            createdAt: Number(row.created_at),
            updatedAt: Number(row.updated_at),
        };
    }
    async claim(state) {
        const [[row]] = await this.transaction([
            {
                sql: "update connection_requests set phase = 'processing', updated_at = ? where kind = 'local' and state = ? and phase = 'pending' and expires_at > ? returning value",
                values: [Date.now(), state, new Date().toISOString()],
            },
        ]);
        return row
            ? JSON.parse(await this.secretCodec.decode(row.value))
            : undefined;
    }
    async cancelPending(owner) {
        const [rows] = await this.transaction([
            {
                sql: `update connection_requests set phase = 'completed', status = 'failed', error_code = 'scope_deleted', error_message = 'The scope was deleted.', value = null, updated_at = ?
        where kind = 'local' and owner = ? and phase in ('pending', 'processing') returning id`,
                values: [Date.now(), owner],
            },
        ]);
        return rows.length;
    }
    async fail(id, errorCode, errorMessage) {
        await this.transaction([
            {
                sql: `update connection_requests set phase = 'completed', status = 'failed', error_code = ?, error_message = ?, value = null, updated_at = ?
        where kind = 'local' and id = ? and phase = 'processing'`,
                values: [errorCode, errorMessage, Date.now(), id],
            },
        ]);
    }
    async complete(pending, credential, signal) {
        const id = pending.target?.id ?? crypto.randomUUID();
        const revision = crypto.randomUUID();
        const value = await this.secretCodec.encode(JSON.stringify(credential));
        const accountId = credential.authType !== "no_auth" && credential.metadata.providerAccountVerified === true
            ? credential.profile.accountId
            : null;
        signal?.throwIfAborted();
        const now = new Date();
        const fence = retirementMatches(pending.service, pending.connectionName, pending.retirementGeneration);
        const active = `exists (select 1 from connection_requests where kind = 'local' and id = ? and phase = 'processing') and ${fence.sql}`;
        const write = pending.target
            ? {
                sql: `update connections set value = ?, revision = ?, updated_at = ?, source = 'local',
            managed_project_id = null, provider_config_id = null, external_user_id = null, remote_account_id = null, local_request_id = null, provider_account_id = ? where id = ? and revision = ? and ${active}
            and (not exists (select 1 from trigger_subscriptions where connection_id = connections.id and mode <> 'resource-set' and status in ('active', 'deleting'))
              or (provider_account_id is not null and provider_account_id = ?)) returning id`,
                values: [
                    value,
                    revision,
                    now.toISOString(),
                    accountId,
                    id,
                    pending.target.revision,
                    pending.connectionRequestId,
                    ...fence.values,
                    accountId,
                ],
            }
            : {
                sql: `insert into connections (id, revision, service, connection_name, value, updated_at, provider_account_id, scope)
        select ?, ?, ?, ?, ?, ?, ?, ? where ${active} returning id`,
                values: [
                    id,
                    revision,
                    pending.service,
                    pending.connectionName,
                    value,
                    now.toISOString(),
                    accountId,
                    pending.scope ?? null,
                    pending.connectionRequestId,
                    ...fence.values,
                ],
            };
        const results = await this.transaction([
            lockRetirement(pending.service, pending.connectionName, pending.retirementGeneration),
            // Lock the request row before the connection write. A concurrent cancelPending (scope deletion) then either
            // commits first, so `active` below no longer matches and nothing is stored, or waits for this transaction and
            // finds the request completed, in which case the deletion's later sweep sees the stored connection.
            {
                sql: "update connection_requests set updated_at = updated_at where kind = 'local' and id = ? and phase = 'processing'",
                values: [pending.connectionRequestId],
            },
            { sql: "update connections set revision = revision where id = ?", values: [id] },
            queueSaasConnections(`id = ? and revision = ? and ${active}`, [
                id,
                pending.target?.revision ?? "",
                pending.connectionRequestId,
                ...fence.values,
            ]),
            write,
            {
                sql: `update connection_requests set phase = 'completed', status = 'connected', app_id = ?, value = null, updated_at = ?
          where kind = 'local' and id = ? and phase = 'processing' and exists (select 1 from connections where id = ? and revision = ?)`,
                values: [id, now.getTime(), pending.connectionRequestId, id, revision],
            },
        ]);
        return results[4].length ? id : undefined;
    }
    retireRequests(owner, service, now, fence = { sql: "1 = 1", values: [] }) {
        const expired = `expires_at <= ? and ${fence.sql}`;
        const superseded = `owner = ? and service = ? and phase = 'pending' and ${fence.sql}`;
        const expiredValues = [new Date(now - 86_400_000).toISOString(), ...fence.values];
        const supersededValues = [owner, service, ...fence.values];
        return [
            queueSaasRequests(expired, expiredValues),
            queueSaasRequests(superseded, supersededValues),
            {
                sql: `update connection_requests set phase = 'completed', status = 'failed', error_code = 'request_expired',
          value = null, candidate_value = null, lease_id = null, lease_until = null, updated_at = ?
          where kind = 'saas' and phase <> 'completed' and ${expired}`,
                values: [now, ...expiredValues],
            },
            {
                sql: `delete from connection_requests where ${expired}`,
                values: expiredValues,
            },
            {
                sql: `update connection_requests set phase = 'completed', status = 'failed', error_code = 'request_superseded',
          error_message = 'A newer authorization request replaced this request.', value = null, candidate_value = null,
          lease_id = null, lease_until = null, updated_at = ? where ${superseded} and (kind = 'saas' or expires_at > ?)`,
                values: [now, ...supersededValues, new Date(now).toISOString()],
            },
        ];
    }
    async createSaas(pending) {
        if (!this.secretCodec.encrypted)
            throw new Error("SaaS requests require encrypted storage.");
        const value = await this.secretCodec.encode(JSON.stringify(pending));
        const leaseId = crypto.randomUUID();
        const returnUri = pending.returnUri ? await this.secretCodec.encode(pending.returnUri) : null;
        const now = Date.now();
        await this.transaction([
            ...this.retireRequests(pending.owner, pending.service, now),
            {
                sql: `insert into connection_requests
          (id, owner, service, state, kind, phase, saas_phase, status, value, expires_at, created_at, updated_at,
           managed_project_id, provider_config_id, external_user_id, lease_id, lease_until, return_uri)
          values (?, ?, ?, ?, 'saas', 'pending', 'creating', 'initiated', ?, ?, ?, ?,
          (select managed_project_id from managed_project where managed_project_id = ?), ?, ?, ?, ?, ?)`,
                values: [
                    pending.connectionRequestId,
                    pending.owner,
                    pending.service,
                    crypto.randomUUID(),
                    value,
                    pending.expiresAt,
                    Date.parse(pending.createdAt),
                    now,
                    pending.managedProjectId,
                    pending.providerConfigId,
                    pending.externalUserId,
                    leaseId,
                    now + 45_000,
                    returnUri,
                ],
            },
        ]);
        return { pending, leaseId, phase: "creating", remoteRequestId: null, pollAttempts: 0 };
    }
    async claimSaas(id, owner, now = Date.now()) {
        const leaseId = crypto.randomUUID();
        const [[row]] = await this.transaction([
            {
                sql: `update connection_requests set lease_id = ?, lease_until = ?, updated_at = ?
        where id = ? and owner = ? and kind = 'saas' and phase = 'pending' and expires_at > ?
        and next_poll_at <= ? and (lease_until is null or lease_until <= ?) returning *`,
                values: [leaseId, now + 45_000, now, id, owner, new Date(now - 86_400_000).toISOString(), now, now],
            },
        ]);
        if (!row)
            return undefined;
        return {
            pending: JSON.parse(await this.secretCodec.decode(row.value)),
            leaseId,
            pollAttempts: Number(row.poll_attempts),
            phase: row.saas_phase,
            remoteRequestId: row.remote_request_id,
            candidate: row.candidate_value
                ? {
                    ...JSON.parse(await this.secretCodec.decode(row.candidate_value)),
                    connectedAccountId: row.remote_account_id,
                }
                : undefined,
        };
    }
    async saveSaasRequest(lease, remoteRequestId, expiresAt) {
        const now = Date.now();
        const [[row]] = await this.transaction([
            {
                sql: `update connection_requests set remote_request_id = ?, expires_at = coalesce(?, expires_at), saas_phase = 'pending', updated_at = ?
        where id = ? and kind = 'saas' and phase = 'pending' and saas_phase = 'creating' and lease_id = ? and lease_until > ? returning id`,
                values: [remoteRequestId, expiresAt ?? null, now, lease.pending.connectionRequestId, lease.leaseId, now],
            },
        ]);
        return !!row;
    }
    async saveSaasCandidate(lease, candidate) {
        const value = await this.secretCodec.encode(JSON.stringify({ profile: candidate.profile, status: candidate.status, comment: candidate.comment }));
        const now = Date.now();
        const [[row]] = await this.transaction([
            {
                sql: `update connection_requests set remote_account_id = ?, candidate_value = ?, saas_phase = 'candidate', updated_at = ?
        where id = ? and kind = 'saas' and phase = 'pending' and saas_phase = 'pending'
        and lease_id = ? and lease_until > ? returning id`,
                values: [candidate.connectedAccountId, value, now, lease.pending.connectionRequestId, lease.leaseId, now],
            },
        ]);
        return !!row;
    }
    async releaseSaas(lease, nextPollAt, failed = false) {
        const now = Date.now();
        const [[row]] = await this.transaction([
            {
                sql: `update connection_requests set lease_id = null, lease_until = null, next_poll_at = ?, poll_attempts = ?
        where id = ? and kind = 'saas' and phase = 'pending' and lease_id = ? and lease_until > ? returning id`,
                values: [
                    Math.max(nextPollAt, now + 2_000),
                    failed ? lease.pollAttempts + 1 : 0,
                    lease.pending.connectionRequestId,
                    lease.leaseId,
                    now,
                ],
            },
        ]);
        return !!row;
    }
    async failSaas(lease, code, message) {
        const now = Date.now();
        const active = "id = ? and lease_id = ? and lease_until > ? and phase = 'pending' and kind = 'saas'";
        const values = [lease.pending.connectionRequestId, lease.leaseId, now];
        const [, rows] = await this.transaction([
            queueSaasRequests(active, values),
            {
                sql: `update connection_requests set phase = 'completed', status = 'failed', error_code = ?, error_message = ?,
          value = null, candidate_value = null, lease_id = null, lease_until = null, updated_at = ? where ${active} returning id`,
                values: [code, message, now, ...values],
            },
        ]);
        return rows.length > 0;
    }
    async getSaasReturnUri(id, owner) {
        const [[row]] = await this.transaction([
            {
                sql: "select return_uri from connection_requests where id = ? and owner = ? and kind = 'saas' and phase = 'completed' and expires_at > ?",
                values: [id, owner, new Date(Date.now() - 86_400_000).toISOString()],
            },
        ]);
        return row?.return_uri ? this.secretCodec.decode(row.return_uri) : undefined;
    }
    async cancelSaas(id, owner) {
        await this.transaction([
            queueSaasRequests("id = ? and owner = ?", [id, owner]),
            {
                sql: `update connection_requests set phase = 'completed', status = 'failed', error_code = 'request_cancelled',
          value = null, candidate_value = null, lease_id = null, lease_until = null, updated_at = ?
          where id = ? and owner = ? and kind = 'saas' and phase <> 'completed'`,
                values: [Date.now(), id, owner],
            },
        ]);
    }
    async expireSaas(now = Date.now()) {
        await this.transaction([
            queueSaasRequests("expires_at <= ?", [new Date(now - 86_400_000).toISOString()]),
            {
                sql: `update connection_requests set phase = 'completed', status = 'failed', error_code = 'request_expired',
          value = null, candidate_value = null, lease_id = null, lease_until = null, updated_at = ?
          where kind = 'saas' and phase <> 'completed' and expires_at <= ?`,
                values: [now, new Date(now - 86_400_000).toISOString()],
            },
        ]);
    }
    async completeSaas(lease) {
        const { pending } = lease;
        const now = Date.now();
        const id = pending.target?.id ?? pending.connectionId;
        const revision = crypto.randomUUID();
        const active = `id = ? and kind = 'saas' and phase = 'pending' and saas_phase = 'candidate'
      and lease_id = ? and lease_until > ? and expires_at > ?`;
        const activeValues = [pending.connectionRequestId, lease.leaseId, now, new Date(now - 86_400_000).toISOString()];
        const target = pending.target
            ? "exists (select 1 from connections where id = ? and revision = ? and not exists (select 1 from trigger_subscriptions where connection_id = connections.id and mode <> 'resource-set' and status in ('active', 'deleting')))"
            : "not exists (select 1 from connections where service = ? and connection_name = ?)";
        const targetValues = pending.target ? [id, pending.target.revision] : [pending.service, pending.connectionName];
        const results = await this.transaction([
            { sql: "update connections set revision = revision where id = ?", values: [id] },
            queueSaasConnections(`id = ? and revision = ? and exists (select 1 from connection_requests where ${active} and remote_account_id <> connections.remote_account_id)`, [id, pending.target?.revision ?? "", ...activeValues]),
            {
                sql: `insert into connections
          (id, revision, service, connection_name, value, updated_at, source, managed_project_id, provider_config_id, external_user_id, remote_account_id, local_request_id)
          select ?, ?, service, ?, candidate_value, ?, 'saas', managed_project_id, provider_config_id, external_user_id, remote_account_id, id
          from connection_requests where ${active} and ${target}
          on conflict (id) do update set revision = excluded.revision, value = excluded.value, updated_at = excluded.updated_at,
            source = excluded.source, managed_project_id = excluded.managed_project_id, provider_config_id = excluded.provider_config_id,
            external_user_id = excluded.external_user_id, remote_account_id = excluded.remote_account_id, local_request_id = excluded.local_request_id returning id`,
                values: [id, revision, pending.connectionName, new Date(now).toISOString(), ...activeValues, ...targetValues],
            },
            {
                sql: `update connection_requests set phase = 'completed', status = 'connected', app_id = ?, value = null,
          candidate_value = null, lease_id = null, lease_until = null, updated_at = ?
          where ${active} and exists (select 1 from connections where id = ? and revision = ?) returning id`,
                values: [id, now, ...activeValues, id, revision],
            },
            queueSaasRequests(active, activeValues),
            {
                sql: `update connection_requests set phase = 'completed', status = 'failed', error_code = 'request_key_conflict', error_message = 'The connection changed during authorization.',
          value = null, candidate_value = null, lease_id = null, lease_until = null, updated_at = ? where ${active} returning id`,
                values: [now, ...activeValues],
            },
        ]);
        return results[3].length ? "connected" : results[5].length ? "conflict" : "lease_lost";
    }
}

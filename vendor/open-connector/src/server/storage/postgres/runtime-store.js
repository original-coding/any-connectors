import { Pool } from "pg";
import { parseRuntimeActionHttpResult } from "../../api/runtime-api.js";
import { PlainTextSecretCodec } from "../../secrets/secret-codec-core.js";
import { ConnectionRequestStore } from "../connection-request-store.js";
import { SqlConnectionStore } from "../connection-store.js";
import { CustomMcpStore } from "../custom-mcp-store.js";
import { SqlOAuthStateStore } from "../oauth-state-store.js";
import { listRunLogs, parseJson, readRunLogRow, readRuntimePolicyRow, readRuntimeTokenRow, decodeOAuthClientConfigs, readString, runtimeTokenColumns, } from "../runtime-sql.js";
import { DEFAULT_RUN_LIMIT } from "../runtime-store.js";
import { SaasProjectStore } from "../saas-project-store.js";
import { SqlTriggerStore } from "../trigger-store.js";
import { assertPostgresSchemaReady } from "./migrations.js";
export class PostgresRuntimeDatabase {
    customMcpStore;
    saasProjectStore;
    connectionRequestStore;
    connectionStore;
    triggerStore;
    oauthClientConfigStore;
    oauthStateStore;
    runtimeTokenStore;
    runtimePolicyStore;
    runLogStore;
    idempotencyStore;
    marketplaceStore;
    oauthClientStore;
    oauthCodeStore;
    oauthTokenStore;
    oauthSigningKeyStore;
    pool;
    secretCodec;
    constructor(pool, options) {
        this.pool = pool;
        this.secretCodec = options.secretCodec ?? new PlainTextSecretCodec();
        const transaction = (statements) => runInTransaction(pool, async (client) => {
            // Serialize request transitions across processes, including first requests with no row to lock.
            await client.query("select pg_advisory_xact_lock(1326382671, 2)");
            const results = [];
            for (const { sql, values } of statements) {
                let index = 0;
                results.push((await client.query(sql.replaceAll("?", () => `$${++index}`), values)).rows);
            }
            return results;
        });
        this.customMcpStore = new CustomMcpStore({
            secretCodec: this.secretCodec,
            transaction,
            read: async (sql) => (await pool.query(sql)).rows,
        });
        this.connectionRequestStore = new ConnectionRequestStore(transaction, this.secretCodec);
        this.connectionStore = new SqlConnectionStore(transaction, this.secretCodec);
        this.triggerStore = new SqlTriggerStore(transaction, this.secretCodec);
        this.saasProjectStore = new SaasProjectStore(transaction, this.secretCodec);
        this.oauthClientConfigStore = new PostgresOAuthClientConfigStore(pool, this.secretCodec);
        this.oauthStateStore = new SqlOAuthStateStore(transaction, this.secretCodec);
        this.runtimeTokenStore = new PostgresRuntimeTokenStore(pool);
        this.runtimePolicyStore = new PostgresRuntimePolicyStore(pool);
        this.runLogStore = new PostgresRunLogStore(pool, options.runLimit ?? DEFAULT_RUN_LIMIT);
        this.idempotencyStore = new PostgresIdempotencyStore(pool, this.secretCodec);
        this.marketplaceStore = new PostgresMarketplaceStore(pool);
        this.oauthClientStore = new PostgresOAuthClientStore(pool);
        this.oauthCodeStore = new PostgresOAuthCodeStore(pool);
        this.oauthTokenStore = new PostgresOAuthTokenStore(pool);
        this.oauthSigningKeyStore = new PostgresOAuthSigningKeyStore(pool);
    }
    static async open(connectionString, options = {}) {
        const pool = new Pool({
            application_name: "open-connector",
            connectionString,
            connectionTimeoutMillis: options.connectionTimeoutMs ?? 10_000,
            max: options.poolMax ?? 10,
        });
        pool.on("error", (error) => {
            options.logger?.error({ err: error }, "postgres idle client error");
        });
        try {
            await assertPostgresSchemaReady(pool, options.migrations);
            return new PostgresRuntimeDatabase(pool, options);
        }
        catch (error) {
            await pool.end();
            throw error;
        }
    }
    async close() {
        await this.pool.end();
    }
    async resetRuntimeData() {
        await runInTransaction(this.pool, async (client) => {
            await client.query("select pg_advisory_xact_lock(1326382671, 2)");
            await client.query("update connection_retirements set generation = $1", [crypto.randomUUID()]);
            await client.query(`
        delete from oauth_sources;
        delete from saas_cleanup;
        delete from managed_project;
        delete from trigger_source_applications;
        delete from trigger_subscriptions;
      delete from connections;
        delete from oauth_client_configs;
        delete from oauth_states;
        delete from connection_requests;
        delete from runtime_tokens;
        delete from runtime_policy;
        delete from runs;
        delete from idempotency_records;
        delete from custom_mcp;
      delete from marketplace_config;
        delete from provider_preferences;
      `);
        });
    }
    async rotateSecretCodec(nextSecretCodec) {
        await runInTransaction(this.pool, async (client) => {
            await client.query("select pg_advisory_xact_lock(1326382671, 2)");
            await client.query("lock table connections, oauth_client_configs, oauth_states, connection_requests, idempotency_records, managed_project, oauth_sources, saas_cleanup, instance_identity, trigger_subscriptions, trigger_source_applications in access exclusive mode");
            const project = await client.query("select value from managed_project where id = 1");
            if (project.rows.length && !nextSecretCodec.encrypted)
                throw new Error("SaaS project configuration requires encrypted storage.");
            for (const row of project.rows) {
                const value = await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "value")));
                await client.query("update managed_project set value = $1 where id = 1", [value]);
            }
            const candidates = await client.query("select id, candidate_value from connection_requests where candidate_value is not null");
            for (const row of candidates.rows) {
                const value = await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "candidate_value")));
                await client.query("update connection_requests set candidate_value = $1 where id = $2", [
                    value,
                    readString(row, "id"),
                ]);
            }
            const returnUris = await client.query("select id, return_uri from connection_requests where return_uri is not null");
            for (const row of returnUris.rows) {
                const value = await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "return_uri")));
                await client.query("update connection_requests set return_uri = $1 where id = $2", [
                    value,
                    readString(row, "id"),
                ]);
            }
            const triggerRows = await client.query("select id, value from trigger_subscriptions");
            for (const row of triggerRows.rows)
                await client.query("update trigger_subscriptions set value = $1 where id = $2", [
                    await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "value"))),
                    readString(row, "id"),
                ]);
            const sourceRows = await client.query("select id, value from trigger_source_applications");
            for (const row of sourceRows.rows)
                await client.query("update trigger_source_applications set value = $1 where id = $2", [
                    await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "value"))),
                    readString(row, "id"),
                ]);
            const connectionRows = await client.query("select service, connection_name, value from connections");
            const connections = await Promise.all(connectionRows.rows.map(async (row) => ({
                service: readString(row, "service"),
                connectionName: readString(row, "connection_name"),
                value: await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "value"))),
            })));
            for (const connection of connections) {
                await client.query("update connections set value = $1 where service = $2 and connection_name = $3", [
                    connection.value,
                    connection.service,
                    connection.connectionName,
                ]);
            }
            const configRows = await client.query("select service, value from oauth_client_configs");
            const configs = await Promise.all(configRows.rows.map(async (row) => ({
                service: readString(row, "service"),
                value: await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "value"))),
            })));
            for (const config of configs) {
                await client.query("update oauth_client_configs set value = $1 where service = $2", [
                    config.value,
                    config.service,
                ]);
            }
            const requestRows = await client.query("select id, value from connection_requests where value is not null");
            for (const row of requestRows.rows) {
                const value = await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "value")));
                await client.query("update connection_requests set value = $1 where id = $2", [value, readString(row, "id")]);
            }
            const stateRows = await client.query("select state, value from oauth_states");
            const states = await Promise.all(stateRows.rows.map(async (row) => ({
                state: readString(row, "state"),
                value: await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "value"))),
            })));
            for (const state of states) {
                await client.query("update oauth_states set value = $1 where state = $2", [state.value, state.state]);
            }
            const responseRows = await client.query("select key_hash, response_value from idempotency_records where response_value is not null");
            const responses = await Promise.all(responseRows.rows.map(async (row) => ({
                keyHash: readString(row, "key_hash"),
                value: await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "response_value"))),
            })));
            for (const response of responses) {
                await client.query("update idempotency_records set response_value = $1 where key_hash = $2", [
                    response.value,
                    response.keyHash,
                ]);
            }
            const marketplaceRows = await client.query("select value from marketplace_config where id = 1");
            const marketplaceRow = marketplaceRows.rows[0];
            if (marketplaceRow) {
                const config = parseJson(readString(marketplaceRow, "value"));
                config.apiKeyEncrypted = await nextSecretCodec.encode(await this.secretCodec.decode(config.apiKeyEncrypted));
                await client.query("update marketplace_config set value = $1 where id = 1", [JSON.stringify(config)]);
            }
        });
    }
}
class PostgresMarketplaceStore {
    pool;
    constructor(pool) {
        this.pool = pool;
    }
    async getConfig() {
        const result = await this.pool.query("select value from marketplace_config where id = 1");
        const row = result.rows[0];
        return row ? parseJson(readString(row, "value")) : undefined;
    }
    async setConfig(config) {
        await this.pool.query("insert into marketplace_config (id, value) values (1, $1) on conflict(id) do update set value = excluded.value", [JSON.stringify(config)]);
    }
    async deleteConfig() {
        await this.pool.query("delete from marketplace_config where id = 1");
    }
    async listProviderPreferences() {
        const result = await this.pool.query("select service, enabled, created_at, updated_at from provider_preferences order by service");
        return result.rows.map((row) => ({
            service: readString(row, "service"),
            enabled: row.enabled === true,
            createdAt: readString(row, "created_at"),
            updatedAt: readString(row, "updated_at"),
        }));
    }
    async setProviderPreference(preference) {
        await this.pool.query("insert into provider_preferences (service, enabled, created_at, updated_at) values ($1, $2, $3, $4) on conflict(service) do update set enabled = excluded.enabled, updated_at = excluded.updated_at", [preference.service, preference.enabled, preference.createdAt, preference.updatedAt]);
    }
}
class PostgresOAuthClientConfigStore {
    pool;
    secretCodec;
    constructor(pool, secretCodec) {
        this.pool = pool;
        this.secretCodec = secretCodec;
    }
    async get(service) {
        const result = await this.pool.query("select value from oauth_client_configs where service = $1", [
            service,
        ]);
        const row = result.rows[0];
        return row ? parseJson(await this.secretCodec.decode(readString(row, "value"))) : undefined;
    }
    async set(config) {
        await this.pool.query(`
        insert into oauth_client_configs (service, value, updated_at)
        values ($1, $2, $3)
        on conflict(service) do update set value = excluded.value, updated_at = excluded.updated_at
      `, [config.service, await this.secretCodec.encode(JSON.stringify(config)), new Date().toISOString()]);
    }
    async delete(service) {
        await this.pool.query("delete from oauth_client_configs where service = $1", [service]);
    }
    async list(excludedServices) {
        const result = await this.pool.query("select service, value from oauth_client_configs order by service");
        return decodeOAuthClientConfigs(result.rows, this.secretCodec, excludedServices);
    }
}
class PostgresRuntimeTokenStore {
    pool;
    constructor(pool) {
        this.pool = pool;
    }
    async add(record) {
        await this.pool.query(`
        insert into runtime_tokens (
          ${runtimeTokenColumns}
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      `, [
            record.id,
            record.name,
            record.tokenHash,
            JSON.stringify(record.allowedActions),
            JSON.stringify(record.blockedActions),
            JSON.stringify(record.allowedProxies),
            JSON.stringify(record.allowedConnections ?? []),
            JSON.stringify(record.allowedTriggers ?? []),
            record.createdAt,
            record.lastUsedAt ?? null,
            record.scope ?? null,
            record.allowConnect ? 1 : 0,
        ]);
    }
    async list() {
        const result = await this.pool.query(`
      select ${runtimeTokenColumns}
      from runtime_tokens
      order by created_at desc, id desc
    `);
        return result.rows.map(readRuntimeTokenRow);
    }
    async hasAny() {
        const result = await this.pool.query("select 1 from runtime_tokens limit 1");
        return result.rows.length > 0;
    }
    async findByHash(tokenHash) {
        const result = await this.pool.query(`
        select ${runtimeTokenColumns}
        from runtime_tokens
        where token_hash = $1
      `, [tokenHash]);
        const row = result.rows[0];
        return row ? readRuntimeTokenRow(row) : undefined;
    }
    async findById(id) {
        const result = await this.pool.query(`
        select ${runtimeTokenColumns}
        from runtime_tokens
        where id = $1
      `, [id]);
        const row = result.rows[0];
        return row ? readRuntimeTokenRow(row) : undefined;
    }
    async updatePolicy(id, policy) {
        const result = await this.pool.query(`
        update runtime_tokens
        set allowed_actions = $1, blocked_actions = $2, allowed_proxies = $3, allowed_connections = $4, allowed_triggers = $5
        where id = $6
        returning ${runtimeTokenColumns}
      `, [
            JSON.stringify(policy.allowedActions),
            JSON.stringify(policy.blockedActions),
            JSON.stringify(policy.allowedProxies),
            JSON.stringify(policy.allowedConnections ?? []),
            JSON.stringify(policy.allowedTriggers ?? []),
            id,
        ]);
        const row = result.rows[0];
        return row ? readRuntimeTokenRow(row) : undefined;
    }
    async revoke(id) {
        const result = await this.pool.query("delete from runtime_tokens where id = $1", [id]);
        return (result.rowCount ?? 0) > 0;
    }
    async markUsed(id, usedAt) {
        await this.pool.query("update runtime_tokens set last_used_at = $1 where id = $2", [usedAt, id]);
    }
}
class PostgresOAuthClientStore {
    pool;
    constructor(pool) {
        this.pool = pool;
    }
    async add(record) {
        await this.pool.query(`
        insert into oauth_clients (
          client_id, client_name, registration_type, redirect_uris, scopes,
          token_endpoint_auth_method, client_secret_hash, metadata_document_url, created_at, rotated_at
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `, [
            record.clientId,
            record.clientName,
            record.registrationType,
            JSON.stringify(record.redirectUris),
            JSON.stringify(record.scopes),
            record.tokenEndpointAuthMethod,
            record.clientSecretHash ?? null,
            record.metadataDocumentUrl ?? null,
            record.createdAt,
            record.rotatedAt ?? null,
        ]);
    }
    async get(clientId) {
        const result = await this.pool.query("select * from oauth_clients where client_id = $1", [clientId]);
        const row = result.rows[0];
        return row ? readOAuthClientRow(row) : undefined;
    }
    async list() {
        const result = await this.pool.query("select * from oauth_clients order by created_at desc, client_id desc");
        return result.rows.map(readOAuthClientRow);
    }
    async update(record) {
        await this.pool.query(`
        update oauth_clients
        set client_name = $1, registration_type = $2, redirect_uris = $3, scopes = $4,
          token_endpoint_auth_method = $5, client_secret_hash = $6, metadata_document_url = $7, rotated_at = $8
        where client_id = $9
      `, [
            record.clientName,
            record.registrationType,
            JSON.stringify(record.redirectUris),
            JSON.stringify(record.scopes),
            record.tokenEndpointAuthMethod,
            record.clientSecretHash ?? null,
            record.metadataDocumentUrl ?? null,
            record.rotatedAt ?? null,
            record.clientId,
        ]);
    }
    async delete(clientId) {
        const result = await this.pool.query("delete from oauth_clients where client_id = $1", [clientId]);
        return (result.rowCount ?? 0) > 0;
    }
}
class PostgresOAuthCodeStore {
    pool;
    constructor(pool) {
        this.pool = pool;
    }
    async add(record) {
        await this.pool.query(`
        insert into oauth_authorization_codes (
          code_hash, client_id, redirect_uri, scope, code_challenge, resource,
          runtime_token_id, issued_at, expires_at, consumed_at
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `, [
            record.codeHash,
            record.clientId,
            record.redirectUri,
            record.scope,
            record.codeChallenge ?? null,
            record.resource ?? null,
            record.runtimeTokenId,
            record.issuedAt,
            record.expiresAt,
            record.consumedAt ?? null,
        ]);
    }
    async consume(codeHash) {
        // Single conditional UPDATE: atomic single-use even under concurrent exchanges.
        const result = await this.pool.query(`
        update oauth_authorization_codes
        set consumed_at = $1
        where code_hash = $2
          and consumed_at is null
          and expires_at > $1
        returning *
      `, [Date.now(), codeHash]);
        const row = result.rows[0];
        return row ? readOAuthCodeRow(row) : undefined;
    }
    async listByClient(clientId) {
        const result = await this.pool.query("select * from oauth_authorization_codes where client_id = $1", [clientId]);
        return result.rows.map((row) => readOAuthCodeRow(row));
    }
    async deleteByClient(clientId) {
        await this.pool.query("delete from oauth_authorization_codes where client_id = $1", [clientId]);
    }
    async deleteExpired(nowMs) {
        await this.pool.query("delete from oauth_authorization_codes where expires_at <= $1", [nowMs]);
    }
}
class PostgresOAuthTokenStore {
    pool;
    constructor(pool) {
        this.pool = pool;
    }
    async add(record) {
        await this.insert(record);
    }
    async insert(record) {
        await this.pool.query(`
        insert into oauth_tokens (
          token_hash, refresh_token_hash, client_id, runtime_token_id, scope, resource,
          issued_at, expires_at, refresh_expires_at, revoked_at, refresh_consumed_at
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      `, [
            record.tokenHash,
            record.refreshTokenHash ?? null,
            record.clientId,
            record.runtimeTokenId,
            record.scope,
            record.resource ?? null,
            record.issuedAt,
            record.expiresAt,
            record.refreshExpiresAt ?? null,
            record.revokedAt ?? null,
            record.refreshConsumedAt ?? null,
        ]);
    }
    async findByAccessTokenHash(tokenHash) {
        const result = await this.pool.query("select * from oauth_tokens where token_hash = $1", [tokenHash]);
        const row = result.rows[0];
        return row ? readOAuthTokenRow(row) : undefined;
    }
    async findByRefreshTokenHash(tokenHash) {
        const result = await this.pool.query("select * from oauth_tokens where refresh_token_hash = $1", [
            tokenHash,
        ]);
        const row = result.rows[0];
        return row ? readOAuthTokenRow(row) : undefined;
    }
    async rotateRefreshToken(oldRefreshTokenHash, successor) {
        // One transaction: the successor is inserted only when the old refresh
        // token is still redeemable, and a failed insert rolls the consumption
        // back so the old token stays redeemable. The hash is retained (only
        // refresh_consumed_at is stamped) so a replayed token stays mapped to
        // its grant for revocation.
        return runInTransaction(this.pool, async (client) => {
            const result = await client.query(`
          update oauth_tokens
          set refresh_consumed_at = $1
          where refresh_token_hash = $2
            and revoked_at is null
            and refresh_consumed_at is null
            and refresh_expires_at is not null
            and refresh_expires_at > $3
          returning *
        `, [Date.now(), oldRefreshTokenHash, Date.now()]);
            const row = result.rows[0];
            if (!row) {
                return undefined;
            }
            await client.query(`
          insert into oauth_tokens (
            token_hash, refresh_token_hash, client_id, runtime_token_id, scope, resource,
            issued_at, expires_at, refresh_expires_at, revoked_at
          )
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        `, [
                successor.tokenHash,
                successor.refreshTokenHash ?? null,
                successor.clientId,
                successor.runtimeTokenId,
                successor.scope,
                successor.resource ?? null,
                successor.issuedAt,
                successor.expiresAt,
                successor.refreshExpiresAt ?? null,
                successor.revokedAt ?? null,
            ]);
            return readOAuthTokenRow(row);
        });
    }
    async listByClient(clientId) {
        const result = await this.pool.query("select * from oauth_tokens where client_id = $1 order by issued_at, token_hash", [clientId]);
        return result.rows.map(readOAuthTokenRow);
    }
    async revokeByGrant(clientId, runtimeTokenId) {
        const result = await this.pool.query(`
        update oauth_tokens
        set revoked_at = $1
        where client_id = $2 and runtime_token_id = $3 and revoked_at is null
      `, [Date.now(), clientId, runtimeTokenId]);
        return result.rowCount ?? 0;
    }
    async deleteExpired(nowMs) {
        await this.pool.query(`
        delete from oauth_tokens
        where expires_at <= $1
          and (refresh_expires_at is null or refresh_expires_at <= $1)
      `, [nowMs]);
    }
}
class PostgresOAuthSigningKeyStore {
    pool;
    constructor(pool) {
        this.pool = pool;
    }
    async add(record) {
        await this.pool.query(`
        insert into oauth_signing_keys (kid, private_key, public_key, created_at, retired_at)
        values ($1, $2, $3, $4, $5)
      `, [
            record.kid,
            JSON.stringify(record.privateKeyJwk),
            JSON.stringify(record.publicKeyJwk),
            record.createdAt,
            record.retiredAt ?? null,
        ]);
    }
    async active() {
        const existing = await this.readActive();
        if (existing) {
            return existing;
        }
        const record = await generateSigningKeyRecord();
        try {
            await this.add(record);
        }
        catch {
            // A concurrent process inserted a key with the same primary key first; use theirs.
            const raced = await this.readActive();
            if (raced) {
                return raced;
            }
            throw new Error("Failed to persist a new OAuth signing key.");
        }
        return record;
    }
    async all() {
        const result = await this.pool.query("select * from oauth_signing_keys where retired_at is null order by created_at desc, kid desc");
        return result.rows.map(readOAuthSigningKeyRow);
    }
    async retire(kid) {
        await this.pool.query("update oauth_signing_keys set retired_at = $1 where kid = $2 and retired_at is null", [
            new Date().toISOString(),
            kid,
        ]);
    }
    async readActive() {
        const result = await this.pool.query("select * from oauth_signing_keys where retired_at is null order by created_at desc, kid desc limit 1");
        const row = result.rows[0];
        return row ? readOAuthSigningKeyRow(row) : undefined;
    }
}
async function generateSigningKeyRecord() {
    // `jose` is a lazy-only package (see eager-imports.test.ts): dynamic import only.
    const { exportJWK, generateKeyPair } = await import("jose");
    const { publicKey, privateKey } = await generateKeyPair("ES256", { extractable: true });
    return {
        kid: crypto.randomUUID(),
        privateKeyJwk: await exportJWK(privateKey),
        publicKeyJwk: await exportJWK(publicKey),
        createdAt: new Date().toISOString(),
    };
}
function readOAuthClientRow(row) {
    return {
        clientId: readString(row, "client_id"),
        clientName: readString(row, "client_name"),
        registrationType: readString(row, "registration_type"),
        redirectUris: parseJson(readString(row, "redirect_uris")),
        scopes: parseJson(readString(row, "scopes")),
        tokenEndpointAuthMethod: readString(row, "token_endpoint_auth_method"),
        clientSecretHash: readOptionalString(row, "client_secret_hash"),
        metadataDocumentUrl: readOptionalString(row, "metadata_document_url"),
        createdAt: readString(row, "created_at"),
        rotatedAt: readOptionalString(row, "rotated_at"),
    };
}
function readOAuthCodeRow(row) {
    return {
        codeHash: readString(row, "code_hash"),
        clientId: readString(row, "client_id"),
        redirectUri: readString(row, "redirect_uri"),
        scope: readString(row, "scope"),
        codeChallenge: readOptionalString(row, "code_challenge"),
        resource: readOptionalString(row, "resource"),
        runtimeTokenId: readString(row, "runtime_token_id"),
        issuedAt: readString(row, "issued_at"),
        expiresAt: readOptionalNumber(row, "expires_at"),
        consumedAt: readOptionalNumber(row, "consumed_at"),
    };
}
function readOAuthTokenRow(row) {
    return {
        tokenHash: readString(row, "token_hash"),
        refreshTokenHash: readOptionalString(row, "refresh_token_hash"),
        clientId: readString(row, "client_id"),
        runtimeTokenId: readString(row, "runtime_token_id"),
        scope: readString(row, "scope"),
        resource: readOptionalString(row, "resource"),
        issuedAt: readString(row, "issued_at"),
        expiresAt: readOptionalNumber(row, "expires_at"),
        refreshExpiresAt: readOptionalNumber(row, "refresh_expires_at"),
        revokedAt: readOptionalNumber(row, "revoked_at"),
        refreshConsumedAt: readOptionalNumber(row, "refresh_consumed_at"),
    };
}
function readOAuthSigningKeyRow(row) {
    return {
        kid: readString(row, "kid"),
        privateKeyJwk: parseJson(readString(row, "private_key")),
        publicKeyJwk: parseJson(readString(row, "public_key")),
        createdAt: readString(row, "created_at"),
        retiredAt: readOptionalString(row, "retired_at"),
    };
}
function readOptionalString(row, key) {
    const value = row[key];
    return value === null || value === undefined ? undefined : String(value);
}
// node-pg returns bigint (int8) columns as strings; epoch-ms values are numbers in TS.
function readOptionalNumber(row, key) {
    const value = row[key];
    if (value === null || value === undefined) {
        return undefined;
    }
    return typeof value === "number" ? value : Number(value);
}
class PostgresRuntimePolicyStore {
    pool;
    constructor(pool) {
        this.pool = pool;
    }
    async get() {
        const result = await this.pool.query("select value, updated_at from runtime_policy where id = 1");
        const row = result.rows[0];
        return row ? readRuntimePolicyRow(row) : undefined;
    }
    async set(record) {
        await this.pool.query(`
        insert into runtime_policy (id, value, updated_at)
        values (1, $1, $2)
        on conflict(id) do update set value = excluded.value, updated_at = excluded.updated_at
      `, [JSON.stringify(record.rules), record.updatedAt]);
    }
}
class PostgresIdempotencyStore {
    pool;
    secretCodec;
    constructor(pool, secretCodec) {
        this.pool = pool;
        this.secretCodec = secretCodec;
    }
    async claim(input) {
        const claim = await runInTransaction(this.pool, async (client) => {
            await client.query("delete from idempotency_records where expires_at <= $1", [input.now]);
            const inserted = await client.query(`
          insert into idempotency_records (
            key_hash, claim_id, request_hash, state, response_value, created_at, expires_at
          )
          values ($1, $2, $3, 'in_progress', null, $4, $5)
          on conflict(key_hash) do nothing
          returning key_hash
        `, [input.keyHash, input.claimId, input.requestHash, input.now, input.expiresAt]);
            if ((inserted.rowCount ?? 0) > 0) {
                return { kind: "acquired" };
            }
            const existing = await client.query("select request_hash, state, response_value from idempotency_records where key_hash = $1", [input.keyHash]);
            return { kind: "existing", row: existing.rows[0] };
        });
        if (claim.kind === "acquired") {
            return claim;
        }
        if (readString(claim.row, "request_hash") !== input.requestHash) {
            return { kind: "conflict" };
        }
        if (readString(claim.row, "state") === "in_progress") {
            return { kind: "in_progress" };
        }
        return {
            kind: "completed",
            response: parseRuntimeActionHttpResult(parseJson(await this.secretCodec.decode(readString(claim.row, "response_value")))),
        };
    }
    async complete(input) {
        const result = await this.pool.query(`
        update idempotency_records
        set state = 'completed', response_value = $1, expires_at = $2
        where key_hash = $3
          and claim_id = $4
          and request_hash = $5
          and state = 'in_progress'
      `, [
            await this.secretCodec.encode(JSON.stringify(input.response)),
            input.expiresAt,
            input.keyHash,
            input.claimId,
            input.requestHash,
        ]);
        return (result.rowCount ?? 0) > 0;
    }
}
class PostgresRunLogStore {
    pool;
    limit;
    constructor(pool, limit) {
        this.pool = pool;
        this.limit = limit;
    }
    async add(run) {
        await this.pool.query(`
        insert into runs (id, service, action_id, caller, started_at, completed_at, ok, value, scope)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        on conflict(id) do update set
          scope = excluded.scope,
          service = excluded.service,
          action_id = excluded.action_id,
          caller = excluded.caller,
          started_at = excluded.started_at,
          completed_at = excluded.completed_at,
          ok = excluded.ok,
          value = excluded.value
      `, [
            run.id,
            run.service,
            run.actionId,
            run.caller,
            run.startedAt,
            run.completedAt,
            run.ok ? 1 : 0,
            JSON.stringify(run),
            run.scope ?? null,
        ]);
        try {
            await this.pool.query(`
          delete from runs
          where id in (
            select id from runs
            order by started_at desc, id desc
            offset $1
          )
        `, [this.limit]);
            return { retentionApplied: true };
        }
        catch {
            return { retentionApplied: false };
        }
    }
    async get(id) {
        const result = await this.pool.query("select service, value from runs where id = $1", [id]);
        const row = result.rows[0];
        return row ? readRunLogRow(row) : undefined;
    }
    async list(input = {}) {
        return listRunLogs(input, this.limit, (position) => `$${position}`, async (sql, values) => (await this.pool.query(sql, values)).rows);
    }
    async deleteByScope(scope) {
        return (await this.pool.query("delete from runs where scope = $1", [scope])).rowCount ?? 0;
    }
}
async function runInTransaction(pool, work) {
    const client = await pool.connect();
    try {
        await client.query("begin");
        const result = await work(client);
        await client.query("commit");
        return result;
    }
    catch (error) {
        await client.query("rollback");
        throw error;
    }
    finally {
        client.release();
    }
}

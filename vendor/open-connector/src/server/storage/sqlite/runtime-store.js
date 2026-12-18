import { DatabaseSync } from "node:sqlite";
import { parseRuntimeActionHttpResult } from "../../api/runtime-api.js";
import { PlainTextSecretCodec } from "../../secrets/secret-codec-core.js";
import { ConnectionRequestStore } from "../connection-request-store.js";
import { SqlConnectionStore } from "../connection-store.js";
import { CustomMcpStore } from "../custom-mcp-store.js";
import { defaultMigrationSource } from "../migration-source.js";
import { SqlOAuthStateStore } from "../oauth-state-store.js";
import { listRunLogs, parseJson, readRunLogRow, readRuntimePolicyRow, readRuntimeTokenRow, decodeOAuthClientConfigs, readString, runtimeTokenColumns, } from "../runtime-sql.js";
import { DEFAULT_RUN_LIMIT } from "../runtime-store.js";
import { SaasProjectStore } from "../saas-project-store.js";
import { SqlTriggerStore } from "../trigger-store.js";
/**
 * Shared SQLite connection for local runtime state.
 */
export class SqliteRuntimeDatabase {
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
    database;
    secretCodec;
    constructor(filename, options = {}) {
        this.database = new DatabaseSync(filename);
        this.secretCodec = options.secretCodec ?? new PlainTextSecretCodec();
        this.initialize(options.migrations ?? defaultMigrationSource, options.logger);
        const transaction = async (statements) => runInTransaction(this.database, () => statements.map(({ sql, values }) => this.database.prepare(sql).all(...values)));
        this.customMcpStore = new CustomMcpStore({
            secretCodec: this.secretCodec,
            transaction,
            read: async (sql) => this.database.prepare(sql).all(),
        });
        this.connectionRequestStore = new ConnectionRequestStore(transaction, this.secretCodec);
        this.connectionStore = new SqlConnectionStore(transaction, this.secretCodec);
        this.triggerStore = new SqlTriggerStore(transaction, this.secretCodec);
        this.saasProjectStore = new SaasProjectStore(transaction, this.secretCodec);
        this.oauthClientConfigStore = new SqliteOAuthClientConfigStore(this.database, this.secretCodec);
        this.oauthStateStore = new SqlOAuthStateStore(transaction, this.secretCodec);
        this.runtimeTokenStore = new SqliteRuntimeTokenStore(this.database);
        this.runtimePolicyStore = new SqliteRuntimePolicyStore(this.database);
        this.runLogStore = new SqliteRunLogStore(this.database, options.runLimit ?? DEFAULT_RUN_LIMIT);
        this.idempotencyStore = new SqliteIdempotencyStore(this.database, this.secretCodec);
        this.marketplaceStore = new SqliteMarketplaceStore(this.database);
        this.oauthClientStore = new SqliteOAuthClientStore(this.database);
        this.oauthCodeStore = new SqliteOAuthCodeStore(this.database);
        this.oauthTokenStore = new SqliteOAuthTokenStore(this.database);
        this.oauthSigningKeyStore = new SqliteOAuthSigningKeyStore(this.database);
    }
    close() {
        this.database.close();
    }
    async rotateSecretCodec(nextSecretCodec) {
        this.database.exec("begin immediate");
        try {
            const project = this.database.prepare("select value from managed_project where id = 1").get();
            if (project && !nextSecretCodec.encrypted)
                throw new Error("SaaS project configuration requires encrypted storage.");
            const projectValue = project
                ? await nextSecretCodec.encode(await this.secretCodec.decode(readString(project, "value")))
                : undefined;
            const candidates = await Promise.all(this.database
                .prepare("select id, candidate_value from connection_requests where candidate_value is not null")
                .all()
                .map(async (row) => ({
                id: readString(row, "id"),
                value: await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "candidate_value"))),
            })));
            const returnUris = await Promise.all(this.database
                .prepare("select id, return_uri from connection_requests where return_uri is not null")
                .all()
                .map(async (row) => ({
                id: readString(row, "id"),
                value: await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "return_uri"))),
            })));
            const triggerSecrets = await Promise.all(this.database
                .prepare("select id, value from trigger_subscriptions")
                .all()
                .map(async (row) => ({
                id: readString(row, "id"),
                value: await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "value"))),
            })));
            const sourceSecrets = await Promise.all(this.database
                .prepare("select id, value from trigger_source_applications")
                .all()
                .map(async (row) => ({
                id: readString(row, "id"),
                value: await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "value"))),
            })));
            const connections = await readRotatedConnectionSecrets(this.database, this.secretCodec, nextSecretCodec);
            const oauthConfigs = await readRotatedServiceSecrets(this.database, this.secretCodec, nextSecretCodec, "oauth_client_configs");
            const requestSecrets = await Promise.all(this.database
                .prepare("select id, value from connection_requests where value is not null")
                .all()
                .map(async (row) => ({
                id: readString(row, "id"),
                value: await nextSecretCodec.encode(await this.secretCodec.decode(readString(row, "value"))),
            })));
            const oauthStates = await readRotatedStateSecrets(this.database, this.secretCodec, nextSecretCodec);
            const idempotencyResponses = await readRotatedIdempotencySecrets(this.database, this.secretCodec, nextSecretCodec);
            const marketplaceConfig = await this.marketplaceStore.getConfig();
            const rotatedMarketplaceConfig = marketplaceConfig
                ? {
                    ...marketplaceConfig,
                    apiKeyEncrypted: await nextSecretCodec.encode(await this.secretCodec.decode(marketplaceConfig.apiKeyEncrypted)),
                }
                : undefined;
            if (projectValue)
                this.database.prepare("update managed_project set value = ? where id = 1").run(projectValue);
            for (const candidate of candidates)
                this.database
                    .prepare("update connection_requests set candidate_value = ? where id = ?")
                    .run(candidate.value, candidate.id);
            for (const uri of returnUris)
                this.database.prepare("update connection_requests set return_uri = ? where id = ?").run(uri.value, uri.id);
            for (const record of triggerSecrets)
                this.database.prepare("update trigger_subscriptions set value = ? where id = ?").run(record.value, record.id);
            for (const record of sourceSecrets)
                this.database
                    .prepare("update trigger_source_applications set value = ? where id = ?")
                    .run(record.value, record.id);
            writeRotatedConnectionSecrets(this.database, connections);
            writeRotatedServiceSecrets(this.database, "oauth_client_configs", oauthConfigs);
            writeRotatedStateSecrets(this.database, oauthStates);
            for (const request of requestSecrets)
                this.database
                    .prepare("update connection_requests set value = ? where id = ? and value is not null")
                    .run(request.value, request.id);
            writeRotatedIdempotencySecrets(this.database, idempotencyResponses);
            if (rotatedMarketplaceConfig) {
                this.database
                    .prepare("update marketplace_config set value = ? where id = 1")
                    .run(JSON.stringify(rotatedMarketplaceConfig));
            }
            this.database.exec("commit");
        }
        catch (error) {
            this.database.exec("rollback");
            throw error;
        }
    }
    resetRuntimeData() {
        runInTransaction(this.database, () => {
            this.database.prepare("update connection_retirements set generation = ?").run(crypto.randomUUID());
            this.database.exec(`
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
    initialize(migrations, logger) {
        this.database.exec("pragma journal_mode = wal;");
        runSqliteMigrations(this.database, migrations, logger);
    }
}
export class SqliteMarketplaceStore {
    database;
    constructor(database) {
        this.database = database;
    }
    async getConfig() {
        const row = this.database.prepare("select value from marketplace_config where id = 1").get();
        return row ? parseJson(readString(row, "value")) : undefined;
    }
    async setConfig(config) {
        this.database
            .prepare("insert into marketplace_config (id, value) values (1, ?) on conflict(id) do update set value = excluded.value")
            .run(JSON.stringify(config));
    }
    async deleteConfig() {
        this.database.prepare("delete from marketplace_config where id = 1").run();
    }
    async listProviderPreferences() {
        return this.database
            .prepare("select service, enabled, created_at, updated_at from provider_preferences order by service")
            .all()
            .map((row) => ({
            service: readString(row, "service"),
            enabled: row.enabled === 1,
            createdAt: readString(row, "created_at"),
            updatedAt: readString(row, "updated_at"),
        }));
    }
    async setProviderPreference(preference) {
        this.database
            .prepare("insert into provider_preferences (service, enabled, created_at, updated_at) values (?, ?, ?, ?) on conflict(service) do update set enabled = excluded.enabled, updated_at = excluded.updated_at")
            .run(preference.service, preference.enabled ? 1 : 0, preference.createdAt, preference.updatedAt);
    }
}
export class SqliteOAuthClientConfigStore {
    database;
    secretCodec;
    constructor(database, secretCodec) {
        this.database = database;
        this.secretCodec = secretCodec;
    }
    async get(service) {
        return await getSecretJson({
            database: this.database,
            secretCodec: this.secretCodec,
            table: "oauth_client_configs",
            service,
        });
    }
    async set(config) {
        await setServiceJson({
            database: this.database,
            secretCodec: this.secretCodec,
            table: "oauth_client_configs",
            service: config.service,
            value: config,
        });
    }
    async delete(service) {
        this.database.prepare("delete from oauth_client_configs where service = ?").run(service);
    }
    async list(excludedServices) {
        const rows = this.database.prepare("select service, value from oauth_client_configs order by service").all();
        return decodeOAuthClientConfigs(rows, this.secretCodec, excludedServices);
    }
}
export class SqliteRuntimeTokenStore {
    database;
    hasAnyStatement;
    findByHashStatement;
    markUsedStatement;
    constructor(database) {
        this.database = database;
    }
    async add(record) {
        this.database
            .prepare(`
        insert into runtime_tokens (
          ${runtimeTokenColumns}
        )
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
            .run(record.id, record.name, record.tokenHash, JSON.stringify(record.allowedActions), JSON.stringify(record.blockedActions), JSON.stringify(record.allowedProxies), JSON.stringify(record.allowedConnections ?? []), JSON.stringify(record.allowedTriggers ?? []), record.createdAt, record.lastUsedAt ?? null, record.scope ?? null, record.allowConnect ? 1 : 0);
    }
    async list() {
        return this.database
            .prepare(`
        select ${runtimeTokenColumns}
        from runtime_tokens
        order by created_at desc, id desc
      `)
            .all()
            .map(readRuntimeTokenRow);
    }
    async hasAny() {
        this.hasAnyStatement ??= this.database.prepare("select 1 from runtime_tokens limit 1");
        return this.hasAnyStatement.get() !== undefined;
    }
    async findByHash(tokenHash) {
        // Custom migration sources may omit this table until the store is actually used.
        this.findByHashStatement ??= this.database.prepare(`
      select ${runtimeTokenColumns}
      from runtime_tokens
      where token_hash = ?
    `);
        const row = this.findByHashStatement.get(tokenHash);
        return row ? readRuntimeTokenRow(row) : undefined;
    }
    async findById(id) {
        const row = this.database
            .prepare(`
        select ${runtimeTokenColumns}
        from runtime_tokens
        where id = ?
      `)
            .get(id);
        return row ? readRuntimeTokenRow(row) : undefined;
    }
    async updatePolicy(id, policy) {
        const row = this.database
            .prepare(`
        update runtime_tokens
        set allowed_actions = ?, blocked_actions = ?, allowed_proxies = ?, allowed_connections = ?, allowed_triggers = ?
        where id = ?
        returning ${runtimeTokenColumns}
      `)
            .get(JSON.stringify(policy.allowedActions), JSON.stringify(policy.blockedActions), JSON.stringify(policy.allowedProxies), JSON.stringify(policy.allowedConnections ?? []), JSON.stringify(policy.allowedTriggers ?? []), id);
        return row ? readRuntimeTokenRow(row) : undefined;
    }
    async revoke(id) {
        const result = this.database.prepare("delete from runtime_tokens where id = ?").run(id);
        return result.changes > 0;
    }
    async markUsed(id, usedAt) {
        this.markUsedStatement ??= this.database.prepare("update runtime_tokens set last_used_at = ? where id = ?");
        this.markUsedStatement.run(usedAt, id);
    }
}
export class SqliteOAuthClientStore {
    database;
    constructor(database) {
        this.database = database;
    }
    async add(record) {
        this.database
            .prepare(`
        insert into oauth_clients (
          client_id, client_name, registration_type, redirect_uris, scopes,
          token_endpoint_auth_method, client_secret_hash, metadata_document_url, created_at, rotated_at
        )
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
            .run(record.clientId, record.clientName, record.registrationType, JSON.stringify(record.redirectUris), JSON.stringify(record.scopes), record.tokenEndpointAuthMethod, record.clientSecretHash ?? null, record.metadataDocumentUrl ?? null, record.createdAt, record.rotatedAt ?? null);
    }
    async get(clientId) {
        const row = this.database.prepare("select * from oauth_clients where client_id = ?").get(clientId);
        return row ? readOAuthClientRow(row) : undefined;
    }
    async list() {
        return this.database
            .prepare("select * from oauth_clients order by created_at desc, client_id desc")
            .all()
            .map(readOAuthClientRow);
    }
    async update(record) {
        this.database
            .prepare(`
        update oauth_clients
        set client_name = ?, registration_type = ?, redirect_uris = ?, scopes = ?,
          token_endpoint_auth_method = ?, client_secret_hash = ?, metadata_document_url = ?, rotated_at = ?
        where client_id = ?
      `)
            .run(record.clientName, record.registrationType, JSON.stringify(record.redirectUris), JSON.stringify(record.scopes), record.tokenEndpointAuthMethod, record.clientSecretHash ?? null, record.metadataDocumentUrl ?? null, record.rotatedAt ?? null, record.clientId);
    }
    async delete(clientId) {
        const result = this.database.prepare("delete from oauth_clients where client_id = ?").run(clientId);
        return result.changes > 0;
    }
}
export class SqliteOAuthCodeStore {
    database;
    constructor(database) {
        this.database = database;
    }
    async add(record) {
        this.database
            .prepare(`
        insert into oauth_authorization_codes (
          code_hash, client_id, redirect_uri, scope, code_challenge, resource,
          runtime_token_id, issued_at, expires_at, consumed_at
        )
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
            .run(record.codeHash, record.clientId, record.redirectUri, record.scope, record.codeChallenge ?? null, record.resource ?? null, record.runtimeTokenId, record.issuedAt, record.expiresAt, record.consumedAt ?? null);
    }
    async consume(codeHash) {
        return runInTransaction(this.database, () => {
            const now = Date.now();
            const row = this.database.prepare("select * from oauth_authorization_codes where code_hash = ?").get(codeHash);
            if (!row) {
                return undefined;
            }
            const record = readOAuthCodeRow(row);
            if (record.consumedAt !== undefined || record.expiresAt <= now) {
                return undefined;
            }
            const consumedAt = Date.now();
            this.database
                .prepare("update oauth_authorization_codes set consumed_at = ? where code_hash = ?")
                .run(consumedAt, codeHash);
            return { ...record, consumedAt };
        });
    }
    async listByClient(clientId) {
        const rows = this.database.prepare("select * from oauth_authorization_codes where client_id = ?").all(clientId);
        return rows.map((row) => readOAuthCodeRow(row));
    }
    async deleteByClient(clientId) {
        this.database.prepare("delete from oauth_authorization_codes where client_id = ?").run(clientId);
    }
    async deleteExpired(nowMs) {
        this.database.prepare("delete from oauth_authorization_codes where expires_at <= ?").run(nowMs);
    }
}
export class SqliteOAuthTokenStore {
    database;
    constructor(database) {
        this.database = database;
    }
    async add(record) {
        this.insert(record);
    }
    insert(record) {
        this.database
            .prepare(`
        insert into oauth_tokens (
          token_hash, refresh_token_hash, client_id, runtime_token_id, scope, resource,
          issued_at, expires_at, refresh_expires_at, revoked_at, refresh_consumed_at
        )
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
            .run(record.tokenHash, record.refreshTokenHash ?? null, record.clientId, record.runtimeTokenId, record.scope, record.resource ?? null, record.issuedAt, record.expiresAt, record.refreshExpiresAt ?? null, record.revokedAt ?? null, record.refreshConsumedAt ?? null);
    }
    async findByAccessTokenHash(tokenHash) {
        const row = this.database.prepare("select * from oauth_tokens where token_hash = ?").get(tokenHash);
        return row ? readOAuthTokenRow(row) : undefined;
    }
    async findByRefreshTokenHash(tokenHash) {
        const row = this.database.prepare("select * from oauth_tokens where refresh_token_hash = ?").get(tokenHash);
        return row ? readOAuthTokenRow(row) : undefined;
    }
    async rotateRefreshToken(oldRefreshTokenHash, successor) {
        // One transaction: the successor is inserted only when the old refresh
        // token is still redeemable, and a failed insert rolls the consumption
        // back so the old token stays redeemable. The hash is retained (only
        // refresh_consumed_at is stamped) so a replayed token stays mapped to
        // its grant for revocation.
        return runInTransaction(this.database, () => {
            const rows = this.database
                .prepare(`
          update oauth_tokens
          set refresh_consumed_at = ?
          where refresh_token_hash = ?
            and revoked_at is null
            and refresh_consumed_at is null
            and refresh_expires_at is not null
            and refresh_expires_at > ?
          returning *
        `)
                .all(Date.now(), oldRefreshTokenHash, Date.now());
            const row = rows[0];
            if (!row) {
                return undefined;
            }
            this.insert(successor);
            return readOAuthTokenRow(row);
        });
    }
    async listByClient(clientId) {
        return this.database
            .prepare("select * from oauth_tokens where client_id = ? order by issued_at, token_hash")
            .all(clientId)
            .map(readOAuthTokenRow);
    }
    async revokeByGrant(clientId, runtimeTokenId) {
        const result = this.database
            .prepare(`
        update oauth_tokens
        set revoked_at = ?
        where client_id = ? and runtime_token_id = ? and revoked_at is null
      `)
            .run(Date.now(), clientId, runtimeTokenId);
        return Number(result.changes);
    }
    async deleteExpired(nowMs) {
        this.database
            .prepare(`
        delete from oauth_tokens
        where expires_at <= ?
          and (refresh_expires_at is null or refresh_expires_at <= ?)
      `)
            .run(nowMs, nowMs);
    }
}
export class SqliteOAuthSigningKeyStore {
    database;
    constructor(database) {
        this.database = database;
    }
    async add(record) {
        this.database
            .prepare(`
        insert into oauth_signing_keys (kid, private_key, public_key, created_at, retired_at)
        values (?, ?, ?, ?, ?)
      `)
            .run(record.kid, JSON.stringify(record.privateKeyJwk), JSON.stringify(record.publicKeyJwk), record.createdAt, record.retiredAt ?? null);
    }
    async active() {
        const existing = this.readActive();
        if (existing) {
            return existing;
        }
        const record = await generateSigningKeyRecord();
        try {
            await this.add(record);
        }
        catch {
            // A concurrent process inserted a key with the same primary key first; use theirs.
            const raced = this.readActive();
            if (raced) {
                return raced;
            }
            throw new Error("Failed to persist a new OAuth signing key.");
        }
        return record;
    }
    async all() {
        return this.database
            .prepare("select * from oauth_signing_keys where retired_at is null order by created_at desc, kid desc")
            .all()
            .map(readOAuthSigningKeyRow);
    }
    async retire(kid) {
        this.database
            .prepare("update oauth_signing_keys set retired_at = ? where kid = ? and retired_at is null")
            .run(new Date().toISOString(), kid);
    }
    readActive() {
        const row = this.database
            .prepare("select * from oauth_signing_keys where retired_at is null order by created_at desc, kid desc")
            .get();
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
        expiresAt: Number(row.expires_at),
        consumedAt: row.consumed_at === null || row.consumed_at === undefined ? undefined : Number(row.consumed_at),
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
        expiresAt: Number(row.expires_at),
        refreshExpiresAt: row.refresh_expires_at === null || row.refresh_expires_at === undefined
            ? undefined
            : Number(row.refresh_expires_at),
        revokedAt: row.revoked_at === null || row.revoked_at === undefined ? undefined : Number(row.revoked_at),
        refreshConsumedAt: row.refresh_consumed_at === null || row.refresh_consumed_at === undefined
            ? undefined
            : Number(row.refresh_consumed_at),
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
export class SqliteRuntimePolicyStore {
    database;
    constructor(database) {
        this.database = database;
    }
    async get() {
        const row = this.database.prepare("select value, updated_at from runtime_policy where id = 1").get();
        return row ? readRuntimePolicyRow(row) : undefined;
    }
    async set(record) {
        this.database
            .prepare(`
        insert into runtime_policy (id, value, updated_at)
        values (1, ?, ?)
        on conflict(id) do update set value = excluded.value, updated_at = excluded.updated_at
      `)
            .run(JSON.stringify(record.rules), record.updatedAt);
    }
}
export class SqliteIdempotencyStore {
    database;
    secretCodec;
    constructor(database, secretCodec) {
        this.database = database;
        this.secretCodec = secretCodec;
    }
    async claim(input) {
        const claim = runInTransaction(this.database, () => {
            this.database.prepare("delete from idempotency_records where expires_at <= ?").run(input.now);
            const inserted = this.database
                .prepare(`
          insert into idempotency_records (
            key_hash, claim_id, request_hash, state, response_value, created_at, expires_at
          )
          values (?, ?, ?, 'in_progress', null, ?, ?)
          on conflict(key_hash) do nothing
        `)
                .run(input.keyHash, input.claimId, input.requestHash, input.now, input.expiresAt);
            if (inserted.changes > 0) {
                return { kind: "acquired" };
            }
            const row = this.database
                .prepare(`
          select request_hash, state, response_value
          from idempotency_records
          where key_hash = ?
        `)
                .get(input.keyHash);
            if (!row) {
                throw new Error("Idempotency record disappeared while claiming it.");
            }
            return { kind: "existing", row };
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
        const responseValue = await this.secretCodec.encode(JSON.stringify(input.response));
        const result = this.database
            .prepare(`
        update idempotency_records
        set state = 'completed', response_value = ?, expires_at = ?
        where key_hash = ?
          and claim_id = ?
          and request_hash = ?
          and state = 'in_progress'
      `)
            .run(responseValue, input.expiresAt, input.keyHash, input.claimId, input.requestHash);
        return result.changes > 0;
    }
}
export class SqliteRunLogStore {
    database;
    limit;
    constructor(database, limit) {
        this.database = database;
        this.limit = limit;
    }
    async add(run) {
        insertRun(this.database, run);
        try {
            this.database
                .prepare(`
          delete from runs
          where id in (
            select id from runs
            order by started_at desc, id desc
            limit -1 offset ?
          )
        `)
                .run(this.limit);
            return { retentionApplied: true };
        }
        catch {
            return { retentionApplied: false };
        }
    }
    async get(id) {
        const row = this.database.prepare("select service, value from runs where id = ?").get(id);
        return row ? readRunLogRow(row) : undefined;
    }
    async list(input = {}) {
        return listRunLogs(input, this.limit, () => "?", (sql, values) => this.database.prepare(sql).all(...values));
    }
    async deleteByScope(scope) {
        return Number(this.database.prepare("delete from runs where scope = ?").run(scope).changes);
    }
}
function insertRun(database, run) {
    database
        .prepare(`
      insert into runs (id, service, action_id, caller, started_at, completed_at, ok, value, scope)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?)
      on conflict(id) do update set
        scope = excluded.scope,
        service = excluded.service,
        action_id = excluded.action_id,
        caller = excluded.caller,
        started_at = excluded.started_at,
        completed_at = excluded.completed_at,
        ok = excluded.ok,
        value = excluded.value
    `)
        .run(run.id, run.service, run.actionId, run.caller, run.startedAt, run.completedAt, run.ok ? 1 : 0, JSON.stringify(run), run.scope ?? null);
}
function runSqliteMigrations(database, migrations, logger) {
    const startedAt = Date.now();
    database.exec(`
    create table if not exists runtime_migrations (
      name text primary key,
      applied_at text not null
    );
  `);
    const applied = new Set(database
        .prepare("select name from runtime_migrations")
        .all()
        .map((row) => readString(row, "name")));
    const migrationFiles = migrations.readMigrations("sqlite");
    let newlyAppliedCount = 0;
    for (const migration of migrationFiles) {
        if (applied.has(migration.name)) {
            continue;
        }
        const migrationStartedAt = Date.now();
        logger?.info({ migration: migration.name }, "sqlite migration started");
        try {
            runInTransaction(database, () => {
                database.exec(migration.sql);
                database
                    .prepare("insert into runtime_migrations (name, applied_at) values (?, ?)")
                    .run(migration.name, new Date().toISOString());
            });
        }
        catch (error) {
            logger?.error({ migration: migration.name, durationMs: Date.now() - migrationStartedAt, err: error }, "sqlite migration failed");
            throw error;
        }
        applied.add(migration.name);
        newlyAppliedCount += 1;
        logger?.info({ migration: migration.name, durationMs: Date.now() - migrationStartedAt }, "sqlite migration completed");
    }
    logger?.info({
        migrationCount: migrationFiles.length,
        appliedCount: migrationFiles.filter((migration) => applied.has(migration.name)).length,
        newlyAppliedCount,
        durationMs: Date.now() - startedAt,
    }, "sqlite migrations ready");
}
async function readRotatedConnectionSecrets(database, currentCodec, nextCodec) {
    const rows = database.prepare("select service, connection_name, value from connections").all();
    return await Promise.all(rows.map(async (row) => ({
        service: readString(row, "service"),
        connectionName: readString(row, "connection_name"),
        value: await nextCodec.encode(await currentCodec.decode(readString(row, "value"))),
    })));
}
function writeRotatedConnectionSecrets(database, connections) {
    const statement = database.prepare("update connections set value = ? where service = ? and connection_name = ?");
    for (const connection of connections) {
        statement.run(connection.value, connection.service, connection.connectionName);
    }
}
async function readRotatedServiceSecrets(database, currentCodec, nextCodec, table) {
    const rows = database.prepare(`select service, value from ${table}`).all();
    return await Promise.all(rows.map(async (row) => ({
        service: readString(row, "service"),
        value: await nextCodec.encode(await currentCodec.decode(readString(row, "value"))),
    })));
}
function writeRotatedServiceSecrets(database, table, services) {
    const statement = database.prepare(`update ${table} set value = ? where service = ?`);
    for (const service of services) {
        statement.run(service.value, service.service);
    }
}
async function readRotatedStateSecrets(database, currentCodec, nextCodec) {
    const rows = database.prepare("select state, value from oauth_states").all();
    return await Promise.all(rows.map(async (row) => ({
        state: readString(row, "state"),
        value: await nextCodec.encode(await currentCodec.decode(readString(row, "value"))),
    })));
}
function writeRotatedStateSecrets(database, states) {
    const statement = database.prepare("update oauth_states set value = ? where state = ?");
    for (const state of states) {
        statement.run(state.value, state.state);
    }
}
async function readRotatedIdempotencySecrets(database, currentCodec, nextCodec) {
    const rows = database
        .prepare("select key_hash, response_value from idempotency_records where response_value is not null")
        .all();
    return await Promise.all(rows.map(async (row) => ({
        keyHash: readString(row, "key_hash"),
        value: await nextCodec.encode(await currentCodec.decode(readString(row, "response_value"))),
    })));
}
function writeRotatedIdempotencySecrets(database, responses) {
    const statement = database.prepare("update idempotency_records set response_value = ? where key_hash = ?");
    for (const response of responses) {
        statement.run(response.value, response.keyHash);
    }
}
function runInTransaction(database, work) {
    database.exec("begin immediate");
    try {
        const result = work();
        database.exec("commit");
        return result;
    }
    catch (error) {
        database.exec("rollback");
        throw error;
    }
}
async function getSecretJson(input) {
    const stored = getStoredValue(input.database, input.table, "service", input.service);
    return stored ? parseJson(await input.secretCodec.decode(stored)) : undefined;
}
function getStoredValue(database, table, keyColumn, key) {
    const row = database.prepare(`select value from ${table} where ${keyColumn} = ?`).get(key);
    return row ? readString(row, "value") : undefined;
}
async function setServiceJson(input) {
    input.database
        .prepare(`
      insert into ${input.table} (service, value, updated_at)
      values (?, ?, ?)
      on conflict(service) do update set value = excluded.value, updated_at = excluded.updated_at
    `)
        .run(input.service, await input.secretCodec.encode(JSON.stringify(input.value)), new Date().toISOString());
}

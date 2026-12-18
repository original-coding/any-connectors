import { DatabaseSync } from "node:sqlite";
import { PlainTextSecretCodec } from "../../secrets/secret-codec-core.js";
import { ConnectionRequestStore } from "../connection-request-store.js";
import { SqlConnectionStore } from "../connection-store.js";
import { CustomMcpStore } from "../custom-mcp-store.js";
import { defaultMigrationSource } from "../migration-source.js";
import { SqlOAuthStateStore } from "../oauth-state-store.js";
import { decodeOAuthClientConfigs, parseJson, readString } from "../runtime-sql.js";
/**
 * Shared SQLite connection for local runtime state.
 *
 * The minimal runtime only instantiates the stores its composition uses
 * (connections, OAuth client configs and state, connection requests and custom
 * MCP). Migrations still create the full schema so existing data directories
 * remain compatible; `runs` and other removed-capability tables stay empty.
 */
export class SqliteRuntimeDatabase {
    customMcpStore;
    connectionRequestStore;
    connectionStore;
    oauthClientConfigStore;
    oauthStateStore;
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
        this.oauthClientConfigStore = new SqliteOAuthClientConfigStore(this.database, this.secretCodec);
        this.oauthStateStore = new SqlOAuthStateStore(transaction, this.secretCodec);
    }
    close() {
        this.database.close();
    }
    initialize(migrations, logger) {
        this.database.exec("pragma journal_mode = wal;");
        runSqliteMigrations(this.database, migrations, logger);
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

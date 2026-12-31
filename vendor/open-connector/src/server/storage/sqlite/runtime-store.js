import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { PlainTextSecretCodec } from "../../secrets/secret-codec-core.js";
import { SqlConnectionStore } from "../connection-store.js";
import { CustomMcpStore } from "../custom-mcp-store.js";
import { SqlOAuthStateStore } from "../oauth-state-store.js";
import { decodeOAuthClientConfigs, parseJson, readString } from "../runtime-sql.js";
/**
 * Shared SQLite connection for local runtime state.
 *
 * The minimal runtime creates its own current schema (named connections per
 * service, OAuth client configs and state, connection retirement fence, custom
 * MCP services). Existing data directories from older schemas are not migrated;
 * reset the data directory instead.
 */
export class SqliteRuntimeDatabase {
    customMcpStore;
    connectionStore;
    oauthClientConfigStore;
    oauthStateStore;
    database;
    secretCodec;
    constructor(filename, options = {}) {
        this.database = new DatabaseSync(filename);
        this.secretCodec = options.secretCodec ?? new PlainTextSecretCodec();
        this.initialize(options.schemaFile ?? defaultSchemaFile, options.logger);
        const transaction = async (statements) => runInTransaction(this.database, () => statements.map(({ sql, values }) => this.database.prepare(sql).all(...values)));
        this.customMcpStore = new CustomMcpStore({
            secretCodec: this.secretCodec,
            transaction,
            read: async (sql) => this.database.prepare(sql).all(),
        });
        this.connectionStore = new SqlConnectionStore(transaction, this.secretCodec);
        this.oauthClientConfigStore = new SqliteOAuthClientConfigStore(this.database, this.secretCodec);
        this.oauthStateStore = new SqlOAuthStateStore(transaction, this.secretCodec);
    }
    close() {
        this.database.close();
    }
    initialize(schemaFile, logger) {
        this.database.exec("pragma journal_mode = wal;");
        this.database.exec(readFileSync(schemaFile, "utf8"));
        const connectionColumns = this.database.prepare("pragma table_info(connections)").all();
        if (!connectionColumns.some((entry) => entry.name === "connection_name")) {
            throw new Error("The data directory uses the previous single-connection schema. Reset the data directory before starting this version.");
        }
        const connectionColumnsBefore = this.database.prepare("pragma table_info(connections)").all();
        const hadDefaultColumn = connectionColumnsBefore.some((entry) => entry.name === "is_default");
        for (const [table, column, definition] of [
            ["custom_mcp", "allow_loopback", "integer not null default 0"],
            ["connections", "enabled", "integer not null default 1"],
            ["connections", "is_default", "integer not null default 0"],
            ["connections", "health_checked_at", "text"],
            ["connections", "health_error", "text"],
        ]) {
            const columns = this.database.prepare(`pragma table_info(${table})`).all();
            if (!columns.some((entry) => entry.name === column)) {
                this.database.exec(`alter table ${table} add column ${column} ${definition}`);
            }
        }
        this.database.exec("create unique index if not exists connections_default_per_service on connections(service) where is_default = 1");
        if (!hadDefaultColumn) {
            const services = this.database.prepare("select distinct service from connections").all();
            const chooseDefault = this.database.prepare(`select connection_name from connections
                where service = ?
                order by case when connection_name = 'default' then 0 else 1 end, rowid
                limit 1`);
            const markDefault = this.database.prepare("update connections set is_default = 1 where service = ? and connection_name = ?");
            for (const { service } of services) {
                const row = chooseDefault.get(service);
                if (row) markDefault.run(service, row.connection_name);
            }
        }
        logger?.info("sqlite schema ready");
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
const defaultSchemaFile = fileURLToPath(new URL("../../../../assets/open-connector/schema.sql", import.meta.url));

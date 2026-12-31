import { initializeRetirement, lockRetirement, retirementMatches } from "./connection-retirement.js";
/** Pending OAuth state shares the durable retirement fence and transaction. */
export class SqlOAuthStateStore {
    transaction;
    codec;
    constructor(transaction, codec) {
        this.transaction = transaction;
        this.codec = codec;
    }
    async deleteCreatedBefore(cutoff) {
        await this.transaction([{ sql: "delete from oauth_states where created_at < ?", values: [cutoff] }]);
    }
    async set(state) {
        const value = await this.codec.encode(JSON.stringify(state));
        const fence = retirementMatches(state.service, state.connectionName, state.retirementGeneration);
        await this.transaction([
            initializeRetirement(state.service, state.connectionName, state.retirementGeneration),
            lockRetirement(state.service, state.connectionName, state.retirementGeneration),
            {
                sql: `insert into oauth_states (state, value, created_at, service, connection_name)
        select ?, ?, ?, ?, ? where ${fence.sql}
        on conflict(state) do update set value = excluded.value, created_at = excluded.created_at, service = excluded.service,
        connection_name = excluded.connection_name`,
                values: [state.state, value, state.createdAt, state.service, state.connectionName, ...fence.values],
            },
        ]);
    }
    async take(state) {
        const [[row]] = await this.transaction([
            { sql: "delete from oauth_states where state = ? returning value", values: [state] },
        ]);
        return row ? JSON.parse(await this.codec.decode(row.value)) : undefined;
    }
}

/** Durable fence preventing an in-flight OAuth/disconnect from resurrecting a removed connection. */
export function retirementMatches(service, connectionName, generation) {
    return {
        sql: "exists (select 1 from connection_retirements where service = ? and connection_name = ? and generation = ?)",
        values: [service, connectionName, generation],
    };
}
export function lockRetirement(service, connectionName, generation) {
    return {
        sql: "update connection_retirements set generation = generation where service = ? and connection_name = ? and generation = ? returning generation",
        values: [service, connectionName, generation],
    };
}
export function initializeRetirement(service, connectionName, generation) {
    return {
        sql: "insert into connection_retirements (service, connection_name, generation) values (?, ?, ?) on conflict(service, connection_name) do nothing",
        values: [service, connectionName, generation],
    };
}

/** Durable fence preventing an in-flight OAuth/disconnect from resurrecting a removed connection. */
export function retirementMatches(service, generation) {
    return {
        sql: "exists (select 1 from connection_retirements where service = ? and generation = ?)",
        values: [service, generation],
    };
}
export function lockRetirement(service, generation) {
    return {
        sql: "update connection_retirements set generation = generation where service = ? and generation = ? returning generation",
        values: [service, generation],
    };
}
export function initializeRetirement(service, generation) {
    return {
        sql: "insert into connection_retirements (service, generation) values (?, ?) on conflict(service) do nothing",
        values: [service, generation],
    };
}

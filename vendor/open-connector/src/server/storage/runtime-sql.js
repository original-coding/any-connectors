export async function decodeOAuthClientConfigs(rows, codec, excludedServices) {
    const visible = rows.filter((row) => !excludedServices?.has(readString(row, "service")));
    return Promise.all(visible.map(async (row) => parseJson(await codec.decode(readString(row, "value")))));
}
/** Read a column the query selected as a string, rejecting anything the schema cannot produce. */
export function readString(row, key) {
    const value = row[key];
    if (typeof value !== "string") {
        throw new Error(`Expected column ${key} to be a string.`);
    }
    return value;
}
/** Parse a JSON column, trusting the shape the store wrote. */
export function parseJson(value) {
    return JSON.parse(value);
}

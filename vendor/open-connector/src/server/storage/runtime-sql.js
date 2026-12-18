/** Decode stored OAuth client configs without exposing environment-managed services. */
export async function decodeOAuthClientConfigs(rows, codec, excludedServices) {
    const configs = [];
    for (const row of rows) {
        const service = readString(row, "service");
        if (excludedServices?.has(service))
            continue;
        const value = row.value == null ? undefined : JSON.parse(await codec.decode(readString(row, "value")));
        if (value)
            configs.push(value);
    }
    return configs;
}
export function readString(row, key) {
    const value = row[key];
    if (typeof value !== "string")
        throw new Error(`Expected string column ${key}.`);
    return value;
}
export function parseJson(value) {
    return JSON.parse(value);
}

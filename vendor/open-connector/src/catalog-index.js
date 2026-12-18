import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
/** Name of the index file inside the catalog directory that holds `apps/`. */
export const catalogIndexFileName = "apps-index.json";
/** Build the index the generator writes; `sources` must be in catalog order. */
export function createCatalogIndex(sources) {
    return {
        version: 1,
        providers: sources.map((source) => ({
            file: source.file,
            bytes: source.bytes,
            provider: {
                ...source.provider,
                actions: source.provider.actions.map(withoutSchemas),
            },
        })),
    };
}
function withoutSchemas(action) {
    const indexed = {};
    for (const key of Object.keys(action)) {
        indexed[key] = key === "inputSchema" || key === "outputSchema" ? null : action[key];
    }
    return indexed;
}
const regenerate = "run npm run generate:catalog";
/**
 * Read the index and check it against the provider files actually present in the catalog directory.
 *
 * The index must list exactly the given files with the byte lengths they have now; anything else means
 * the two were not written by the same `npm run generate:catalog` run, and serving one generation's
 * metadata with another's schemas would produce responses no generation ever had.
 */
export async function readCatalogIndex(options) {
    const { indexFile, catalogDir, fileNames } = options;
    const content = await readFile(indexFile, "utf8");
    let index;
    try {
        index = JSON.parse(content);
    }
    catch (error) {
        throw new Error(`Catalog index ${indexFile} is not valid JSON; ${regenerate}`, { cause: error });
    }
    if (!isCatalogIndex(index)) {
        throw new Error(`Catalog index ${indexFile} is not a version 1 index; ${regenerate}`);
    }
    const indexedFiles = new Set(index.providers.map((entry) => entry.file));
    const unindexed = fileNames.filter((name) => !indexedFiles.has(name));
    const present = new Set(fileNames);
    const removed = index.providers.filter((entry) => !present.has(entry.file)).map((entry) => entry.file);
    if (unindexed.length > 0 || removed.length > 0 || indexedFiles.size !== index.providers.length) {
        throw new Error(`Catalog index ${indexFile} does not describe ${catalogDir} (not indexed: ${describeNames(unindexed)}; no longer present: ${describeNames(removed)}); ${regenerate}`);
    }
    const providers = [];
    for (const entry of index.providers) {
        const filePath = join(catalogDir, entry.file);
        const { size } = await stat(filePath);
        if (size !== entry.bytes) {
            throw new Error(`Catalog index ${indexFile} was written for a different ${entry.file} (${entry.bytes} bytes, now ${size}); ${regenerate}`);
        }
        providers.push({ filePath, provider: entry.provider });
    }
    return providers;
}
function isCatalogIndex(value) {
    if (typeof value !== "object" || value === null) {
        return false;
    }
    const { version, providers } = value;
    return (version === 1 &&
        Array.isArray(providers) &&
        providers.every((entry) => typeof entry === "object" &&
            entry !== null &&
            typeof entry.file === "string" &&
            Number.isInteger(entry.bytes) &&
            typeof entry.provider === "object" &&
            entry.provider !== null));
}
function describeNames(names) {
    if (names.length === 0) {
        return "none";
    }
    const shown = names.slice(0, 5).join(", ");
    return names.length > 5 ? `${shown} and ${names.length - 5} more` : shown;
}

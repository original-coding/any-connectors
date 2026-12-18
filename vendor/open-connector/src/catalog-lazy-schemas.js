import { readFile } from "node:fs/promises";
export const defaultLazySchemaCacheFiles = 64;
/** Metadata has no accessors; only readAction performs file I/O. Failed reads are retryable. */
export async function loadFileCatalog(filePaths, indexed, cacheFiles = defaultLazySchemaCacheFiles) {
    if (!Number.isInteger(cacheFiles) || cacheFiles < 1) {
        throw new Error(`lazySchemaCacheFiles must be a positive integer, got ${cacheFiles}`);
    }
    const providers = [];
    const paths = new Map();
    const addProvider = (provider, filePath) => {
        providers.push({
            ...provider,
            actions: provider.actions.map(({ inputSchema: _input, outputSchema: _output, ...action }) => {
                paths.set(action.id, filePath);
                return action;
            }),
        });
    };
    if (indexed) {
        for (const entry of indexed)
            addProvider(entry.provider, entry.filePath);
    }
    else {
        for (const filePath of filePaths)
            addProvider(JSON.parse(await readFile(filePath, "utf8")), filePath);
    }
    const cache = new Map();
    return {
        providers,
        async readAction(id) {
            const filePath = paths.get(id);
            let pending = cache.get(filePath);
            cache.delete(filePath);
            if (!pending) {
                pending = readFile(filePath, "utf8").then((text) => {
                    const provider = JSON.parse(text);
                    return new Map(provider.actions.map((action) => [action.id, action]));
                });
                const read = pending;
                void pending.catch(() => {
                    if (cache.get(filePath) === read)
                        cache.delete(filePath);
                });
            }
            cache.set(filePath, pending);
            while (cache.size > cacheFiles)
                cache.delete(cache.keys().next().value);
            const action = (await pending).get(id);
            if (!action)
                throw new Error(`Catalog action ${id} is missing from ${filePath}`);
            return action;
        },
    };
}

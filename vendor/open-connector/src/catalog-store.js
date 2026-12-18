import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { readCatalogIndex } from "./catalog-index.js";
import { loadFileCatalog } from "./catalog-lazy-schemas.js";
import { catalogSetupLabels, localizeProvider } from "./catalog-localization/localization.js";
import { sortProviders } from "./core/catalog.js";
import { resolveProviderScenario } from "./core/provider-scenarios.js";
import { describeProviderAuth } from "./core/provider-setup.js";
export function createCatalogStore(providers, options = {}) {
    const definitions = new Map(providers.flatMap((provider) => provider.actions.map((action) => [action.id, action])));
    const metadata = providers.map((provider) => ({
        ...provider,
        actions: provider.actions.map(({ inputSchema: _input, outputSchema: _output, ...action }) => action),
    }));
    return createCatalogFromMetadata(metadata, async (id) => definitions.get(id), options);
}
/** Build runtime metadata without reading action schemas; callers supply the explicit detail reader. */
export function createCatalogFromMetadata(providers, readAction, options) {
    const sortedProviders = sortProviders(providers);
    const executableActions = new Set(options.executableActionIds ?? []);
    const runtimeProviders = sortedProviders.map((provider) => {
        const actions = provider.actions.map((action) => {
            return { ...action, execution: createActionExecutionStatus(provider, action, executableActions) };
        });
        // The minimal runtime has no Trigger surface: provider catalogs may still
        // carry trigger metadata on disk, but it is not exposed or evaluated.
        const { triggers: _triggers, triggerPermissions: _triggerPermissions, ...providerMetadata } = provider;
        return {
            ...providerMetadata,
            actions,
            scenario: resolveProviderScenario(provider),
            execution: {
                actionCount: actions.length,
                locallyExecutableActionCount: actions.filter((action) => action.execution.locallyExecutable).length,
                catalogOnlyActionCount: actions.filter((action) => action.execution.catalogOnly).length,
            },
        };
    });
    const actions = runtimeProviders.flatMap((provider) => provider.actions);
    const providerSummaries = runtimeProviders.map((provider) => toProviderSummary(provider));
    const providerSummariesJson = JSON.stringify(providerSummaries);
    const englishDisplay = {
        providers: runtimeProviders,
        providerSummariesJson: new TextEncoder().encode(providerSummariesJson),
        providerSummariesEtag: weakEtag(providerSummariesJson),
    };
    const displays = new Map([["en", englishDisplay]]);
    const actionsById = new Map(actions.map((action) => [action.id, action]));
    // Follow the source object's lifetime so the file LRU still controls schema retention.
    const definitions = new WeakMap();
    return {
        providers: runtimeProviders,
        // TextEncoder rather than Buffer: the Cloudflare Workers build shares this function.
        providerSummariesJson: englishDisplay.providerSummariesJson,
        providerSummariesEtag: englishDisplay.providerSummariesEtag,
        getProviderDisplay(locale) {
            const existing = displays.get(locale);
            if (existing)
                return existing;
            const providers = runtimeProviders.map((provider) => localizeProvider(provider, locale));
            const json = JSON.stringify(providers.map((provider) => toProviderSummary(provider, locale)));
            const display = {
                providers,
                providerSummariesJson: new TextEncoder().encode(json),
                providerSummariesEtag: weakEtag(json),
            };
            displays.set(locale, display);
            return display;
        },
        actions,
        actionsById,
        async getAction(id) {
            const summary = actionsById.get(id);
            if (!summary)
                return undefined;
            const source = await readAction(id);
            let definition = definitions.get(source);
            if (!definition) {
                definition = { ...source, ...summary };
                definitions.set(source, definition);
            }
            return definition;
        },
        executableActionIds: executableActions,
    };
}
/**
 * Content-derived ETag using a pure-JS FNV-1a hash. Runtime-agnostic (no
 * `node:crypto`, so the Cloudflare Workers build shares this path) and computed
 * once per catalog. Emitted as a weak validator because the response body may
 * be gzip-transformed downstream. It hashes UTF-16 code units and reports the
 * UTF-16 length, so it takes the JSON string rather than the UTF-8 bytes the
 * store keeps; hashing the bytes would change every ETag clients have cached.
 */
function weakEtag(content) {
    let hash = 0x811c_9dc5;
    for (let index = 0; index < content.length; index++) {
        hash ^= content.charCodeAt(index);
        hash = Math.imul(hash, 0x0100_0193);
    }
    const digest = (hash >>> 0).toString(16).padStart(8, "0");
    return `W/"${content.length.toString(16)}-${digest}"`;
}
function toProviderSummary(provider, locale = "en") {
    return {
        ...provider,
        actions: provider.actions,
        setup: provider.auth.map((auth) => describeProviderAuth(auth, catalogSetupLabels[locale])),
    };
}
/** Load metadata eagerly; schema reads are explicit through getAction. */
export async function loadCatalog(catalogDir, options = {}) {
    const entries = await readdir(catalogDir, { withFileTypes: true });
    const fileNames = entries
        .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
        .map((entry) => entry.name);
    const filePaths = fileNames.map((name) => join(catalogDir, name));
    const extra = prepareExtraProviders(options.customProviders ?? []);
    if (options.lazySchemas) {
        const indexed = options.lazySchemaIndexFile
            ? await readCatalogIndex({ indexFile: options.lazySchemaIndexFile, catalogDir, fileNames })
            : undefined;
        const source = await loadFileCatalog(filePaths, indexed, options.lazySchemaCacheFiles);
        assertNoServiceOverlap(source.providers, extra.metadata);
        const providers = [...source.providers, ...extra.metadata];
        return createCatalogFromMetadata(providers, async (id) => extra.actions.get(id) ?? source.readAction(id), {
            executableActionIds: resolveExecutableActionIds(providers, options),
        });
    }
    const loaded = await readProviderFiles(filePaths);
    assertNoServiceOverlap(loaded, extra.metadata);
    const providers = [...loaded, ...extra.definitions];
    return createCatalogStore(providers, { executableActionIds: resolveExecutableActionIds(providers, options) });
}
/** Split host-supplied providers, already validated by `registerCustomProviders`, into schema-free metadata plus an action-schema lookup. */
function prepareExtraProviders(definitions) {
    const actions = new Map(definitions.flatMap((definition) => definition.actions.map((action) => [action.id, action])));
    const metadata = definitions.map((provider) => ({
        ...provider,
        actions: provider.actions.map(({ inputSchema: _input, outputSchema: _output, ...action }) => action),
    }));
    return { definitions: [...definitions], metadata, actions };
}
/** Append host-supplied providers to an eagerly loaded catalog, rejecting a service id the catalog already has. */
export function mergeCustomProviders(loaded, extras) {
    const extra = prepareExtraProviders(extras);
    assertNoServiceOverlap(loaded, extra.metadata);
    return [...loaded, ...extra.definitions];
}
function assertNoServiceOverlap(loaded, extra) {
    const existing = new Set(loaded.map((provider) => provider.service));
    for (const provider of extra) {
        if (existing.has(provider.service))
            throw new Error(`Provider service already exists in the catalog: ${provider.service}`);
    }
}
/** Resolve provider-level executable services into the exact action ids present in a loaded catalog. */
export function resolveExecutableActionIds(providers, options = {}) {
    const actionIds = new Set(options.executableActionIds ?? []);
    const services = new Set(options.executableServices ?? []);
    for (const provider of providers) {
        if (services.has(provider.service)) {
            for (const action of provider.actions) {
                actionIds.add(action.id);
            }
        }
    }
    return actionIds;
}
function createActionExecutionStatus(provider, action, executableActions) {
    const locallyExecutable = executableActions.has(action.id);
    const authTypes = action.authTypes ?? provider.authTypes;
    if (action.authTypes && (!authTypes.length || authTypes.some((type) => !provider.authTypes.includes(type)))) {
        throw new Error(`Invalid action authentication types: ${action.id}`);
    }
    return {
        locallyExecutable,
        catalogOnly: !locallyExecutable,
        requiredAuthTypes: authTypes,
        authTypesSource: action.authTypes ? "action" : "provider",
        noAuthRunnable: authTypes.includes("no_auth"),
        needsCredential: !authTypes.includes("no_auth"),
    };
}
/** Provider files whose reads `readProviderFiles` keeps in flight before it parses them. */
const providerReadBatchSize = 4;
/**
 * Read and parse provider files a few at a time, in directory order.
 *
 * Starting every read at once lets the reads outrun the parses that consume them, so the text of
 * most of the catalog is alive at the same moment, and the allocator keeps that peak resident long
 * after startup. A small batch bounds the unparsed text to a few files while still overlapping
 * enough reads that startup does not wait on one file at a time.
 */
async function readProviderFiles(filePaths) {
    const providers = [];
    for (let start = 0; start < filePaths.length; start += providerReadBatchSize) {
        const batch = filePaths.slice(start, start + providerReadBatchSize);
        providers.push(...(await Promise.all(batch.map(async (filePath) => JSON.parse(await readFile(filePath, "utf8"))))));
    }
    return providers;
}

import { PromiseCache } from "../core/promise-cache.js";
import { assertProviderId } from "../core/provider-id.js";
// Ids that name `Object.prototype` members and would misbehave as keys of a provider map.
const reservedServices = new Set(["__proto__", "constructor", "prototype"]);
/**
 * Validate host-supplied providers and return the executor registry with them added next to the bundled modules.
 * Throws when a definition is malformed or its service id is bundled or repeated.
 */
export function registerCustomProviders(registration) {
    const bundledServices = new Set(registration.bundledServices);
    const modules = Object.assign(Object.create(null), registration.bundledModules);
    for (const provider of registration.customProviders) {
        const service = provider.definition.service;
        assertCustomProviderDefinition(provider.definition);
        if (bundledServices.has(service) || Object.hasOwn(modules, service))
            throw new Error(`Provider service already registered: ${service}`);
        modules[service] = loadOnce(service, provider.load);
    }
    return modules;
}
/**
 * Refuse a stored custom MCP provider whose service id is also registered through `customProviders`; the MCP record
 * would otherwise take over the host provider's actions.
 */
export async function assertNoCustomMcpOverlap(store, services) {
    if (services.length === 0)
        return;
    const registered = new Set(services);
    const overlap = (await store.list()).find((record) => registered.has(record.service));
    if (overlap)
        throw new Error(`Custom MCP provider ${overlap.service} is stored in the runtime database with the same service id as a provider in customProviders. ` +
            `Delete it with DELETE /api/custom-mcp/${overlap.service} from a runtime started without that custom provider, or give the custom provider another service id.`);
}
function assertCustomProviderDefinition(definition) {
    const service = definition.service;
    assertProviderId(service, "provider service");
    if (reservedServices.has(service))
        throw new Error(`provider service is reserved: ${service}`);
    const actionIds = new Set();
    for (const action of definition.actions) {
        if (action.service !== service || !action.id.startsWith(`${service}.`))
            throw new Error(`Action ${action.id} does not belong to provider ${service}`);
        if (actionIds.has(action.id))
            throw new Error(`Duplicate action id in provider ${service}: ${action.id}`);
        actionIds.add(action.id);
    }
    assertTriggersBelong(service, definition.triggers ?? []);
    for (const permission of definition.triggerPermissions ?? []) {
        if (!permission.id.startsWith(`${service}.`))
            throw new Error(`Trigger permission ${permission.id} does not belong to provider ${service}`);
    }
}
function assertTriggersBelong(service, triggers) {
    for (const trigger of triggers) {
        if (trigger.provider !== service || !trigger.key.startsWith(`${service}.`))
            throw new Error(`Trigger ${trigger.key} does not belong to provider ${service}`);
    }
}
function loadOnce(service, load) {
    const cache = new PromiseCache();
    return () => cache.get(service, async () => {
        const module = await load();
        assertTriggersBelong(service, (module.triggers ?? []).map((trigger) => trigger.snapshot));
        return module;
    });
}

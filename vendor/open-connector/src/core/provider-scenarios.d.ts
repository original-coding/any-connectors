import type { ProviderDefinition, ProviderScenario } from "./types.ts";
/** Resolve one stable discovery scenario for a provider catalog entry. */
export declare function resolveProviderScenario(provider: Omit<ProviderDefinition, "actions">): ProviderScenario;

import type { CustomProvider } from "../provider.ts";
import type { ExecutorModules } from "../providers/provider-loader.ts";
import type { CustomMcpStore } from "./storage/custom-mcp-store.ts";
export interface CustomProviderRegistration {
    /** Executor modules of the bundled providers this entry point can run. */
    bundledModules: ExecutorModules;
    /** Every service id the package bundles, including providers this entry point cannot run. */
    bundledServices: Iterable<string>;
    customProviders: readonly CustomProvider[];
}
/**
 * Validate host-supplied providers and return the executor registry with them added next to the bundled modules.
 * Throws when a definition is malformed or its service id is bundled or repeated.
 */
export declare function registerCustomProviders(registration: CustomProviderRegistration): ExecutorModules;
/**
 * Refuse a stored custom MCP provider whose service id is also registered through `customProviders`; the MCP record
 * would otherwise take over the host provider's actions.
 */
export declare function assertNoCustomMcpOverlap(store: CustomMcpStore, services: readonly string[]): Promise<void>;

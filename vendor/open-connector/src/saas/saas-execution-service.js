import { parseSaasProxyRequest, SaasClient, SaasError } from "./saas-client.js";
const discoveryRejections = new Set([
    "oauth_source_unauthorized",
    "provider_config_not_found",
    "provider_not_found",
    "provider_not_configured",
    "proxy_not_supported",
]);
/** Resolves capabilities for the selected connection without fetching provider credentials or profiles. */
export class SaasExecutionService {
    options;
    constructor(options) {
        this.options = options;
    }
    async executeAction(reference, service, actionId, input, signal) {
        const { project, config } = await this.options.projects.resolveExecutionConfig(service, reference.providerConfigId, reference.managedProjectId, signal);
        if (!config.actionIds.includes(actionId))
            throw new SaasError("oauth_source_unsupported", "The selected SaaS connection does not support this action.");
        return this.execute(project, () => this.options.client.executeAction(project, reference, actionId, input, signal));
    }
    async executeProxy(reference, service, input, signal) {
        const request = await parseSaasProxyRequest(input);
        const { project, config } = await this.options.projects.resolveExecutionConfig(service, reference.providerConfigId, reference.managedProjectId, signal);
        if (!config.proxyAvailable)
            throw new SaasError("proxy_not_supported", "The selected SaaS connection does not support proxy execution.", 501);
        return this.execute(project, () => this.options.client.executeProxy(project, reference, service, request, signal));
    }
    async execute(project, request) {
        try {
            return await request();
        }
        catch (error) {
            if (error instanceof SaasError && discoveryRejections.has(error.code))
                this.options.projects.invalidateDiscovery(project);
            throw error;
        }
    }
}

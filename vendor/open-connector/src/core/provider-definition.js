/**
 * Create a full action definition for one provider.
 *
 * Provider modules use this helper so definitions read as business action
 * declarations instead of generated catalog JSON.
 */
export function defineProviderAction(service, input) {
    return {
        id: `${service}.${input.name}`,
        service,
        name: input.name,
        description: input.description,
        operationType: input.operationType,
        authTypes: input.authTypes ? [...input.authTypes] : undefined,
        requiredScopes: input.requiredScopes ? [...input.requiredScopes] : [],
        providerPermissions: input.providerPermissions ? [...input.providerPermissions] : [],
        inputSchema: input.inputSchema,
        outputSchema: input.outputSchema,
        followUpActions: input.followUpActions ? [...input.followUpActions] : undefined,
        asyncLifecycle: input.asyncLifecycle,
    };
}

import { z } from "zod";
import { jsonSchema } from "../../core/json-schema.js";
import { customMcpCreateInput, customMcpUpdateInput } from "./custom-mcp-input.js";
const errorPayloadSchema = jsonSchema.object({
    code: jsonSchema.string({ description: "Stable machine-readable error code." }),
    message: jsonSchema.string({ description: "Human-readable error message." }),
    details: {},
}, {
    required: ["code", "message"],
    description: "Error payload.",
});
const errorResponseSchema = jsonSchema.object({
    error: errorPayloadSchema,
}, {
    required: ["error"],
    description: "Standard error response.",
});
const emptyMetaSchema = jsonSchema.object({}, {
    description: "Empty metadata object.",
});
const actionFailureMetaSchema = jsonSchema.object({
    actionId: jsonSchema.string({ description: "Requested action identifier." }),
}, {
    required: ["actionId"],
    description: "Action failure metadata.",
});
const catalogLocaleParameters = [
    queryParameter("locale", "Display language: en or zh-CN. Overrides Accept-Language; unsupported locales use English. Missing translations fall back per field. IDs, schemas and authentication contracts do not change."),
    {
        name: "Accept-Language",
        in: "header",
        required: false,
        schema: { type: "string" },
    },
];
const actionIdParameter = {
    name: "actionId",
    in: "path",
    required: true,
    schema: jsonSchema.string({ description: "Action id, usually <service>.<name>." }),
};
const serviceParameter = {
    name: "service",
    in: "path",
    required: true,
    schema: jsonSchema.string({ description: "Provider service identifier." }),
};
/**
 * Build the trimmed OpenAPI document for the minimal runtime: only the paths
 * and capabilities the runtime actually exposes.
 */
export function createOpenApiDocument(options = {}) {
    const concreteAction = options.action;
    const runPath = createRunPath(concreteAction);
    const paths = {
        "/health": getOperation("System", "Unauthenticated process health check.", jsonSchema.object({ ok: jsonSchema.boolean() }, { required: ["ok"], description: "Process health payload." }), undefined, { errorStatuses: [], security: [] }),
        "/v1/health": getOperation("System", "Runtime health check.", runtimeSuccessSchema(jsonSchema.object({
            ok: jsonSchema.boolean(),
            runtime: jsonSchema.string({ description: "Runtime identifier." }),
        }, { required: ["ok", "runtime"], description: "Runtime health payload." })), undefined, { security: [{ bearerAuth: [] }], errorStatuses: [401] }),
        "/api/providers": getOperation("Catalog", "List provider catalog entries.", {
            type: "array",
            items: { $ref: "#/components/schemas/ProviderDefinition" },
        }, catalogLocaleParameters),
        "/api/providers/{service}": getOperation("Catalog", "Get one provider catalog entry.", {
            $ref: "#/components/schemas/ProviderDefinition",
        }, [...catalogLocaleParameters, serviceParameter]),
        "/api/actions": getOperation("Catalog", "List all catalog actions.", {
            type: "array",
            items: { $ref: "#/components/schemas/ActionDefinition" },
        }),
        "/api/actions/search": getOperation("Catalog", "Fuzzy keyword search over the action catalog.", {
            type: "array",
            items: { $ref: "#/components/schemas/ActionSearchResult" },
        }, [
            queryParameter("q", "Search text. Provide either q or query."),
            queryParameter("query", "Alias for q. Provide either q or query."),
            queryParameter("service", "Optional provider service id."),
            queryParameter("limit", "Maximum actions to return. Defaults to 10. Maximum 50.", {
                type: "integer",
                minimum: 1,
                maximum: 50,
                default: 10,
            }),
        ], { errorStatuses: [400, 404] }),
        "/api/actions/{actionId}": getOperation("Catalog", "Get one catalog action.", {
            $ref: "#/components/schemas/ActionDefinition",
        }, [actionIdParameter]),
        "/api/actions/{actionId}/agent.md": getOperation("Catalog", "Get one markdown action guide.", {
            type: "string",
            description: "Markdown guide for one action, including its input and output schemas.",
        }, [actionIdParameter]),
        "/api/connections": getOperation("Connections", "List local provider connections.", {
            type: "array",
            items: { $ref: "#/components/schemas/ConnectionSummary" },
        }, undefined, { errorStatuses: [] }),
        "/api/connections/{service}": createConnectionPath(),
        "/api/oauth/configs": getOperation("OAuth", "List local OAuth client configurations.", {
            type: "array",
            items: { $ref: "#/components/schemas/OAuthClientConfigSummary" },
        }, undefined, { errorStatuses: [] }),
        "/api/oauth/configs/{service}": createOAuthConfigPath(),
        "/api/oauth/authorizations": createOAuthAuthorizationPath(),
        "/api/custom-mcp": createCustomMcpCollectionPath(),
        "/api/custom-mcp/{service}": createCustomMcpItemPath(),
        "/api/custom-mcp/{service}/sync": createCustomMcpSyncPath(),
        "/v1/providers": runtimeGetOperation("Catalog", "List public provider catalog entries.", {
            description: "Closest HTTP analog of MCP list_apps. Category IDs remain stable; displayName is localized. MCP list_apps returns category strings.",
            parameters: [
                ...catalogLocaleParameters,
                queryParameter("q", "Optional case-insensitive filter over service, display name, scenario, category, or auth type."),
                queryParameter("service", "Optional provider service id. Repeat to include multiple providers.", {
                    type: "array",
                    items: jsonSchema.string(),
                }),
            ],
            data: jsonSchema.array({ $ref: "#/components/schemas/RuntimeProviderMetadata" }),
        }),
        "/v1/providers/{service}/setup": runtimeGetOperation("Connections", "Describe the inputs a provider needs before it can be connected.", {
            data: setupSchema(),
            parameters: [serviceParameter, ...catalogLocaleParameters],
            errorStatuses: [404],
            description: "Lists credential fields, OAuth client inputs, scopes, registration help, the callback URL to register and the OAuth client inputs still missing. Never includes saved values.",
        }),
        "/v1/actions": runtimeGetOperation("Catalog", "List action services, or actions for one service.", {
            description: "Without service, data is [{service}]. With service, data is RuntimeActionMetadata.",
            parameters: [queryParameter("service", "Provider service id. Omit to list services instead of actions.")],
            data: jsonSchema.anyOf("Runtime action index payload.", [
                jsonSchema.array({ $ref: "#/components/schemas/RuntimeActionService" }),
                jsonSchema.array({ $ref: "#/components/schemas/RuntimeActionMetadata" }),
            ]),
        }),
        "/v1/actions/search": runtimeGetOperation("Catalog", "Fuzzy keyword search over the action catalog.", {
            parameters: [
                queryParameter("q", "Search text. Provide either q or query."),
                queryParameter("query", "Alias for q. Provide either q or query."),
                queryParameter("service", "Optional provider service id."),
                queryParameter("limit", "Maximum actions to return. Defaults to 10. Maximum 50.", {
                    type: "integer",
                    minimum: 1,
                    maximum: 50,
                    default: 10,
                }),
            ],
            data: jsonSchema.array({ $ref: "#/components/schemas/ActionSearchResult" }),
            errorStatuses: [400],
        }),
        "/v1/actions/{actionId}": runPath,
        "/mcp": createMcpPath(),
        "/mcp/tools": getOperation("MCP", "List the five discovery-oriented MCP tools.", {
            type: "object",
            properties: {
                tools: { type: "array", items: { type: "object", additionalProperties: true } },
            },
            required: ["tools"],
        }, undefined, { errorStatuses: [] }),
    };
    return {
        openapi: "3.1.0",
        info: {
            title: "OOMOL Connect Local Runtime",
            version: "0.1.0",
        },
        tags: [
            { name: "System", description: "Runtime health and server-level status." },
            { name: "Catalog", description: "Provider and action metadata used by users and agents." },
            { name: "Connections", description: "Local provider credentials and connection state." },
            { name: "OAuth", description: "Local OAuth client configuration and authorization flow." },
            { name: "MCP", description: "Stateless MCP POST endpoint and tool metadata." },
        ],
        security: [{ bearerAuth: [] }],
        paths,
        components: {
            securitySchemes: {
                bearerAuth: {
                    type: "http",
                    scheme: "bearer",
                    description: "Local bearer authentication shared by the console API and agent endpoints.",
                },
            },
            schemas: {
                CustomMcpService: jsonSchema.object({
                    service: jsonSchema.string(),
                    displayName: jsonSchema.string(),
                    endpoint: jsonSchema.string(),
                    transport: { type: "string", enum: ["streamable_http", "sse"] },
                    enabled: jsonSchema.boolean(),
                    revision: jsonSchema.string(),
                    auth: {
                        type: "object",
                        description: "Authentication layout without connection secrets. OAuth contains the resolved definition, not client credentials.",
                    },
                    actions: jsonSchema.array({ $ref: "#/components/schemas/ActionDefinition" }),
                    syncedAt: jsonSchema.string(),
                    syncError: jsonSchema.string(),
                }, { required: ["service", "displayName", "endpoint", "transport", "enabled", "revision", "auth", "actions"] }),
                ActionDefinition: jsonSchema.unknownObject("Public action catalog definition with runtime execution status."),
                ActionSearchResult: jsonSchema.object({
                    id: jsonSchema.string({ description: "The unique action identifier." }),
                    service: jsonSchema.string({ description: "The provider service that owns the action." }),
                    name: jsonSchema.string({ description: "The provider-scoped action name." }),
                    description: jsonSchema.string({ description: "The action description." }),
                    operationType: {
                        type: "string",
                        enum: ["read", "write", "destructive"],
                        description: "Whether the action reads, changes, or destructively changes provider state.",
                    },
                    authenticated: jsonSchema.boolean({
                        description: "Whether the provider service has an authenticated local connection.",
                    }),
                    inputSchema: jsonSchema.unknownObject("The normalized JSON Schema for the action input."),
                    outputSchema: jsonSchema.unknownObject("The normalized JSON Schema for the action output."),
                }, {
                    required: [
                        "id",
                        "service",
                        "name",
                        "description",
                        "operationType",
                        "authenticated",
                        "inputSchema",
                        "outputSchema",
                    ],
                    description: "A single action returned by fuzzy keyword search.",
                }),
                RuntimeProviderMetadata: jsonSchema.object({
                    service: jsonSchema.string({ description: "Provider service identifier." }),
                    displayName: jsonSchema.string({ description: "Human-readable provider name." }),
                    iconUrl: jsonSchema.nullableString("Provider icon URL."),
                    homepageUrl: jsonSchema.nullableString("Provider homepage URL."),
                    scenario: jsonSchema.string({ description: "Broad task-oriented provider discovery scenario." }),
                    categories: jsonSchema.array(jsonSchema.object({
                        id: jsonSchema.string(),
                        displayName: jsonSchema.string(),
                    }, { required: ["id", "displayName"], description: "Catalog category." })),
                    authTypes: jsonSchema.array(jsonSchema.string(), { description: "Supported authentication types." }),
                }, {
                    required: ["service", "displayName", "iconUrl", "homepageUrl", "scenario", "categories", "authTypes"],
                    description: "Public provider catalog row from GET /v1/providers.",
                }),
                RuntimeActionService: jsonSchema.object({
                    service: jsonSchema.string({ description: "Provider service identifier." }),
                }, {
                    required: ["service"],
                    description: "Service index row from GET /v1/actions when service is omitted.",
                }),
                RuntimeActionMetadata: jsonSchema.object({
                    id: jsonSchema.string({ description: "Full action id, usually <service>.<name>." }),
                    service: jsonSchema.string({ description: "Provider service that owns the action." }),
                    name: jsonSchema.string({ description: "Provider-scoped action name." }),
                    description: jsonSchema.string({ description: "Action description." }),
                    operationType: {
                        type: "string",
                        enum: ["read", "write", "destructive"],
                        description: "Whether the action reads, changes, or destructively changes provider state.",
                    },
                    requiredScopes: jsonSchema.array(jsonSchema.string()),
                    providerPermissions: jsonSchema.array(jsonSchema.string()),
                    inputSchema: jsonSchema.unknownObject("Normalized JSON Schema for the action input."),
                    outputSchema: jsonSchema.unknownObject("Normalized JSON Schema for the action output."),
                    followUpActions: jsonSchema.array(jsonSchema.object({ actionId: jsonSchema.string() }, { required: ["actionId"], description: "Follow-up action." })),
                    asyncLifecycle: jsonSchema.nullable(jsonSchema.unknownObject("Start/status/cancel action ids.")),
                    execution: jsonSchema.object({
                        locallyExecutable: jsonSchema.boolean(),
                        catalogOnly: jsonSchema.boolean(),
                        requiredAuthTypes: jsonSchema.array(jsonSchema.string()),
                        authTypesSource: {
                            type: "string",
                            enum: ["action", "provider"],
                            description: "Whether authentication types are declared by this action or inherited from the provider.",
                        },
                        noAuthRunnable: jsonSchema.boolean(),
                        needsCredential: jsonSchema.boolean(),
                    }, {
                        required: [
                            "locallyExecutable",
                            "catalogOnly",
                            "requiredAuthTypes",
                            "authTypesSource",
                            "noAuthRunnable",
                            "needsCredential",
                        ],
                        description: "Runtime execution status.",
                    }),
                }, {
                    required: [
                        "id",
                        "service",
                        "name",
                        "description",
                        "operationType",
                        "requiredScopes",
                        "providerPermissions",
                        "inputSchema",
                        "outputSchema",
                        "followUpActions",
                        "asyncLifecycle",
                        "execution",
                    ],
                    description: "Public runtime action metadata.",
                }),
                ConnectionSummary: jsonSchema.object({
                    id: jsonSchema.string({ description: "Stable local connection identifier." }),
                    service: jsonSchema.string({ description: "Provider service identifier." }),
                    connectionName: jsonSchema.string({ description: "Stable local connection name." }),
                    enabled: jsonSchema.boolean({ description: "Whether this connection is selectable by MCP and HTTP actions. Disabled connections remain in the local console." }),
                    default: jsonSchema.boolean({ description: "Whether this connection is the provider's default for calls that omit connectionName." }),
                    publicValues: {
                        type: "object",
                        additionalProperties: { type: "string" },
                        description: "Non-secret credential field values for local console prefill. Agent-facing payloads omit this field.",
                    },
                    authType: jsonSchema.string({ description: "Connection authentication type." }),
                    configured: jsonSchema.boolean({ description: "Whether the provider is connected." }),
                    status: jsonSchema.string({ description: "Current connection status." }),
                    virtual: jsonSchema.boolean({ description: "Whether the connection needs no stored secret." }),
                    profile: jsonSchema.object({
                        accountId: jsonSchema.string({
                            description: "Provider-side account, user, workspace, bot, or credential identifier.",
                        }),
                        displayName: jsonSchema.string({
                            description: "Human-readable account label shown to users and agents.",
                        }),
                        grantedScopes: {
                            type: "array",
                            items: { type: "string" },
                            description: "Provider-native scopes granted to the stored credential, when known.",
                        },
                    }, {
                        required: ["accountId", "displayName", "grantedScopes"],
                        description: "Stable provider account identity safe for users and agents.",
                    }),
                    oauthAuthorizationId: jsonSchema.string({
                        description: "Completed OAuth consent state. Omitted for legacy and non-OAuth connections.",
                    }),
                }, {
                    required: ["id", "service", "connectionName", "enabled", "authType", "configured", "virtual", "default", "profile"],
                    additionalProperties: true,
                    description: "Local provider connection summary.",
                }),
                ErrorResponse: errorResponseSchema,
                ConnectionStateRequest: jsonSchema.object({
                    connectionName: jsonSchema.string({
                        description: "Target named connection. Omit for the provider's default connection.",
                    }),
                    enabled: jsonSchema.boolean({
                        description: "Enable or disable the target connection.",
                    }),
                    newConnectionName: jsonSchema.string({
                        description: "Rename the target connection without changing its credential.",
                    }),
                    setDefault: {
                        type: "boolean",
                        const: true,
                        description: "Make the target connection the provider's default for calls that omit connectionName.",
                    },
                }, {
                    additionalProperties: false,
                    description: "Change exactly one of enabled, newConnectionName, or setDefault.",
                }),
                ConnectionUpsertRequest: jsonSchema.object({
                    connectionName: jsonSchema.string({
                        description: "Named local connection. The console supplies a generated name; omitting it uses the local name default.",
                    }),
                    authType: jsonSchema.string({
                        description: "Connection auth type: no_auth, api_key, or custom_credential.",
                    }),
                    values: {
                        type: "object",
                        additionalProperties: { type: "string" },
                        description: "Credential values keyed by provider-declared field ids.",
                    },
                }, {
                    required: ["authType"],
                    description: "Named connection upsert request.",
                }),
                OAuthClientConfigSummary: jsonSchema.object({
                    service: jsonSchema.string({ description: "Provider service identifier." }),
                    configured: jsonSchema.boolean({
                        description: "Whether a local OAuth client config is configured.",
                    }),
                    customClientAvailable: jsonSchema.boolean({
                        description: "Whether a connection-scoped OAuth client may be used for this provider.",
                    }),
                    clientId: jsonSchema.nullableString("Configured OAuth client id."),
                    expectedRedirectUri: jsonSchema.string({
                        description: "Callback URL to configure in the provider OAuth app: the configured override, else the runtime callback.",
                    }),
                    redirectUri: jsonSchema.nullableString("Configured redirect URI override, or null when the runtime callback is used."),
                    missingFields: jsonSchema.array(jsonSchema.string(), {
                        description: "Required local client inputs that are still missing.",
                    }),
                    auth: jsonSchema.unknownObject("Provider OAuth capability metadata."),
                    requestedScopes: jsonSchema.nullable(jsonSchema.array(jsonSchema.string(), {
                        description: "Configured scopes subset, or null when provider defaults are used.",
                    })),
                    effectiveScopes: jsonSchema.array(jsonSchema.string(), {
                        description: "Scopes the runtime will include in new authorization requests.",
                    }),
                    extra: jsonSchema.unknownObject("Stored non-secret OAuth client fields."),
                    configSource: jsonSchema.nullable(jsonSchema.stringEnum("Where the effective client comes from: OAuth_<SERVICE>_* deployment variables, or the config stored through this API; null when none is configured.", ["environment", "stored"])),
                    oauthSource: jsonSchema.object({
                        mode: jsonSchema.stringEnum("Where the OAuth client configuration comes from.", ["local"]),
                    }, { required: ["mode"], description: "OAuth configuration source." }),
                }, {
                    required: [
                        "service",
                        "configured",
                        "customClientAvailable",
                        "clientId",
                        "expectedRedirectUri",
                        "redirectUri",
                        "missingFields",
                        "auth",
                        "requestedScopes",
                        "effectiveScopes",
                        "configSource",
                    ],
                    description: "OAuth client config summary safe for the local console.",
                }),
                OAuthClientConfigRequest: jsonSchema.object({
                    clientId: jsonSchema.string({ description: "OAuth app client id." }),
                    clientSecret: jsonSchema.string({
                        description: "OAuth app client secret. When updating the default app with the same clientId, omission preserves the stored secret. Required for a new confidential client.",
                    }),
                    requestedScopes: jsonSchema.array(jsonSchema.string(), {
                        description: "OAuth request scopes replacing defaults. Omit for defaults; an empty list requests only required scopes. Unknown scopes are passed to the provider.",
                    }),
                    redirectUri: jsonSchema.string({
                        description: "Absolute redirect URI registered with the provider instead of the runtime callback, such as a native app's custom scheme. Must not carry user info or a fragment; unsafe schemes are rejected. Omit or send an empty string to use the runtime callback.",
                    }),
                    extra: {
                        type: "object",
                        additionalProperties: { type: "string" },
                        description: "Additional OAuth client config values keyed by provider-declared field ids.",
                    },
                    secretExtra: {
                        type: "object",
                        additionalProperties: { type: "string" },
                        description: "Sensitive OAuth client config values keyed by provider-declared field ids.",
                    },
                }, {
                    required: ["clientId"],
                    description: "User-provided OAuth app client configuration.",
                }),
                ProviderDefinition: jsonSchema.looseObject("Public provider catalog definition. Localized responses preserve category IDs and supply their display names separately.", {
                    categoryDisplayNames: jsonSchema.record("Localized display names keyed by unchanged category ID.", jsonSchema.string()),
                }),
            },
        },
    };
}
function setupSchema() {
    const field = jsonSchema.object({
        key: jsonSchema.string(),
        label: jsonSchema.string(),
        inputType: jsonSchema.stringEnum("Suggested form control.", ["text", "password", "textarea", "json"]),
        required: jsonSchema.boolean(),
        secret: jsonSchema.boolean("Whether the value is stored as a secret and never returned."),
        placeholder: jsonSchema.optional(jsonSchema.string("Input placeholder.")),
        description: jsonSchema.optional(jsonSchema.string("Where the user obtains this value.")),
        location: jsonSchema.optional(jsonSchema.stringEnum("Request object an OAuth client field is submitted in; absent for clientId and clientSecret.", ["extra", "secretExtra"])),
        defaultValue: jsonSchema.optional(jsonSchema.string("Value applied when an OAuth client field is omitted.")),
    });
    const authorizationOption = jsonSchema.object({
        id: jsonSchema.string(),
        label: jsonSchema.string(),
        description: jsonSchema.string(),
        required: jsonSchema.boolean(),
        defaultSelected: jsonSchema.boolean(),
        risk: jsonSchema.stringEnum("How much access the option grants.", ["standard", "sensitive", "destructive"]),
    });
    return jsonSchema.object({
        service: jsonSchema.string(),
        auth: jsonSchema.array(jsonSchema.object({
            type: jsonSchema.stringEnum("Credential type.", ["no_auth", "api_key", "custom_credential", "oauth2"]),
            label: jsonSchema.optional(jsonSchema.string("Provider-declared display name for this auth mode, e.g. Service Account.")),
            description: jsonSchema.optional(jsonSchema.string("Provider-declared help text describing when to use this auth mode.")),
            fields: jsonSchema.optional(jsonSchema.array(field)),
            clientFields: jsonSchema.optional(jsonSchema.array(field)),
            clientSetup: jsonSchema.optional(jsonSchema.object({
                docsUrl: jsonSchema.optional(jsonSchema.string("Provider page where the OAuth app is registered.")),
                steps: jsonSchema.stringArray("Ordered setup steps."),
            })),
            supportsScopeSelection: jsonSchema.optional(jsonSchema.boolean("Whether the provider accepts an OAuth scopes parameter.")),
            scopes: jsonSchema.optional(jsonSchema.stringArray("Default provider scopes when no explicit selection is made.")),
            requiredScopes: jsonSchema.optional(jsonSchema.stringArray("Scopes automatically added to OAuth requests for connection validation or renewal.")),
            authorizationOptions: jsonSchema.optional(jsonSchema.array(authorizationOption)),
        })),
        oauthClient: jsonSchema.optional(jsonSchema.object({
            configured: jsonSchema.boolean(),
            customClientAvailable: jsonSchema.boolean("Whether a connection may carry its own OAuth client."),
            expectedRedirectUri: jsonSchema.string("Callback URL to register with the provider."),
            missingFields: jsonSchema.stringArray("Required local client inputs absent from storage."),
        })),
    });
}
function createRunPath(concreteAction) {
    return {
        get: {
            tags: ["Catalog"],
            summary: "Get one runtime action.",
            parameters: [actionIdParameter],
            responses: {
                200: jsonResponse(runtimeSuccessSchema({ $ref: "#/components/schemas/RuntimeActionMetadata" })),
                404: jsonResponse(runtimeFailureSchema(actionFailureMetaSchema), "unknown_action."),
            },
        },
        post: {
            tags: ["Catalog"],
            summary: "Execute a runtime action.",
            description: "Use the action catalog to discover provider-specific input and output schemas. The action executes with the default connection or the named connectionName. For a compact strongly typed OpenAPI document for one action, request /openapi.json?actionId=<actionId>.",
            parameters: [actionIdParameter],
            requestBody: actionRunBody(concreteAction ? concreteAction.inputSchema : jsonSchema.unknownObject("Action input matching the catalog schema. Omitted input is treated as {}."), concreteAction ? `Execution request for ${concreteAction.id}. Omitted input is treated as {}.` : "Generic action execution request."),
            responses: actionRunResponses(concreteAction ? concreteAction.outputSchema : jsonSchema.unknown("Action output matching the catalog schema.")),
        },
    };
}
function actionRunBody(input, description) {
    return {
        required: true,
        content: {
            "application/json": {
                schema: jsonSchema.object({
                    input,
                    connectionName: jsonSchema.string({ description: "Optional named connection. Omit it to use the provider's default connection." }),
                }, { description }),
            },
        },
    };
}
function actionRunResponses(output) {
    const failure = runtimeFailureSchema(actionFailureMetaSchema);
    return {
        200: jsonResponse(runtimeSuccessSchema(output, emptyMetaSchema)),
        400: jsonResponse(failure, "invalid_input."),
        402: jsonResponse(failure, "insufficient_credit."),
        403: jsonResponse(failure, "authorization_failed."),
        404: jsonResponse(failure, "unknown_action or connection_not_found."),
        409: jsonResponse(failure, "oauth_reauth_required or oauth_token_expired."),
        413: jsonResponse(failure, "The provider response exceeded the runtime size limit, or the upstream answered 413."),
        429: jsonResponse(failure, "rate_limited."),
        500: jsonResponse(failure, "internal_error or provider_error."),
        501: jsonResponse(failure, "unsupported."),
        502: jsonResponse(failure, "upstream failure."),
        503: jsonResponse(failure, "unavailable."),
        504: jsonResponse(failure, "timeout."),
    };
}
function createConnectionPath() {
    return {
        put: {
            tags: ["Connections"],
            summary: "Create or replace a named local provider connection.",
            description: "Providers can have multiple named connections; omitting a name, or passing default, selects the provider's default connection. The accepted auth type and credential field keys are declared by the provider catalog auth metadata. Unknown fields are rejected.",
            parameters: [serviceParameter],
            requestBody: {
                required: true,
                content: {
                    "application/json": {
                        schema: { $ref: "#/components/schemas/ConnectionUpsertRequest" },
                    },
                },
            },
            responses: {
                200: jsonResponse({ $ref: "#/components/schemas/ConnectionSummary" }),
                400: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
                404: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
            },
        },
        patch: {
            tags: ["Connections"],
            summary: "Change one named provider connection.",
            description: "Supports enable/disable, rename, or selecting the provider default. Disabled connections are hidden from MCP list_connections, search availability, guide and action execution; their credentials remain stored in the local console.",
            parameters: [serviceParameter],
            requestBody: {
                required: true,
                content: {
                    "application/json": {
                        schema: { $ref: "#/components/schemas/ConnectionStateRequest" },
                    },
                },
            },
            responses: {
                200: jsonResponse({ $ref: "#/components/schemas/ConnectionSummary" }),
                400: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
                404: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
            },
        },
        delete: {
            tags: ["Connections"],
            summary: "Disconnect a named provider connection.",
            parameters: [serviceParameter],
            requestBody: {
                required: false,
                content: {
                    "application/json": {
                        schema: jsonSchema.object({
                            connectionName: jsonSchema.string({ description: "Named connection. Omit to use the provider's default connection." }),
                            revoke: {
                                type: "boolean",
                                default: false,
                                description: "Explicitly request OAuth revocation after deleting the local credential. Omitted or false only deletes the local connection.",
                            },
                        }),
                    },
                },
            },
            responses: {
                200: jsonResponse({
                    anyOf: [
                        { $ref: "#/components/schemas/ConnectionSummary" },
                        jsonSchema.object({
                            service: jsonSchema.string(),
                            configured: { const: false, type: "boolean" },
                            revoked: jsonSchema.stringEnum("What the disconnect did about revocation at the provider: done, failed, unsupported or skipped.", ["done", "failed", "unsupported", "skipped"]),
                        }, {
                            required: ["service", "configured", "revoked"],
                            description: "Disconnected provider summary.",
                        }),
                    ],
                }),
                404: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
            },
        },
    };
}
function createOAuthConfigPath() {
    return {
        put: {
            tags: ["OAuth"],
            summary: "Upsert local OAuth client configuration.",
            description: "Users provide their own OAuth app. requestedScopes replaces the default list. Omit it to use defaults; an empty array requests only required scopes. Required scopes are added automatically and unknown scopes are sent to the provider. Additional extra fields are declared by provider catalog auth metadata. For the same clientId, omitted clientSecret and omitted secretExtra keys retain saved secrets. Explicit empty secretExtra values clear optional secrets. Changing clientId requires new secrets.",
            parameters: [serviceParameter],
            requestBody: {
                required: true,
                content: {
                    "application/json": {
                        schema: { $ref: "#/components/schemas/OAuthClientConfigRequest" },
                    },
                },
            },
            responses: {
                200: jsonResponse({ $ref: "#/components/schemas/OAuthClientConfigSummary" }),
                400: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
                404: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
                409: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
            },
        },
        delete: {
            tags: ["OAuth"],
            summary: "Delete local OAuth client configuration.",
            parameters: [serviceParameter],
            responses: {
                200: jsonResponse(jsonSchema.object({
                    service: jsonSchema.string(),
                    configured: { const: false, type: "boolean" },
                }, {
                    required: ["service", "configured"],
                    description: "Deleted OAuth client config summary.",
                })),
                404: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
                409: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
            },
        },
    };
}
function createOAuthAuthorizationPath() {
    return {
        post: {
            tags: ["OAuth"],
            summary: "Start provider OAuth authorization.",
            description: "The console may provide an OAuth app through clientId/clientSecret and provider-declared extra fields when custom OAuth apps are allowed. Pending OAuth state requires encrypted storage.",
            requestBody: {
                required: true,
                content: {
                    "application/json": {
                        schema: jsonSchema.object({
                            service: jsonSchema.string({ description: "Provider service identifier." }),
                            connectionName: jsonSchema.string({ description: "Optional local connection name. Omit to use the provider's default connection." }),
                            clientId: jsonSchema.string({ description: "Optional OAuth app client id." }),
                            clientSecret: jsonSchema.string({ description: "Optional OAuth app client secret." }),
                            requestedScopes: jsonSchema.array(jsonSchema.string(), {
                                description: "OAuth request scopes replacing defaults. Required scopes are added automatically. Empty and unknown scopes are accepted.",
                            }),
                            redirectUri: jsonSchema.string({
                                description: "Optional redirect URI registered with the OAuth app instead of the runtime callback. Same rules as OAuthClientConfigRequest.redirectUri.",
                            }),
                            authorizationOptionIds: jsonSchema.array(jsonSchema.string(), {
                                description: "Optional provider authorization option ids selected for this authorization.",
                            }),
                            extra: {
                                type: "object",
                                additionalProperties: { type: "string" },
                                description: "Provider-declared non-secret OAuth client fields.",
                            },
                            secretExtra: {
                                type: "object",
                                additionalProperties: { type: "string" },
                                description: "Provider-declared secret OAuth client fields.",
                            },
                        }, {
                            required: ["service"],
                            description: "OAuth authorization creation request.",
                        }),
                    },
                },
            },
            responses: {
                200: jsonResponse(jsonSchema.object({
                    service: jsonSchema.string(),
                    authorizationUrl: jsonSchema.string(),
                    state: jsonSchema.string(),
                }, {
                    required: ["service", "authorizationUrl", "state"],
                    description: "OAuth authorization start response.",
                })),
                400: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
                404: jsonResponse({ $ref: "#/components/schemas/ErrorResponse" }),
            },
        },
    };
}
function createCustomMcpCollectionPath() {
    return {
        ...getOperation("Catalog", "List administrator-defined MCP services.", {
            type: "array",
            items: { $ref: "#/components/schemas/CustomMcpService" },
        }, undefined, { errorStatuses: [] }),
        post: {
            tags: ["Catalog"],
            summary: "Register a remote MCP service.",
            description: "Service identifiers default to the name-derived value, may be supplied at creation, and cannot be changed later. Names and service identifiers must be unique across built-in and custom providers. The endpoint and authentication layout are fixed; secrets use the existing connection APIs. OAuth discovers and registers a client unless manual configuration is supplied. No-auth services discover tools immediately.",
            requestBody: {
                required: true,
                content: { "application/json": { schema: z.toJSONSchema(customMcpCreateInput, { io: "input" }) } },
            },
            responses: {
                201: jsonResponse({ $ref: "#/components/schemas/CustomMcpService" }),
                400: jsonResponse(errorResponseSchema),
                409: jsonResponse(errorResponseSchema),
                502: jsonResponse(errorResponseSchema),
            },
        },
    };
}
function createCustomMcpItemPath() {
    return {
        parameters: [serviceParameter],
        ...getOperation("Catalog", "Get a custom MCP service and its saved tools.", {
            $ref: "#/components/schemas/CustomMcpService",
        }, undefined, { errorStatuses: [404] }),
        patch: {
            tags: ["Catalog"],
            summary: "Rename, enable or disable a custom MCP service.",
            requestBody: {
                required: true,
                content: { "application/json": { schema: z.toJSONSchema(customMcpUpdateInput, { io: "input" }) } },
            },
            responses: {
                200: jsonResponse({ $ref: "#/components/schemas/CustomMcpService" }),
                400: jsonResponse(errorResponseSchema),
                404: jsonResponse(errorResponseSchema),
                409: jsonResponse(errorResponseSchema),
            },
        },
        delete: {
            tags: ["Catalog"],
            summary: "Delete a custom MCP service after removing its connections.",
            responses: {
                200: jsonResponse(jsonSchema.object({ deleted: { type: "boolean", const: true } }, { required: ["deleted"] })),
                404: jsonResponse(errorResponseSchema),
                409: jsonResponse(errorResponseSchema),
            },
        },
    };
}
function createCustomMcpSyncPath() {
    return {
        parameters: [serviceParameter],
        post: {
            tags: ["Catalog"],
            summary: "Discover tools using the default MCP connection.",
            description: "Replaces the tool snapshot atomically. A failed discovery preserves the previous tools and records syncError. The provider's default connection is always used.",
            responses: {
                200: jsonResponse({ $ref: "#/components/schemas/CustomMcpService" }),
                400: jsonResponse(errorResponseSchema),
                404: jsonResponse(errorResponseSchema),
                409: jsonResponse(errorResponseSchema),
            },
        },
    };
}
function createMcpPath() {
    return {
        post: {
            tags: ["MCP"],
            summary: "Handle stateless MCP JSON-RPC POST requests.",
            description: "Stateless MCP endpoint exposing exactly five tools: list_apps, list_connections, search_actions, get_action_guide, and execute_action. Actions execute with the default connection or a named connection.",
            responses: {
                "200": {
                    description: "MCP JSON-RPC response.",
                    content: {
                        "application/json": {
                            schema: { type: "object", additionalProperties: true },
                        },
                    },
                },
            },
        },
    };
}
function getOperation(tag, summary, schema, parameters, options = {}) {
    const responses = { 200: jsonResponse(schema) };
    for (const status of options.errorStatuses ?? [404]) {
        responses[String(status)] = jsonResponse({ $ref: "#/components/schemas/ErrorResponse" });
    }
    return {
        get: {
            tags: [tag],
            summary,
            ...(options.description ? { description: options.description } : {}),
            ...(options.security ? { security: options.security } : {}),
            ...(parameters ? { parameters } : {}),
            responses,
        },
    };
}
function runtimeGetOperation(tag, summary, options) {
    const responses = {
        200: jsonResponse(runtimeSuccessSchema(options.data)),
    };
    for (const status of options.errorStatuses ?? []) {
        responses[String(status)] = jsonResponse(runtimeFailureSchema());
    }
    return {
        get: {
            tags: [tag],
            summary,
            description: options.description,
            parameters: options.parameters,
            ...(options.security ? { security: options.security } : {}),
            responses,
        },
    };
}
function queryParameter(name, description, schema = jsonSchema.string()) {
    return {
        name,
        in: "query",
        required: false,
        schema,
        description,
    };
}
function runtimeSuccessSchema(data, meta = { type: "object", additionalProperties: true }) {
    return jsonSchema.object({
        success: { const: true, type: "boolean" },
        message: { const: "OK", type: "string" },
        data,
        meta,
    }, {
        required: ["success", "message", "data", "meta"],
        description: "Runtime success envelope.",
    });
}
function runtimeFailureSchema(meta = { type: "object", additionalProperties: true }) {
    return jsonSchema.object({
        success: { const: false, type: "boolean" },
        message: jsonSchema.string({ description: "Human-readable error message." }),
        data: jsonSchema.unknown("Provider or validation error details."),
        errorCode: jsonSchema.string({ description: "Stable machine-readable error code." }),
        meta,
    }, {
        required: ["success", "message", "data", "errorCode", "meta"],
        description: "Runtime failure envelope.",
    });
}
function jsonResponse(schema, description = "JSON response.") {
    return {
        description,
        content: {
            "application/json": {
                schema,
            },
        },
    };
}

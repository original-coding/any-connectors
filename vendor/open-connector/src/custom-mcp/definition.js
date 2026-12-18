export function customMcpProvider(record) {
    const auth = providerAuth(record.auth);
    return {
        service: record.service,
        displayName: record.displayName,
        categories: ["Developer Tools"],
        authTypes: [auth.type],
        auth: [auth],
        actions: record.enabled ? record.actions : [],
    };
}
function providerAuth(auth) {
    switch (auth.type) {
        case "none":
            return { type: "no_auth" };
        case "oauth2":
            return auth.definition;
        case "headers":
            return {
                type: "custom_credential",
                fields: auth.headers.map((header) => ({
                    key: header.name,
                    label: header.name,
                    inputType: "password",
                    required: true,
                    secret: true,
                    description: header.prefix ? `Sent with the prefix ${JSON.stringify(header.prefix)}.` : undefined,
                })),
            };
    }
}
export const DEFAULT_MCP_OAUTH_CLIENT_NAME = "OOMOL Connect";
/** Read the client name and the optional public HTTPS links shown on authorization consent screens. */
export function readMcpOAuthClientMetadata(settings) {
    return {
        clientName: settings.clientName?.trim() || DEFAULT_MCP_OAUTH_CLIENT_NAME,
        logoUri: readHttpsUrl(settings.logoUri, "OOMOL_CONNECT_CUSTOM_MCP_CLIENT_LOGO_URI"),
        clientUri: readHttpsUrl(settings.clientUri, "OOMOL_CONNECT_CUSTOM_MCP_CLIENT_URI"),
    };
}
function readHttpsUrl(value, name) {
    const trimmed = value?.trim();
    if (!trimmed)
        return undefined;
    if (!URL.canParse(trimmed) || new URL(trimmed).protocol !== "https:")
        throw new Error(`${name} must be an https URL.`);
    return trimmed;
}
/** Display names share one namespace with built-in providers. */
export function customMcpNameKey(name) {
    return name.trim().normalize("NFKC").toLowerCase();
}
/** Suggest a readable service identifier from the display name. */
export function suggestMcpService(name) {
    return name
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "");
}

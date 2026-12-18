/** Describe the inputs accepted by the existing connection and OAuth-client APIs. */
export function describeProviderAuth(auth, labels) {
    switch (auth.type) {
        case "no_auth":
            return { type: "no_auth" };
        case "api_key":
            return { type: "api_key", fields: apiKeyCredentialFields(auth, labels) };
        case "custom_credential":
            return { type: "custom_credential", label: auth.label, description: auth.description, fields: auth.fields };
        case "oauth2":
            return {
                type: "oauth2",
                clientFields: oauthClientFields(auth, labels),
                clientSetup: auth.clientSetup,
                scopes: auth.scopes,
                supportsScopeSelection: auth.authorizationRequestFields?.scope !== false,
                requiredScopes: auth.requiredScopes,
                authorizationOptions: describeOAuthAuthorizationOptions(auth),
            };
    }
}
function describeOAuthAuthorizationOptions(auth) {
    const defaults = new Set(auth.scopes);
    const required = new Set(auth.requiredScopes);
    // Only curated options become controls; request scopes are not a UI catalog.
    return auth.authorizationOptions?.map((option) => ({
        ...option,
        required: required.has(option.id),
        defaultSelected: defaults.has(option.id),
    }));
}
/** The key itself plus the provider's extra fields, in the shape credential forms and validation share. */
export function apiKeyCredentialFields(auth, labels) {
    return [
        {
            key: "apiKey",
            label: auth.label ?? labels?.apiKey ?? "API key",
            inputType: "password",
            required: true,
            secret: true,
            placeholder: auth.placeholder,
            description: auth.description,
        },
        ...(auth.extraFields ?? []),
    ];
}
/** Client configuration fields in the same shape as provider-declared credential fields. */
export function oauthClientFields(auth, labels) {
    const fields = [
        { key: "clientId", label: labels?.clientId ?? "Client ID", inputType: "text", required: true, secret: false },
        {
            key: "clientSecret",
            label: labels?.clientSecret ?? "Client secret",
            inputType: "password",
            required: auth.tokenEndpointAuthMethod !== "none",
            secret: true,
        },
    ];
    return fields.concat((auth.clientConfigFields ?? []).map((field) => ({ ...field, location: field.location ?? "extra" })));
}

import { Hono } from "hono";
import { optionalString } from "../../core/cast.js";
import { withClientLock } from "../oauth/client-lock.js";
import { isValidRedirectUri } from "../oauth/client-metadata.js";
import { supportedScopes } from "../oauth/config.js";
import { hashToken, randomToken } from "../oauth/jwks.js";
import { jsonError, readJsonBody } from "./http-utils.js";
const clientRequestMaxBytes = 64 * 1024;
export function toClientSummary(record) {
    return {
        clientId: record.clientId,
        clientName: record.clientName,
        registrationType: record.registrationType,
        redirectUris: record.redirectUris,
        scopes: record.scopes,
        tokenEndpointAuthMethod: record.tokenEndpointAuthMethod,
        hasSecret: record.clientSecretHash !== undefined,
        metadataDocumentUrl: record.metadataDocumentUrl,
        createdAt: record.createdAt,
        rotatedAt: record.rotatedAt,
    };
}
export function createOAuthClientRoutes({ clients, codes, tokens, runtimeTokens }) {
    const app = new Hono();
    app.get("/oauth-clients", async (context) => context.json((await clients.list()).map(toClientSummary)));
    app.post("/oauth-clients", async (context) => {
        const body = await readJsonBody(context, clientRequestMaxBytes);
        let input;
        try {
            input = readClientInput(body, true);
        }
        catch (error) {
            return jsonError(context, 400, "invalid_input", error instanceof Error ? error.message : "Invalid client input.");
        }
        const clientSecret = input.tokenEndpointAuthMethod === "none" ? undefined : randomToken(32);
        const record = {
            clientId: `mcp_${crypto.randomUUID()}`,
            clientName: input.clientName ?? "",
            registrationType: "manual",
            redirectUris: input.redirectUris ?? [],
            scopes: input.scopes ?? [...supportedScopes],
            tokenEndpointAuthMethod: input.tokenEndpointAuthMethod ?? "client_secret_basic",
            clientSecretHash: clientSecret === undefined ? undefined : hashToken(clientSecret),
            createdAt: new Date().toISOString(),
        };
        await clients.add(record);
        return context.json({ client: toClientSummary(record), clientSecret }, 201);
    });
    app.put("/oauth-clients/:clientId", async (context) => {
        const existing = await clients.get(context.req.param("clientId"));
        if (!existing) {
            return jsonError(context, 404, "oauth_client_not_found", `OAuth client not found: ${context.req.param("clientId")}`);
        }
        const body = await readJsonBody(context, clientRequestMaxBytes);
        let input;
        try {
            input = readClientInput(body, false);
        }
        catch (error) {
            return jsonError(context, 400, "invalid_input", error instanceof Error ? error.message : "Invalid client input.");
        }
        const updated = {
            ...existing,
            clientName: input.clientName ?? existing.clientName,
            redirectUris: input.redirectUris ?? existing.redirectUris,
            scopes: input.scopes ?? existing.scopes,
        };
        await clients.update(updated);
        return context.json(toClientSummary(updated));
    });
    app.post("/oauth-clients/:clientId/rotate-secret", async (context) => {
        const existing = await clients.get(context.req.param("clientId"));
        if (!existing) {
            return jsonError(context, 404, "oauth_client_not_found", `OAuth client not found: ${context.req.param("clientId")}`);
        }
        if (existing.tokenEndpointAuthMethod === "none") {
            return jsonError(context, 400, "invalid_input", "A public client has no secret to rotate.");
        }
        const clientSecret = randomToken(32);
        await clients.update({
            ...existing,
            clientSecretHash: hashToken(clientSecret),
            rotatedAt: new Date().toISOString(),
        });
        return context.json({ clientSecret });
    });
    app.delete("/oauth-clients/:clientId", async (context) => {
        const clientId = context.req.param("clientId");
        // Serialize with consent approval: the approve path validates the client
        // outside this lock, so deletion must not interleave between that check
        // and its code insert, or an orphan code could outlive the client.
        return withClientLock(clientId, async () => {
            const existing = await clients.get(clientId);
            if (!existing) {
                return jsonError(context, 404, "oauth_client_not_found", `OAuth client not found: ${clientId}`);
            }
            // Revoking every token anchored to this client's grants is the point of
            // deletion: a removed client must not keep working access tokens.
            const runtimeTokenIds = new Set((await tokens.listByClient(clientId)).map((record) => record.runtimeTokenId));
            // Pending authorization codes mint their backing runtime grant at consent
            // time, before redemption — revoke those grants too, or a re-registered
            // client could redeem a still-valid code without renewed consent.
            for (const code of await codes.listByClient(clientId)) {
                runtimeTokenIds.add(code.runtimeTokenId);
            }
            for (const runtimeTokenId of runtimeTokenIds) {
                await tokens.revokeByGrant(clientId, runtimeTokenId);
                await runtimeTokens.revokeToken(runtimeTokenId);
            }
            await codes.deleteByClient(clientId);
            await clients.delete(clientId);
            return context.json({ id: clientId, deleted: true });
        });
    });
    return app;
}
function readClientInput(body, requireAll) {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        throw new Error("A JSON object body is required.");
    }
    const record = body;
    const clientName = optionalString(record.clientName);
    if (requireAll && !clientName) {
        throw new Error("clientName is required.");
    }
    let redirectUris;
    if (record.redirectUris !== undefined) {
        if (!Array.isArray(record.redirectUris) || record.redirectUris.some((uri) => typeof uri !== "string")) {
            throw new Error("redirectUris must be an array of absolute URIs.");
        }
        redirectUris = record.redirectUris;
        if (redirectUris.length === 0) {
            throw new Error("redirectUris must not be empty.");
        }
        const invalid = redirectUris.find((uri) => !isValidRedirectUri(uri));
        if (invalid !== undefined) {
            throw new Error(`redirect_uri is not acceptable: ${invalid}`);
        }
    }
    else if (requireAll) {
        throw new Error("redirectUris is required.");
    }
    let scopes;
    if (record.scopes !== undefined) {
        if (!Array.isArray(record.scopes) || record.scopes.some((scope) => typeof scope !== "string")) {
            throw new Error("scopes must be an array of strings.");
        }
        scopes = record.scopes;
        const unsupported = scopes.find((scope) => !supportedScopes.includes(scope));
        if (unsupported !== undefined) {
            throw new Error(`Unsupported scope: ${unsupported}. Supported scopes: ${supportedScopes.join(" ")}.`);
        }
    }
    let tokenEndpointAuthMethod;
    if (record.tokenEndpointAuthMethod !== undefined) {
        if (record.tokenEndpointAuthMethod !== "none" &&
            record.tokenEndpointAuthMethod !== "client_secret_basic" &&
            record.tokenEndpointAuthMethod !== "client_secret_post") {
            throw new Error("tokenEndpointAuthMethod must be none, client_secret_basic, or client_secret_post.");
        }
        tokenEndpointAuthMethod = record.tokenEndpointAuthMethod;
    }
    else if (requireAll) {
        tokenEndpointAuthMethod = "client_secret_basic";
    }
    return { clientName, redirectUris, scopes, tokenEndpointAuthMethod };
}

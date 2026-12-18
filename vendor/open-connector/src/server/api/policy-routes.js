import { Hono } from "hono";
import { optionalString } from "../../core/cast.js";
import { isScope, scopeMessage } from "../../core/scope.js";
import { summarizeRuntimeToken } from "../storage/runtime-token-service.js";
import { jsonError, readJsonBody } from "./http-utils.js";
import { policyRequestMaxBytes, readRuntimePolicyRules, readTokenPolicy } from "./policy-input.js";
/** Runtime token management and runtime policy administration routes. */
export function createPolicyRoutes({ runtimeTokens, runtimePolicyStore, deploymentPolicyRules, getPolicySnapshot, }) {
    const app = new Hono();
    app.get("/runtime-tokens", async (context) => context.json(await runtimeTokens.listTokens()));
    app.post("/runtime-tokens", async (context) => {
        const body = await readJsonBody(context, policyRequestMaxBytes);
        const name = optionalString(body.name);
        if (!name) {
            return jsonError(context, 400, "invalid_input", "name is required.");
        }
        const scope = body.scope;
        if (scope !== undefined && !isScope(scope)) {
            return jsonError(context, 400, "invalid_input", scopeMessage);
        }
        const allowConnect = body.allowConnect;
        if (allowConnect !== undefined && typeof allowConnect !== "boolean") {
            return jsonError(context, 400, "invalid_input", "allowConnect must be a boolean.");
        }
        if (allowConnect && scope === undefined) {
            return jsonError(context, 400, "invalid_input", "allowConnect requires a scope.");
        }
        const created = await runtimeTokens.createToken(name, readTokenPolicy(body, true), { scope, allowConnect });
        return context.json({
            token: created.token,
            record: summarizeRuntimeToken(created.record),
        });
    });
    app.put("/runtime-tokens/:id", async (context) => {
        const id = context.req.param("id");
        const body = await readJsonBody(context, policyRequestMaxBytes);
        if (body.scope !== undefined || body.allowConnect !== undefined) {
            return jsonError(context, 400, "invalid_input", "A runtime token's scope and allowConnect cannot be changed; create a new token.");
        }
        const token = await runtimeTokens.updateTokenPolicy(id, readTokenPolicy(body));
        return token
            ? context.json(token)
            : jsonError(context, 404, "runtime_token_not_found", `Runtime token not found: ${id}.`);
    });
    app.delete("/runtime-tokens/:id", async (context) => {
        const id = context.req.param("id");
        if (!(await runtimeTokens.revokeToken(id))) {
            return jsonError(context, 404, "runtime_token_not_found", `Runtime token not found: ${id}.`);
        }
        return context.json({ id, revoked: true });
    });
    app.get("/runtime-policy", async (context) => context.json((await getPolicySnapshot(context)).state));
    app.put("/runtime-policy", async (context) => {
        const body = await readJsonBody(context, policyRequestMaxBytes);
        const rules = readRuntimePolicyRules(body);
        const updatedAt = new Date().toISOString();
        await runtimePolicyStore.set({ rules, updatedAt });
        return context.json({
            deployment: deploymentPolicyRules,
            runtime: rules,
            updatedAt,
        });
    });
    return app;
}

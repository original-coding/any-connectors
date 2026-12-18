/**
 * Immutable policy view shared by every policy consumer in one request.
 */
export class ActionPolicySnapshot {
    state;
    layers;
    proxyLayers;
    tokenProxyRules;
    tokenTriggerRules;
    allowedConnections;
    /** The only scope this request may read; every request without a scoped token sees only unscoped connections. */
    within;
    constructor(deployment, runtime, token, updatedAt) {
        this.within = { scope: token?.scope };
        const deploymentRules = immutablePolicyRules(deployment);
        const runtimeRules = immutablePolicyRules(runtime);
        this.state = Object.freeze({ deployment: deploymentRules, runtime: runtimeRules, updatedAt });
        this.proxyLayers = [compileLayer("deployment", deploymentRules), compileLayer("runtime", runtimeRules)];
        this.layers = [...this.proxyLayers];
        this.allowedConnections = Object.freeze([...(token?.allowedConnections ?? [])]);
        if (token) {
            const tokenRules = immutablePolicyRules({
                allowedActions: token.allowedActions,
                blockedActions: token.blockedActions,
                allowedProxies: token.allowedProxies,
                blockedProxies: [],
            });
            const tokenLayer = compileLayer("token", tokenRules);
            this.layers.push(tokenLayer);
            this.tokenProxyRules = tokenLayer.allowedProxies;
            this.tokenTriggerRules = (token.allowedTriggers ?? []).map(compileActionRule);
        }
    }
    evaluate(action) {
        for (const layer of this.layers) {
            const blocked = layer.blockedActions.find((rule) => rule.matches(action.id));
            if (blocked) {
                return {
                    allowed: false,
                    code: "action_blocked",
                    message: `${action.id} is blocked by the local action policy.`,
                    checks: [{ source: layer.source, outcome: "block_match", rule: blocked.pattern }],
                };
            }
        }
        const checks = [];
        for (const layer of this.layers) {
            if (layer.allowedActions.length === 0) {
                continue;
            }
            const allowed = layer.allowedActions.find((rule) => rule.matches(action.id));
            if (!allowed) {
                return {
                    allowed: false,
                    code: "action_not_allowed",
                    message: `${action.id} is not included in the local action allowlist.`,
                    checks: [...checks, { source: layer.source, outcome: "allow_miss" }],
                };
            }
            checks.push({ source: layer.source, outcome: "allow_match", rule: allowed.pattern });
        }
        return { allowed: true, checks };
    }
    evaluateProxy(service) {
        for (const layer of this.proxyLayers) {
            const blocked = layer.blockedProxies.find((rule) => rule.matches(service));
            if (blocked) {
                return {
                    allowed: false,
                    code: "proxy_blocked",
                    message: `${service} proxy is blocked by the local proxy policy.`,
                    checks: [{ source: layer.source, outcome: "block_match", rule: blocked.pattern }],
                };
            }
        }
        const checks = [];
        for (const layer of this.proxyLayers) {
            if (layer.allowedProxies.length === 0) {
                continue;
            }
            const allowed = layer.allowedProxies.find((rule) => rule.matches(service));
            if (!allowed) {
                return {
                    allowed: false,
                    code: "proxy_not_allowed",
                    message: `${service} proxy is not included in the local proxy allowlist.`,
                    checks: [...checks, { source: layer.source, outcome: "allow_miss" }],
                };
            }
            checks.push({ source: layer.source, outcome: "allow_match", rule: allowed.pattern });
        }
        if (this.tokenProxyRules) {
            const allowed = this.tokenProxyRules.find((rule) => rule.matches(service));
            if (!allowed) {
                return {
                    allowed: false,
                    code: "proxy_not_allowed",
                    message: `${service} proxy is not granted to this runtime token.`,
                    checks: [...checks, { source: "token", outcome: "allow_miss" }],
                };
            }
            checks.push({ source: "token", outcome: "allow_match", rule: allowed.pattern });
        }
        return { allowed: true, checks };
    }
    evaluateTrigger(id) {
        const checks = [];
        for (const layer of this.proxyLayers) {
            const blocked = layer.blockedTriggers.find((rule) => rule.matches(id));
            if (blocked)
                return {
                    allowed: false,
                    code: "trigger_blocked",
                    message: `${id} is blocked by the Trigger policy.`,
                    checks: [{ source: layer.source, outcome: "block_match", rule: blocked.pattern }],
                };
        }
        for (const layer of this.proxyLayers) {
            const allowed = layer.allowedTriggers;
            if (allowed.length === 0)
                continue;
            const match = allowed.find((rule) => rule.matches(id));
            if (!match)
                return {
                    allowed: false,
                    code: "trigger_not_allowed",
                    message: `${id} is not included in the Trigger allowlist.`,
                    checks: [...checks, { source: layer.source, outcome: "allow_miss" }],
                };
            checks.push({ source: layer.source, outcome: "allow_match", rule: match.pattern });
        }
        if (this.tokenTriggerRules) {
            const match = this.tokenTriggerRules.find((rule) => rule.matches(id));
            if (!match)
                return {
                    allowed: false,
                    code: "trigger_not_allowed",
                    message: `${id} is not granted to this runtime token.`,
                    checks: [...checks, { source: "token", outcome: "allow_miss" }],
                };
            checks.push({ source: "token", outcome: "allow_match", rule: match.pattern });
        }
        return { allowed: true, checks };
    }
    /** Scope isolation sits before the allowlist and cannot be widened by it. */
    evaluateConnection(connection) {
        const connectionId = connection?.id;
        if (connection && connection.scope !== this.within.scope)
            return {
                allowed: false,
                code: "connection_not_allowed",
                message: "The selected connection is not granted to this runtime token.",
                checks: [{ source: "token", outcome: "allow_miss" }],
            };
        if (this.allowedConnections.length === 0) {
            return { allowed: true, checks: [] };
        }
        if (connectionId && this.allowedConnections.includes(connectionId)) {
            return {
                allowed: true,
                checks: [{ source: "token", outcome: "allow_match", rule: connectionId }],
            };
        }
        return {
            allowed: false,
            code: "connection_not_allowed",
            message: connectionId
                ? `${connectionId} connection is not granted to this runtime token.`
                : "The selected connection is not granted to this runtime token.",
            checks: [{ source: "token", outcome: "allow_miss" }],
        };
    }
}
/**
 * Deployment execution policy used to construct request-scoped policy snapshots.
 */
export class ActionPolicyService {
    rules;
    constructor(config = {}) {
        this.rules = policyRules(config);
    }
    createSnapshot(runtime = emptyPolicyRules(), token, updatedAt) {
        return new ActionPolicySnapshot(this.rules, runtime, token, updatedAt);
    }
}
export function emptyPolicyRules() {
    return {
        allowedActions: [],
        blockedActions: [],
        allowedProxies: [],
        blockedProxies: [],
        allowedTriggers: [],
        blockedTriggers: [],
    };
}
export function parseActionPolicyList(value) {
    return (value ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
}
function policyRules(config) {
    return immutablePolicyRules({
        allowedActions: config.allowedActions ?? [],
        blockedActions: config.blockedActions ?? [],
        allowedProxies: config.allowedProxies ?? [],
        blockedProxies: config.blockedProxies ?? [],
        allowedTriggers: config.allowedTriggers ?? [],
        blockedTriggers: config.blockedTriggers ?? [],
    });
}
function immutablePolicyRules(rules) {
    const immutable = {
        allowedActions: [...rules.allowedActions],
        blockedActions: [...rules.blockedActions],
        allowedProxies: [...rules.allowedProxies],
        blockedProxies: [...rules.blockedProxies],
        allowedTriggers: [...(rules.allowedTriggers ?? [])],
        blockedTriggers: [...(rules.blockedTriggers ?? [])],
    };
    Object.freeze(immutable.allowedActions);
    Object.freeze(immutable.blockedActions);
    Object.freeze(immutable.allowedProxies);
    Object.freeze(immutable.blockedProxies);
    Object.freeze(immutable.allowedTriggers);
    Object.freeze(immutable.blockedTriggers);
    return Object.freeze(immutable);
}
function compileLayer(source, rules) {
    return {
        source,
        allowedActions: rules.allowedActions.map(compileActionRule),
        blockedActions: rules.blockedActions.map(compileActionRule),
        allowedProxies: rules.allowedProxies.map(compileProxyRule),
        blockedProxies: rules.blockedProxies.map(compileProxyRule),
        allowedTriggers: (rules.allowedTriggers ?? []).map(compileActionRule),
        blockedTriggers: (rules.blockedTriggers ?? []).map(compileActionRule),
    };
}
function compileActionRule(pattern) {
    if (pattern === "*") {
        return { pattern, matches: () => true };
    }
    if (pattern.endsWith(".*")) {
        const prefix = pattern.slice(0, -1);
        return { pattern, matches: (actionId) => actionId.startsWith(prefix) };
    }
    return { pattern, matches: (actionId) => actionId === pattern };
}
function compileProxyRule(pattern) {
    return { pattern, matches: pattern === "*" ? () => true : (service) => service === pattern };
}

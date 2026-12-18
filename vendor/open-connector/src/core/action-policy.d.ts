import type { ScopeFilter } from "./scope.ts";
import type { ActionDefinition } from "./types.ts";
export type PolicySource = "deployment" | "runtime" | "token";
export type PolicyErrorCode = "action_not_allowed" | "action_blocked" | "proxy_not_allowed" | "proxy_blocked" | "connection_not_allowed" | "trigger_not_allowed" | "trigger_blocked";
export interface PolicyCheck {
    source: PolicySource;
    outcome: "allow_match" | "block_match" | "allow_miss";
    rule?: string;
}
export type ActionPolicyDecision = {
    allowed: true;
    checks: PolicyCheck[];
} | {
    allowed: false;
    code: PolicyErrorCode;
    message: string;
    checks: PolicyCheck[];
};
export interface PolicyRules {
    allowedActions: string[];
    blockedActions: string[];
    allowedProxies: string[];
    blockedProxies: string[];
    allowedTriggers?: string[];
    blockedTriggers?: string[];
}
/** The connection facts a grant is checked against. */
export interface ConnectionGrantTarget {
    id?: string;
    /** Isolation scope stored with the connection; absent for an unscoped connection. */
    scope?: string;
}
export interface TokenPolicy {
    allowedActions: string[];
    blockedActions: string[];
    allowedProxies: string[];
    allowedConnections?: string[];
    allowedTriggers?: string[];
    /** Set from the stored runtime token, never from a request. Ignored when a token policy is updated. */
    scope?: string;
}
export interface RuntimePolicyState {
    deployment: PolicyRules;
    runtime: PolicyRules;
    updatedAt?: string;
}
export interface ActionPolicyConfig {
    allowedActions?: string[];
    blockedActions?: string[];
    allowedProxies?: string[];
    blockedProxies?: string[];
    allowedTriggers?: string[];
    blockedTriggers?: string[];
}
/**
 * Immutable policy view shared by every policy consumer in one request.
 */
export declare class ActionPolicySnapshot {
    readonly state: RuntimePolicyState;
    private readonly layers;
    private readonly proxyLayers;
    private readonly tokenProxyRules?;
    private readonly tokenTriggerRules?;
    private readonly allowedConnections;
    /** The only scope this request may read; every request without a scoped token sees only unscoped connections. */
    readonly within: ScopeFilter;
    constructor(deployment: PolicyRules, runtime: PolicyRules, token?: TokenPolicy, updatedAt?: string);
    evaluate(action: Pick<ActionDefinition, "id">): ActionPolicyDecision;
    evaluateProxy(service: string): ActionPolicyDecision;
    evaluateTrigger(id: string): ActionPolicyDecision;
    /** Scope isolation sits before the allowlist and cannot be widened by it. */
    evaluateConnection(connection?: ConnectionGrantTarget): ActionPolicyDecision;
}
/**
 * Deployment execution policy used to construct request-scoped policy snapshots.
 */
export declare class ActionPolicyService {
    readonly rules: PolicyRules;
    constructor(config?: ActionPolicyConfig);
    createSnapshot(runtime?: PolicyRules, token?: TokenPolicy, updatedAt?: string): ActionPolicySnapshot;
}
export declare function emptyPolicyRules(): PolicyRules;
export declare function parseActionPolicyList(value: string | undefined): string[];

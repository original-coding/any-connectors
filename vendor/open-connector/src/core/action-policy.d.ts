import type { ActionDefinition } from "./types.ts";
export interface PolicyCheck {
    source: string;
    outcome: string;
    rule?: string;
}
export type ActionPolicyDecision = {
    allowed: true;
    checks: PolicyCheck[];
} | {
    allowed: false;
    code: string;
    message: string;
    checks: PolicyCheck[];
};
/** The minimal runtime has no policy governance: every action and connection is allowed. */
export declare class ActionPolicySnapshot {
    evaluate(action: Pick<ActionDefinition, "id">): ActionPolicyDecision;
    evaluateConnection(connection?: unknown): ActionPolicyDecision;
}
export declare class ActionPolicyService {
    createSnapshot(): ActionPolicySnapshot;
}
export declare function emptyPolicyRules(): Record<string, never>;

/**
 * The minimal runtime has no policy governance (no runtime policy, scopes,
 * token grants, proxies or triggers): every catalog action and the single
 * default connection are allowed. The snapshot shape is kept as an internal
 * execution boundary so callers do not branch on its absence.
 */
export class ActionPolicySnapshot {
    evaluate(_action) {
        return { allowed: true, checks: [] };
    }
    evaluateConnection(_connection) {
        return { allowed: true, checks: [] };
    }
}
export class ActionPolicyService {
    createSnapshot() {
        return new ActionPolicySnapshot();
    }
}
export function emptyPolicyRules() {
    return {};
}

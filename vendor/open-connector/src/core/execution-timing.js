import { AsyncLocalStorage } from "node:async_hooks";
const scopes = new AsyncLocalStorage();
/** Nested runners share the request's clock and correlation ID. */
export function withExecutionTimings(work) {
    if (scopes.getStore())
        return work();
    return scopes.run({ requestId: crypto.randomUUID(), startedAt: performance.now(), phases: {} }, work);
}
/** Snapshot completed phases without allowing later work to mutate a log entry. */
export function getExecutionTimings() {
    const scope = scopes.getStore();
    return scope
        ? { requestId: scope.requestId, totalMs: performance.now() - scope.startedAt, phases: { ...scope.phases } }
        : undefined;
}
export async function measureExecutionPhase(phase, work) {
    const scope = scopes.getStore();
    if (!scope)
        return work();
    const startedAt = performance.now();
    try {
        return await work();
    }
    finally {
        scope.phases[phase] = (scope.phases[phase] ?? 0) + performance.now() - startedAt;
    }
}
export function measureExecutionPhaseSync(phase, work) {
    const scope = scopes.getStore();
    if (!scope)
        return work();
    const startedAt = performance.now();
    try {
        return work();
    }
    finally {
        scope.phases[phase] = (scope.phases[phase] ?? 0) + performance.now() - startedAt;
    }
}

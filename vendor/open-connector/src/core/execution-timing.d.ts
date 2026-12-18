type ExecutionPhase = "authMs" | "policyMs" | "schemaMs" | "credentialMs" | "oauthRefreshMs" | "saasDiscoveryMs" | "executorLoadMs" | "providerMs" | "auditMs";
/** Elapsed work in one request or direct invocation; nested phases may overlap. */
export interface ExecutionTimings {
    requestId: string;
    totalMs: number;
    phases: Partial<Record<ExecutionPhase, number>>;
}
/** Nested runners share the request's clock and correlation ID. */
export declare function withExecutionTimings<T>(work: () => T): T;
/** Snapshot completed phases without allowing later work to mutate a log entry. */
export declare function getExecutionTimings(): ExecutionTimings | undefined;
export declare function measureExecutionPhase<T>(phase: ExecutionPhase, work: () => Promise<T>): Promise<T>;
export declare function measureExecutionPhaseSync<T>(phase: ExecutionPhase, work: () => T): T;
export {};

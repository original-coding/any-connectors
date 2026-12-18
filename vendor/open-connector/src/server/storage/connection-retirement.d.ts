import type { RequestStatement } from "./connection-request-store.ts";
/** SQL predicate for the one durable retirement fence shared by OAuth publication paths. */
export declare function retirementMatches(service: string, connectionName: string, generation: string): RequestStatement;
/** Keeps retirement and publication in the same lock order, including on PostgreSQL. */
export declare function lockRetirement(service: string, connectionName: string, generation: string): RequestStatement;
/** A retired name's row is never removed, including when no credential was ever published. */
export declare function initializeRetirement(service: string, connectionName: string, generation: string): RequestStatement;

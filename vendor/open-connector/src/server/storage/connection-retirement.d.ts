import type { RequestStatement } from "./request-transaction.ts";
export declare function retirementMatches(service: string, connectionName: string, generation: string): RequestStatement;
export declare function lockRetirement(service: string, connectionName: string, generation: string): RequestStatement;
export declare function initializeRetirement(service: string, connectionName: string, generation: string): RequestStatement;

import type { RequestStatement } from "./request-transaction.ts";
export declare function retirementMatches(service: string, generation: string): RequestStatement;
export declare function lockRetirement(service: string, generation: string): RequestStatement;
export declare function initializeRetirement(service: string, generation: string): RequestStatement;

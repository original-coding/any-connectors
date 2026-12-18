import type { QueryValue } from "../core/request.ts";
import type { ProviderFetch } from "./provider-runtime.ts";
import { ProviderRequestError } from "./provider-runtime.ts";
export type ProviderRequestPhase = "validate" | "execute";
interface JsonRequestOptions {
    providerName: string;
    baseUrl: string;
    path: string;
    fetcher: ProviderFetch;
    signal?: AbortSignal;
    method?: string;
    headers?: Record<string, string>;
    query?: Record<string, QueryValue>;
    body?: unknown;
    phase?: ProviderRequestPhase;
    readError?: (response: Response, phase: ProviderRequestPhase, signal?: AbortSignal) => Promise<ProviderRequestError>;
}
export declare function requestJson(input: JsonRequestOptions): Promise<unknown>;
export declare function objectPayload(payload: unknown, fieldName: string): Record<string, unknown>;
export declare function arrayPayload(payload: unknown, fieldName: string): unknown[];
export declare function firstString(input: Record<string, unknown> | undefined, keys: string[]): string | undefined;
export declare function definedBody(input: Record<string, unknown>): Record<string, unknown>;
export declare function createJsonRequestError(providerName: string, status: number, payload: unknown, phase: ProviderRequestPhase): ProviderRequestError;
export {};

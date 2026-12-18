import type { ExecutionResult } from "../../core/types.ts";
/** Most JSON Pointers one execution request may list in `redactInputPaths`. */
export declare const maxRedactInputPaths = 64;
export type RedactInputPathsResult = {
    ok: true;
    paths: string[] | undefined;
} | {
    ok: false;
    message: string;
};
/**
 * What a run log summary hides beyond the built-in patterns: the input paths a
 * caller named, and every string found under them, which no summarized string
 * may contain.
 */
interface RunLogSummaryOptions {
    redactPaths?: RedactedPathNode;
    redactValues?: readonly string[];
}
/** Summary options for one run log entry, resolved from the caller's `redactInputPaths`. */
export interface RunLogRedaction {
    input: RunLogSummaryOptions;
    output: RunLogSummaryOptions;
}
interface RedactedPathNode {
    redacted: boolean;
    children: Map<string, RedactedPathNode>;
}
/**
 * Read the optional `redactInputPaths` of an execution request: RFC 6901 JSON
 * Pointers into the action input whose values the run log must hide.
 */
export declare function readRedactInputPaths(value: unknown): RedactInputPathsResult;
/**
 * Resolve caller-named JSON Pointers against the action input. A pointer that
 * matches nothing is ignored; one that names an object or array hides all of it.
 * The output summary hides the strings found under the paths, not the paths.
 */
export declare function createRunLogRedaction(input: unknown, pointers: readonly string[] | undefined): RunLogRedaction;
/** Return a bounded, redacted value suitable for run audit storage. */
export declare function summarizeForRunLog(value: unknown, options?: RunLogSummaryOptions): unknown;
export declare function safeRunLogError(error: ExecutionResult["error"]): {
    errorCode?: string;
    errorMessage?: string;
};
export {};

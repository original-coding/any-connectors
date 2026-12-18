/** Scope values: an opaque isolation label the runtime never interprets. */
export declare const scopePattern: RegExp;
export declare const scopeMessage: string;
/**
 * An opaque isolation label. The runtime never interprets it: a host maps its own tenant, workspace or environment
 * onto a scope, and a runtime token only ever sees connections and run logs that carry the same scope.
 */
export declare function isScope(value: unknown): value is string;
/** Restricts a lookup to one scope; `scope: undefined` means unscoped connections only. Omit it for every scope. */
export interface ScopeFilter {
    scope: string | undefined;
}

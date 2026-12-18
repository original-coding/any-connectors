/** Stop a caller's wait without cancelling shared work; optionally handle its late result. */
export declare function waitForSignal<T>(pending: Promise<T>, signal: AbortSignal | undefined, onLate?: (value: T) => void): Promise<T>;

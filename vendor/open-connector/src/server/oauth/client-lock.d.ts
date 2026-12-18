/**
 * Run `fn` while holding the lock for `clientId`. Concurrent callers for the
 * same client queue behind each other in arrival order; different clients are
 * independent and never block each other.
 */
export declare function withClientLock<T>(clientId: string, fn: () => Promise<T>): Promise<T>;

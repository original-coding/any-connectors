/**
 * Error with a stable code suitable for HTTP responses.
 */
export declare class ConnectionError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}

/**
 * Error with a stable code suitable for HTTP responses.
 */
export class ConnectionError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}

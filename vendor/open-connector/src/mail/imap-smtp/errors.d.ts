export type MailProtocolErrorKind = "auth" | "folder_not_found" | "uid_not_found" | "uid_validity_mismatch" | "timeout" | "network" | "blocked_host" | "provider";
export declare class MailProtocolError extends Error {
    readonly kind: MailProtocolErrorKind;
    constructor(kind: MailProtocolErrorKind, message: string);
}

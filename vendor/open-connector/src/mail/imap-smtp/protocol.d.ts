import type { GuardedFetchDnsLookup } from "../../core/guarded-fetch.ts";
import type { Socket, TcpNetConnectOpts } from "node:net";
export interface MailCredential {
    email: string;
    authorizationCode: string;
    imapHost: string;
    smtpHost: string;
    /**
     * Submission port, when the mailbox does not offer implicit TLS on 465.
     * Providers with a hardcoded host leave it unset and keep 465.
     */
    smtpPort?: number;
    /** Use implicit TLS on a non-standard submission port. */
    smtpSecure?: boolean;
}
export interface MailProtocolConfig {
    displayName: string;
    attachmentFallbackPrefix: string;
    /**
     * Screen the resolved IP addresses of the mailbox hosts before connecting.
     *
     * Providers whose hosts are hardcoded do not need this: their hostnames are
     * part of the integration. It is meant for providers whose hosts come from
     * user input, where a save-time hostname check alone can be defeated by a DNS
     * record that only points at an internal address once the connection is made.
     */
    enforceHostNetworkPolicy?: boolean;
}
export interface MailSendInput {
    to: string[];
    cc?: string[];
    bcc?: string[];
    replyTo?: string;
    inReplyTo?: string;
    references?: string;
    subject: string;
    text?: string;
    html?: string;
    attachments?: MailOutgoingAttachment[];
}
export interface MailOutgoingAttachment {
    filename: string;
    contentType?: string;
    filePath: string;
}
export interface MailSendResult {
    messageId: string | null;
    accepted: string[];
    rejected: string[];
    response: string;
}
export interface MailFolder {
    path: string;
    name: string;
    delimiter: string | null;
    flags: string[];
    specialUse: string | null;
}
export interface MailSearchCriteria {
    unseen?: boolean;
    from?: string;
    to?: string;
    subject?: string;
    text?: string;
    since?: string;
    before?: string;
}
export interface MailSearchPage {
    limit: number;
    beforeUid?: number;
}
export interface MailSearchSummariesResult {
    summaries: MailSummary[];
    nextBeforeUid: number | null;
}
export interface MailAddress {
    name: string | null;
    email: string | null;
}
export interface MailSummary {
    uid: number;
    messageId: string | null;
    subject: string | null;
    from: MailAddress | null;
    to: MailAddress[];
    date: string | null;
    flags: string[];
    seen: boolean;
    hasAttachments: boolean;
    size: number | null;
}
export interface MailAttachment {
    attachmentId: string;
    filename: string | null;
    contentType: string | null;
    size: number | null;
    contentId: string | null;
}
export interface MailDownloadedAttachment {
    attachmentId: string;
    filename: string | null;
    contentType: string | null;
    size: number | null;
    filePath: string;
    cleanup(): Promise<void>;
}
export interface MailFolderStatus {
    folder: string;
    messages: number | null;
    recent: number | null;
    unseen: number | null;
    uidNext: number | null;
    uidValidity: string | null;
}
interface MailFetchOptions {
    maxBytes: number;
    /** UIDVALIDITY observed when the caller obtained the UID, if known. */
    expectedUidValidity?: string;
}
export interface MailFetchedMessage {
    summary: MailSummary;
    /** Message-IDs to seed a reply's `References` header, oldest first. */
    references: string[];
    cc: MailAddress[];
    replyTo: MailAddress[];
    text: string | null;
    html: string | null;
    attachments: MailAttachment[];
    truncated: boolean;
}
export interface MailProtocol {
    validateImapCredential(credential: MailCredential): Promise<void>;
    validateSmtpCredential(credential: MailCredential): Promise<void>;
    sendMail(credential: MailCredential, input: MailSendInput): Promise<MailSendResult>;
    listFolders(credential: MailCredential): Promise<MailFolder[]>;
    searchSummaries(credential: MailCredential, folder: string, criteria: MailSearchCriteria, page: MailSearchPage): Promise<MailSearchSummariesResult>;
    fetchMessage(credential: MailCredential, folder: string, uid: number, options: MailFetchOptions): Promise<MailFetchedMessage>;
    downloadAttachment(credential: MailCredential, folder: string, uid: number, attachmentId: string): Promise<MailDownloadedAttachment>;
    markSeen(credential: MailCredential, folder: string, uid: number): Promise<void>;
    markUnseen(credential: MailCredential, folder: string, uid: number): Promise<void>;
    moveMessage(credential: MailCredential, folder: string, uid: number, targetFolder: string): Promise<void>;
    deleteMessage(credential: MailCredential, folder: string, uid: number): Promise<void>;
    getFolderStatus(credential: MailCredential, folder: string): Promise<MailFolderStatus>;
}
export interface MailProtocolDependencies {
    createSmtpTransport?: (config: Record<string, unknown>) => MailSmtpTransport;
    createImapClient?: (config: Record<string, unknown>) => MailImapClient;
    lookup?: GuardedFetchDnsLookup;
    connectSocket?: (options: TcpNetConnectOpts) => Socket;
}
interface MailSmtpTransport {
    verify(): Promise<unknown>;
    sendMail(input: Record<string, unknown>): Promise<{
        messageId?: string;
        accepted?: unknown[];
        rejected?: unknown[];
        response?: string;
    }>;
    close(): void;
}
interface MailImapClient {
    connect(): Promise<void>;
    logout(): Promise<void>;
    close?(): void;
    list(): Promise<unknown[]>;
}
export declare function createMailProtocol(config: MailProtocolConfig, deps?: MailProtocolDependencies): MailProtocol;
export {};

import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { assertPublicHttpUrl } from "../../core/request.js";
import { isCloudflareWorkerRuntime } from "../../core/runtime-execution.js";
import { requireCustomCredential } from "../../providers/provider-credentials.js";
import { defineProviderExecutors } from "../../providers/provider-executors.js";
import { ProviderRequestError } from "../../providers/provider-runtime.js";
import { mailConnectionTimeoutMs, mailImapPort, mailMessageFetchByteLimit, mailSmtpPort } from "./config.js";
import { MailProtocolError } from "./errors.js";
import { sanitizeTempFileName } from "./temp-files.js";
const defaultFolder = "INBOX";
const defaultLimit = 20;
const mailSendAttachmentByteLimit = 25 * 1024 * 1024;
function createMailActionHandlers() {
    return {
        send_email(input, context) {
            return executeMailAction("send_email", input, context);
        },
        list_folders(input, context) {
            return executeMailAction("list_folders", input, context);
        },
        search_emails(input, context) {
            return executeMailAction("search_emails", input, context);
        },
        get_email(input, context) {
            return executeMailAction("get_email", input, context);
        },
        download_attachment(input, context) {
            return executeMailAction("download_attachment", input, context);
        },
        mark_email_read(input, context) {
            return executeMailAction("mark_email_read", input, context);
        },
        mark_email_unread(input, context) {
            return executeMailAction("mark_email_unread", input, context);
        },
        move_email(input, context) {
            return executeMailAction("move_email", input, context);
        },
        delete_email(input, context) {
            return executeMailAction("delete_email", input, context);
        },
        get_folder_status(input, context) {
            return executeMailAction("get_folder_status", input, context);
        },
        reply_email(input, context) {
            return executeMailAction("reply_email", input, context);
        },
        forward_email(input, context) {
            return executeMailAction("forward_email", input, context);
        },
    };
}
export function createMailProviderRuntime(config) {
    let protocolPromise;
    const loadProtocol = () => {
        protocolPromise ??= import("./protocol.js").then(({ createMailProtocol }) => createMailProtocol({
            displayName: config.displayName,
            attachmentFallbackPrefix: config.attachmentFallbackPrefix,
            enforceHostNetworkPolicy: config.enforceHostNetworkPolicy,
        }));
        return protocolPromise;
    };
    const executors = defineProviderExecutors({
        service: config.service,
        handlers: createMailActionHandlers(),
        async createContext(context, fetcher) {
            const credential = await requireCustomCredential(context, config.service);
            const providerContext = {
                values: credential.values,
                fetcher,
                protocol: await loadProtocol(),
                config,
                signal: context.signal,
            };
            if (context.transitFiles) {
                providerContext.transitFiles = context.transitFiles;
            }
            return providerContext;
        },
    });
    const credentialValidators = {
        async customCredential(input, options) {
            return validateMailCredential(input.values, loadProtocol, config, options.logger);
        },
    };
    return { executors, credentialValidators };
}
async function validateMailCredential(values, loadProtocol, config, logger) {
    const credential = config.readCredential(values);
    if (isCloudflareWorkerRuntime()) {
        throw new ProviderRequestError(400, `${config.displayName} requires a Node.js runtime because IMAP/SMTP connections are not reliable from Cloudflare Workers.`);
    }
    const protocol = await loadProtocol();
    try {
        await validateMailPhase(config, "imap", credential.imapHost, mailImapPort, logger, () => protocol.validateImapCredential(credential));
        await validateMailPhase(config, "smtp", credential.smtpHost, credential.smtpPort ?? mailSmtpPort, logger, () => protocol.validateSmtpCredential(credential));
    }
    catch (error) {
        throw mapProtocolError(error, "connect", config);
    }
    const normalizedEmail = credential.email.toLowerCase();
    return {
        profile: {
            accountId: normalizedEmail,
            displayName: credential.email,
            grantedScopes: [],
        },
        grantedScopes: [],
        metadata: {
            email: normalizedEmail,
            imapHost: credential.imapHost,
            smtpHost: credential.smtpHost,
        },
    };
}
async function validateMailPhase(config, phase, host, port, logger, validate) {
    const startedAt = Date.now();
    logger?.info({
        service: config.service,
        phase,
        host,
        port,
        timeoutMs: mailConnectionTimeoutMs,
    }, `${config.service} mail credential validation started`);
    try {
        await validate();
        logger?.info({
            service: config.service,
            phase,
            host,
            port,
            elapsedMs: Date.now() - startedAt,
        }, `${config.service} mail credential validation completed`);
    }
    catch (error) {
        logger?.warn({
            service: config.service,
            phase,
            host,
            port,
            elapsedMs: Date.now() - startedAt,
            error: describeMailValidationError(error),
        }, `${config.service} mail credential validation failed`);
        throw describeMailPhaseFailure(error, phase, host, port);
    }
}
/**
 * Restate a transport failure with the endpoint that produced it.
 *
 * Both phases run inside one connect call, so a bare "Connection timeout" leaves
 * the user guessing which of the two endpoints refused them. The usual cause is
 * a mailbox whose submission service does not listen on the configured SMTP
 * port, which is only actionable once the message names the port.
 */
function describeMailPhaseFailure(error, phase, host, port) {
    if (!(error instanceof MailProtocolError) || (error.kind !== "timeout" && error.kind !== "network")) {
        return error;
    }
    return new MailProtocolError(error.kind, `${error.message} (${phase.toUpperCase()} ${host}:${port})`);
}
function describeMailValidationError(error) {
    if (!(error instanceof Error)) {
        return { message: String(error) };
    }
    const details = error;
    return {
        name: error.name,
        message: error.message,
        code: typeof details.code === "string" ? details.code : undefined,
        kind: error instanceof MailProtocolError ? error.kind : typeof details.kind === "string" ? details.kind : undefined,
    };
}
export async function executeMailAction(actionName, input, context) {
    const credential = context.config.readCredential(context.values);
    const protocol = context.protocol;
    try {
        switch (actionName) {
            case "send_email": {
                const prepared = await readSendInput(input, context);
                try {
                    return await protocol.sendMail(credential, prepared.sendInput);
                }
                finally {
                    await prepared.cleanup();
                }
            }
            case "list_folders":
                return {
                    folders: await protocol.listFolders(credential),
                };
            case "search_emails": {
                const searchInput = input;
                const folder = searchInput.folder ?? defaultFolder;
                const criteria = readSearchCriteria(searchInput);
                const { summaries, nextBeforeUid } = await protocol.searchSummaries(credential, folder, criteria, {
                    limit: searchInput.limit ?? defaultLimit,
                    ...(searchInput.beforeUid !== undefined ? { beforeUid: searchInput.beforeUid } : {}),
                });
                return {
                    folder,
                    emails: summaries,
                    nextBeforeUid,
                };
            }
            case "get_email": {
                const getInput = input;
                const folder = getInput.folder ?? defaultFolder;
                const message = await protocol.fetchMessage(credential, folder, getInput.uid, {
                    maxBytes: mailMessageFetchByteLimit,
                    expectedUidValidity: getInput.expectedUidValidity,
                });
                return {
                    folder,
                    uid: message.summary.uid,
                    messageId: message.summary.messageId,
                    subject: message.summary.subject,
                    from: message.summary.from,
                    to: message.summary.to,
                    cc: message.cc,
                    date: message.summary.date,
                    flags: message.summary.flags,
                    seen: message.summary.seen,
                    text: message.text,
                    html: message.html,
                    truncated: message.truncated,
                    attachments: message.attachments,
                };
            }
            case "download_attachment": {
                const downloadInput = input;
                const folder = downloadInput.folder ?? defaultFolder;
                const attachment = await protocol.downloadAttachment(credential, folder, downloadInput.uid, downloadInput.attachmentId);
                try {
                    const transitFiles = requireTransitFiles(context);
                    const name = attachment.filename ?? `${context.config.attachmentFallbackPrefix}-attachment-${attachment.attachmentId}`;
                    const mimeType = attachment.contentType ?? "application/octet-stream";
                    const upload = await transitFiles.create(new File([await readFile(attachment.filePath)], name, { type: mimeType }));
                    return {
                        folder,
                        uid: downloadInput.uid,
                        attachmentId: attachment.attachmentId,
                        size: attachment.size,
                        file: {
                            fileId: upload.fileId,
                            downloadUrl: upload.downloadUrl,
                            name,
                            mimeType,
                            sizeBytes: upload.sizeBytes,
                        },
                    };
                }
                finally {
                    await attachment.cleanup();
                }
            }
            case "mark_email_read": {
                const markInput = input;
                const folder = markInput.folder ?? defaultFolder;
                await protocol.markSeen(credential, folder, markInput.uid);
                return {
                    folder,
                    uid: markInput.uid,
                    read: true,
                };
            }
            case "mark_email_unread": {
                const markInput = input;
                const folder = markInput.folder ?? defaultFolder;
                await protocol.markUnseen(credential, folder, markInput.uid);
                return {
                    folder,
                    uid: markInput.uid,
                    read: false,
                };
            }
            case "move_email": {
                const moveInput = input;
                const folder = moveInput.folder ?? defaultFolder;
                await protocol.moveMessage(credential, folder, moveInput.uid, moveInput.targetFolder);
                return {
                    folder,
                    uid: moveInput.uid,
                    targetFolder: moveInput.targetFolder,
                    moved: true,
                };
            }
            case "delete_email": {
                const deleteInput = input;
                const folder = deleteInput.folder ?? defaultFolder;
                await protocol.deleteMessage(credential, folder, deleteInput.uid);
                return {
                    folder,
                    uid: deleteInput.uid,
                    deleted: true,
                };
            }
            case "get_folder_status": {
                const statusInput = input;
                return await protocol.getFolderStatus(credential, statusInput.folder ?? defaultFolder);
            }
            case "reply_email": {
                const replyInput = input;
                replyInput.folder = replyInput.folder ?? defaultFolder;
                replyInput.replyAll = replyInput.replyAll ?? false;
                const original = await protocol.fetchMessage(credential, replyInput.folder, replyInput.uid, {
                    maxBytes: mailMessageFetchByteLimit,
                });
                const prepared = await buildReplySendInput(credential, original, replyInput, context);
                try {
                    return await protocol.sendMail(credential, prepared.sendInput);
                }
                finally {
                    await prepared.cleanup();
                }
            }
            case "forward_email": {
                const forwardInput = input;
                forwardInput.folder = forwardInput.folder ?? defaultFolder;
                const original = await protocol.fetchMessage(credential, forwardInput.folder, forwardInput.uid, {
                    maxBytes: mailMessageFetchByteLimit,
                });
                const prepared = await buildForwardSendInput(original, forwardInput, context);
                try {
                    return await protocol.sendMail(credential, prepared.sendInput);
                }
                finally {
                    await prepared.cleanup();
                }
            }
            default: {
                // A mail action name without a branch would otherwise fall off the
                // switch and resolve to undefined, which the runtime reports as an
                // empty success. The never assignment makes the compiler reject the
                // next action name that skips this switch.
                const exhaustiveActionName = actionName;
                throw new ProviderRequestError(500, `Unsupported mail action: ${exhaustiveActionName}`);
            }
        }
    }
    catch (error) {
        throw mapProtocolError(error, "execute", context.config);
    }
}
async function readSendInput(input, context) {
    const resolvedAttachments = input.attachments ? await resolveOutgoingAttachments(input.attachments, context) : null;
    return {
        sendInput: {
            to: input.to,
            ...(input.cc ? { cc: input.cc } : {}),
            ...(input.bcc ? { bcc: input.bcc } : {}),
            ...(input.replyTo ? { replyTo: input.replyTo } : {}),
            subject: input.subject,
            ...(input.text !== undefined ? { text: input.text } : {}),
            ...(input.html !== undefined ? { html: input.html } : {}),
            ...(resolvedAttachments ? { attachments: resolvedAttachments.attachments } : {}),
        },
        cleanup: resolvedAttachments?.cleanup ?? noop,
    };
}
async function resolveOutgoingAttachments(attachments, context) {
    const resolved = [];
    const cleanups = [];
    try {
        for (const attachment of attachments) {
            const url = assertPublicHttpUrl(attachment.contentUrl, {
                fieldName: "attachments.contentUrl",
                createError: (message) => new ProviderRequestError(400, message),
            });
            const response = await context.fetcher(url, { signal: context.signal });
            if (!response.ok) {
                throw new ProviderRequestError(400, `${context.config.displayName} attachment URL returned HTTP ${response.status}.`);
            }
            const contentLength = response.headers.get("content-length");
            if (contentLength !== null && Number(contentLength) > mailSendAttachmentByteLimit) {
                throw new ProviderRequestError(400, `${context.config.displayName} attachment is too large.`);
            }
            if (!response.body) {
                throw new ProviderRequestError(400, `${context.config.displayName} attachment URL did not return a readable body.`);
            }
            const { filePath, cleanup } = await writeWebStreamToTempFile(response.body, attachment.filename, `oomol-connect-${context.config.attachmentFallbackPrefix}-send-`, mailSendAttachmentByteLimit, context.config.displayName);
            cleanups.push(cleanup);
            const contentType = attachment.contentType ?? response.headers.get("content-type");
            resolved.push({
                filename: attachment.filename,
                ...(contentType ? { contentType } : {}),
                filePath,
            });
        }
    }
    catch (error) {
        await cleanupAll(cleanups);
        throw error;
    }
    return {
        attachments: resolved,
        cleanup: async () => {
            await cleanupAll(cleanups);
        },
    };
}
async function buildReplySendInput(credential, original, input, context) {
    const to = input.to ?? inferReplyRecipients(credential, original, input.replyAll);
    if (to.length === 0) {
        throw new ProviderRequestError(400, `${context.config.displayName} reply recipient is unavailable.`);
    }
    const cc = input.cc ?? (input.replyAll ? filterRecipientEmails(original.cc, credential.email) : undefined);
    const referenceChain = buildReferenceChain(original);
    const resolvedAttachments = input.attachments ? await resolveOutgoingAttachments(input.attachments, context) : null;
    return {
        sendInput: {
            to,
            ...(cc && cc.length > 0 ? { cc } : {}),
            ...(input.bcc ? { bcc: input.bcc } : {}),
            subject: input.subject ?? prefixSubject("Re:", original.summary.subject),
            ...(input.text !== undefined ? { text: buildReplyText(input.text, original) } : {}),
            ...(input.html !== undefined ? { html: buildReplyHtml(input.html, original) } : {}),
            ...(original.summary.messageId ? { inReplyTo: original.summary.messageId } : {}),
            ...(referenceChain ? { references: referenceChain } : {}),
            ...(resolvedAttachments ? { attachments: resolvedAttachments.attachments } : {}),
        },
        cleanup: resolvedAttachments?.cleanup ?? noop,
    };
}
/**
 * Build the reply's `References` header: the parent's own chain with the parent's
 * Message-ID appended (RFC 5322 section 3.6.4).
 *
 * Sending only the parent's Message-ID discards everything above it, which makes
 * conformant clients start a fresh thread instead of continuing the existing one.
 */
function buildReferenceChain(original) {
    const messageId = original.summary.messageId;
    const chain = original.references.filter((reference) => reference !== messageId);
    if (messageId) {
        chain.push(messageId);
    }
    return chain.join(" ");
}
async function buildForwardSendInput(original, input, context) {
    const resolvedAttachments = input.attachments ? await resolveOutgoingAttachments(input.attachments, context) : null;
    return {
        sendInput: {
            to: input.to,
            ...(input.cc ? { cc: input.cc } : {}),
            ...(input.bcc ? { bcc: input.bcc } : {}),
            subject: input.subject ?? prefixSubject("Fwd:", original.summary.subject),
            text: buildForwardText(input.text, original),
            html: buildForwardHtml(input.html, original),
            ...(resolvedAttachments ? { attachments: resolvedAttachments.attachments } : {}),
        },
        cleanup: resolvedAttachments?.cleanup ?? noop,
    };
}
async function writeWebStreamToTempFile(stream, name, prefix, maxBytes, displayName) {
    const directory = await mkdtemp(join(tmpdir(), prefix));
    const filePath = join(directory, `${randomUUID()}-${sanitizeTempFileName(name)}`);
    try {
        await pipeline(Readable.fromWeb(stream), createByteLimitTransform(maxBytes, displayName), createWriteStream(filePath));
    }
    catch (error) {
        await rm(directory, { recursive: true, force: true }).catch(() => { });
        throw error;
    }
    return {
        filePath,
        cleanup: async () => {
            await rm(directory, { recursive: true, force: true }).catch(() => { });
        },
    };
}
function createByteLimitTransform(maxBytes, displayName) {
    let totalBytes = 0;
    return new Transform({
        transform(chunk, _encoding, callback) {
            totalBytes += chunk.length;
            if (totalBytes > maxBytes) {
                callback(new ProviderRequestError(400, `${displayName} attachment is too large.`));
                return;
            }
            callback(null, chunk);
        },
    });
}
async function cleanupAll(cleanups) {
    await Promise.allSettled(cleanups.map((cleanup) => cleanup()));
}
function noop() {
    return Promise.resolve();
}
function requireTransitFiles(context) {
    if (!context.transitFiles) {
        throw new ProviderRequestError(400, "Transit file storage is not enabled.");
    }
    return context.transitFiles;
}
function inferReplyRecipients(credential, original, replyAll) {
    const directRecipients = original.replyTo.length > 0 ? original.replyTo : original.summary.from ? [original.summary.from] : [];
    const recipients = [...directRecipients, ...(replyAll ? original.summary.to : [])];
    return filterRecipientEmails(recipients, credential.email);
}
function filterRecipientEmails(addresses, connectedEmail) {
    const seen = new Set();
    const emails = [];
    const self = connectedEmail.toLowerCase();
    for (const address of addresses) {
        const email = address.email;
        if (!email) {
            continue;
        }
        const key = email.toLowerCase();
        if (key === self || seen.has(key)) {
            continue;
        }
        seen.add(key);
        emails.push(email);
    }
    return emails;
}
function prefixSubject(prefix, subject) {
    const value = subject ?? "";
    return value.toLowerCase().startsWith(prefix.toLowerCase()) ? value : `${prefix} ${value}`.trim();
}
function buildReplyText(replyText, original) {
    const quote = quotePlain(original.text);
    if (!quote) {
        return replyText;
    }
    return `${replyText}\n\nOn ${original.summary.date ?? "an unknown date"}, ${formatAddress(original.summary.from)} wrote:\n${quote}`;
}
function buildReplyHtml(replyHtml, original) {
    const quoted = original.html ?? (original.text ? `<pre>${escapeHtml(original.text)}</pre>` : "");
    if (!quoted) {
        return replyHtml;
    }
    return `${replyHtml}<br><br><blockquote>${quoted}</blockquote>`;
}
function buildForwardText(prefixText, original) {
    const header = [
        "---------- Forwarded message ---------",
        `From: ${formatAddress(original.summary.from)}`,
        `Date: ${original.summary.date ?? ""}`,
        `Subject: ${original.summary.subject ?? ""}`,
        `To: ${original.summary.to.map(formatAddress).join(", ")}`,
    ].join("\n");
    return [prefixText, `${header}\n\n${original.text ?? ""}`]
        .filter((part) => typeof part === "string" && part.length > 0)
        .join("\n\n");
}
function buildForwardHtml(prefixHtml, original) {
    const originalHtml = original.html ?? (original.text ? `<pre>${escapeHtml(original.text)}</pre>` : "");
    const header = `<p>---------- Forwarded message ---------<br>From: ${escapeHtml(formatAddress(original.summary.from))}<br>Date: ${escapeHtml(original.summary.date ?? "")}<br>Subject: ${escapeHtml(original.summary.subject ?? "")}<br>To: ${escapeHtml(original.summary.to.map(formatAddress).join(", "))}</p>`;
    return [prefixHtml, `${header}${originalHtml}`]
        .filter((part) => typeof part === "string" && part.length > 0)
        .join("<br><br>");
}
function quotePlain(text) {
    return text
        ?.split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
}
function formatAddress(address) {
    if (!address) {
        return "";
    }
    if (address.name && address.email) {
        return `${address.name} <${address.email}>`;
    }
    return address.email ?? address.name ?? "";
}
function escapeHtml(value) {
    return value.split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;").split('"').join("&quot;");
}
function readSearchCriteria(input) {
    return {
        ...(typeof input.unseen === "boolean" ? { unseen: input.unseen } : {}),
        ...(typeof input.from === "string" ? { from: input.from } : {}),
        ...(typeof input.to === "string" ? { to: input.to } : {}),
        ...(typeof input.subject === "string" ? { subject: input.subject } : {}),
        ...(typeof input.text === "string" ? { text: input.text } : {}),
        ...(typeof input.since === "string" ? { since: input.since } : {}),
        ...(typeof input.before === "string" ? { before: input.before } : {}),
    };
}
export function mapProtocolError(error, phase, config) {
    if (error instanceof ProviderRequestError) {
        return error;
    }
    if (error instanceof MailProtocolError) {
        switch (error.kind) {
            case "auth":
                return phase === "connect"
                    ? new ProviderRequestError(400, config.connectAuthMessage)
                    : new ProviderRequestError(401, `${config.displayName} rejected the stored authorization code. Reconnect the account with a fresh ${config.displayName} authorization code.`);
            case "folder_not_found":
                return new ProviderRequestError(400, `${config.displayName} folder does not exist.`);
            case "uid_not_found":
                return new ProviderRequestError(400, `${config.displayName} message UID does not exist in the selected folder.`);
            case "uid_validity_mismatch":
                return new ProviderRequestError(400, error.message);
            case "blocked_host":
                // The mailbox host came from the connected credential, so a host the
                // egress policy refuses is invalid input, not an upstream failure — the
                // same 400 the credential-time guard returns for a literal address.
                return new ProviderRequestError(400, error.message);
            case "timeout":
                return new ProviderRequestError(504, error.message);
            case "network":
                return new ProviderRequestError(502, error.message);
            case "provider":
                return new ProviderRequestError(502, error.message);
        }
    }
    return new ProviderRequestError(502, error instanceof Error ? error.message : `${config.displayName} provider error.`);
}

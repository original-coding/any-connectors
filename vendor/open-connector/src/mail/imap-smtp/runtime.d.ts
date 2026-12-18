import type { CredentialValidators, ProviderExecutors, TransitFileWriter } from "../../core/types.ts";
import type { MailActionName } from "./actions.ts";
import type { MailCredential, MailProtocol } from "./protocol.ts";
import { ProviderRequestError } from "../../providers/provider-runtime.ts";
export interface MailRuntimeConfig {
    service: string;
    displayName: string;
    attachmentFallbackPrefix: string;
    connectAuthMessage: string;
    /**
     * Screen the resolved IP addresses of the mailbox hosts before connecting.
     * Only needed by providers whose hosts come from user input.
     */
    enforceHostNetworkPolicy?: boolean;
    readCredential(values: Record<string, string>): MailCredential;
}
export interface MailActionContext {
    values: Record<string, string>;
    fetcher: typeof fetch;
    protocol: MailProtocol;
    config: MailRuntimeConfig;
    transitFiles?: TransitFileWriter;
    signal?: AbortSignal;
}
export interface MailProviderRuntime {
    executors: ProviderExecutors;
    credentialValidators: CredentialValidators;
}
export declare function createMailProviderRuntime(config: MailRuntimeConfig): MailProviderRuntime;
export declare function executeMailAction(actionName: MailActionName, input: Record<string, unknown>, context: MailActionContext): Promise<unknown>;
export declare function mapProtocolError(error: unknown, phase: "connect" | "execute", config: MailRuntimeConfig): ProviderRequestError;

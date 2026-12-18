import type { ProviderActionDefinition } from "../../core/provider-definition.ts";
export type MailActionName = "send_email" | "list_folders" | "search_emails" | "get_email" | "download_attachment" | "mark_email_read" | "mark_email_unread" | "move_email" | "delete_email" | "get_folder_status" | "reply_email" | "forward_email";
export declare function createMailActions<const TService extends string>(service: TService, displayName: string): readonly ProviderActionDefinition<MailActionName>[];

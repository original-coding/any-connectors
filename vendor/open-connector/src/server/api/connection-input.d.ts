import type { OAuthConnectionRequestInput } from "../../oauth/oauth-flow-service.ts";
import { z } from "zod";
export declare const oauthConnectionInput: z.ZodType<Omit<OAuthConnectionRequestInput, "owner" | "service" | "target" | "signal" | "connectionName">>;
export declare const consoleOAuthConnectionInput: z.ZodType<{
    service: string;
    connectionName: string;
    appId?: string;
    authorizationOptionIds?: string[];
    returnUri?: string;
}>;
export declare const apiKeyConnectionInput: z.ZodType<{
    apiKey: string;
    extra?: Record<string, string>;
    comment?: string | null;
    scope?: string;
}>;
export declare const customConnectionInput: z.ZodType<{
    values: Record<string, string>;
    comment?: string | null;
    scope?: string;
}>;
export declare const connectionStatusInput: z.ZodType<"active" | "reauth_required" | "error" | "disconnected" | undefined>;

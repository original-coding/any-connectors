import type { CustomMcpRegistration } from "../../custom-mcp/definition.ts";
import { z } from "zod";
interface UpdateCustomMcpInput {
    displayName: string;
    enabled: boolean;
}
interface SyncCustomMcpInput {
    connectionId?: string;
}
export declare const customMcpCreateInput: z.ZodType<CustomMcpRegistration>;
export declare const customMcpUpdateInput: z.ZodType<UpdateCustomMcpInput>;
export declare const customMcpSyncInput: z.ZodType<SyncCustomMcpInput>;
export {};

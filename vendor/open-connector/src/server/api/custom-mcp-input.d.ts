import type { CustomMcpRegistration } from "../../custom-mcp/definition.ts";
import { z } from "zod";
interface UpdateCustomMcpInput {
    displayName: string;
    enabled: boolean;
}
export declare const customMcpCreateInput: z.ZodType<CustomMcpRegistration>;
export declare const customMcpUpdateInput: z.ZodType<UpdateCustomMcpInput>;
export {};

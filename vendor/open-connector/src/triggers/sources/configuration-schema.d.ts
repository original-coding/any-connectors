import type { CreateEventSource, UpdateEventSource } from "./configuration.ts";
import { z } from "zod";
export declare const updateEventSourceSchema: z.ZodType<UpdateEventSource>;
export declare function sourceCreateSchema(kind: string): z.ZodType<CreateEventSource>;

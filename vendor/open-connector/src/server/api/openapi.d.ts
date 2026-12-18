import type { ActionDefinition, JsonSchema } from "../../core/types.ts";
/**
 * Minimal OpenAPI document shape returned by the local runtime.
 */
export type OpenApiDocument = {
    openapi: "3.1.0";
    info: {
        title: string;
        version: string;
    };
    tags: Array<{
        name: string;
        description: string;
    }>;
    security?: Array<Record<string, string[]>>;
    paths: Record<string, unknown>;
    components: {
        securitySchemes: Record<string, {
            type: "http";
            scheme: "bearer";
            description: string;
        }>;
        schemas: Record<string, JsonSchema>;
    };
};
/**
 * Controls how much provider action detail is embedded in the OpenAPI document.
 */
export interface OpenApiDocumentOptions {
    action?: ActionDefinition;
}
/**
 * Build OpenAPI docs from the generated catalog.
 *
 * The action catalog remains the source of truth for provider-specific input
 * and output schemas. The document exposes only the minimal runtime's paths.
 * Pass `action` to embed one concrete action schema for tool importers that
 * need a small strongly typed OpenAPI document.
 */
export declare function createOpenApiDocument(options?: OpenApiDocumentOptions): OpenApiDocument;

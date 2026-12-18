import type { OAuthServerConfig } from "./config.ts";
import type { Hono } from "hono";
/**
 * Discovery documents (RFC 9728 protected-resource metadata, RFC 8414
 * authorization-server metadata). MCP clients discover the AS from the
 * resource's 401 WWW-Authenticate challenge (emitted by the auth middleware
 * when OAuth is enabled), then read the AS metadata to find the endpoints.
 */
export declare function protectedResourceMetadata(config: OAuthServerConfig, resourcePath?: string): Record<string, unknown>;
export declare function authorizationServerMetadata(config: OAuthServerConfig): Record<string, unknown>;
export declare function protectedResourceChallenge(config: OAuthServerConfig): string;
export declare function applyWellKnownRoutes(app: Hono, config: OAuthServerConfig): void;

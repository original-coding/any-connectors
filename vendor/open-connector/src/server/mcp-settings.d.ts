/** Whether MCP text includes the complete result or a notice for structured-content clients. */
export type McpOutputMode = "compatible" | "compact";
/** Parse the explicit deployment setting without inferring client capabilities. */
export declare function parseMcpOutputMode(value: string | undefined): McpOutputMode;

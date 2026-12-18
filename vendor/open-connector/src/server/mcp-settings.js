/** Parse the explicit deployment setting without inferring client capabilities. */
export function parseMcpOutputMode(value) {
    if (value === undefined || value === "")
        return "compatible";
    if (value === "compatible" || value === "compact")
        return value;
    throw new Error("OOMOL_CONNECT_MCP_OUTPUT_MODE must be one of: compatible, compact.");
}

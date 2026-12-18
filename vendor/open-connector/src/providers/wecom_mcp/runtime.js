import { UnauthorizedError } from "@modelcontextprotocol/client";
import { SdkHttpError } from "@modelcontextprotocol/client";
import { ProtocolError, SdkError, SdkErrorCode } from "@modelcontextprotocol/client";
import { createHash } from "node:crypto";
import { optionalRecord, requiredString } from "../../core/cast.js";
import { assertPublicHttpUrl } from "../../core/request.js";
import { withMcpClient } from "../mcp-client.js";
import { providerUserAgent, ProviderRequestError, toProviderExecutionError, defaultProviderRequestTimeoutMs, } from "../provider-runtime.js";
const wecomMcpHost = "qyapi.weixin.qq.com";
const wecomToolIntervalMs = 1_000;
const maximumTrackedRateLimitKeys = 1_024;
class InMemoryWeComMcpRateLimiter {
    nextStartByKey = new Map();
    tails = new Map();
    now;
    sleep;
    constructor(options) {
        this.now = options.now ?? Date.now;
        this.sleep =
            options.sleep ?? ((milliseconds) => new Promise((resolve) => globalThis.setTimeout(resolve, milliseconds)));
    }
    async run(key, task) {
        const previous = this.tails.get(key) ?? Promise.resolve();
        const current = previous
            .catch(() => undefined)
            .then(async () => {
            const now = this.now();
            this.pruneExpiredKeys(now);
            const waitMs = Math.max(0, (this.nextStartByKey.get(key) ?? now) - now);
            if (waitMs > 0) {
                await this.sleep(waitMs);
            }
            this.nextStartByKey.delete(key);
            this.nextStartByKey.set(key, this.now() + wecomToolIntervalMs);
            return await task();
        });
        this.tails.set(key, current);
        try {
            return (await current);
        }
        finally {
            if (this.tails.get(key) === current) {
                this.tails.delete(key);
            }
        }
    }
    pruneExpiredKeys(now) {
        if (this.nextStartByKey.size < maximumTrackedRateLimitKeys) {
            return;
        }
        for (const [key, nextStart] of this.nextStartByKey) {
            if (nextStart <= now) {
                this.nextStartByKey.delete(key);
            }
        }
    }
}
const wecomMcpRateLimiter = createWeComMcpRateLimiter();
export const wecomActionHandlers = {
    list_tools(_input, context) {
        return listWeComTools(context);
    },
    call_tool(input, context) {
        return callWeComTool(context, input);
    },
};
function createWeComMcpRateLimiter(options = {}) {
    return new InMemoryWeComMcpRateLimiter(options);
}
function createWeComRateLimitedFetch(fetcher, rateLimitKey, rateLimiter = wecomMcpRateLimiter) {
    return ((...arguments_) => rateLimiter.run(rateLimitKey, () => fetcher(...arguments_)));
}
export function createWeComContext(values, fetcher, signal) {
    const credential = readWeComCredential(values);
    return {
        ...credential,
        fetcher,
        signal,
    };
}
function normalizeWeComMcpEndpoint(value) {
    if (typeof value !== "string" || value.trim() === "") {
        throw new ProviderRequestError(400, "WeCom MCP Server URL is required");
    }
    let endpoint;
    try {
        endpoint = new URL(value.trim());
    }
    catch {
        throw new ProviderRequestError(400, "WeCom MCP Server URL must be a valid URL");
    }
    if (endpoint.protocol !== "https:" ||
        endpoint.hostname !== wecomMcpHost ||
        (endpoint.port !== "" && endpoint.port !== "443")) {
        throw new ProviderRequestError(400, `WeCom MCP Server URL must use https://${wecomMcpHost}`);
    }
    if (endpoint.username || endpoint.password) {
        throw new ProviderRequestError(400, "WeCom MCP Server URL must not include username or password");
    }
    endpoint = assertPublicHttpUrl(endpoint.toString(), {
        fieldName: "mcpUrl",
        createError: (message) => new ProviderRequestError(400, message),
    });
    endpoint.hash = "";
    return endpoint;
}
export async function validateWeComCredential(values, fetcher, signal) {
    const context = createWeComContext(values, fetcher, signal);
    const tools = await runWeComMcp("validate", () => discoverWeComTools(context));
    if (tools.length === 0) {
        throw new ProviderRequestError(502, "WeCom MCP did not expose any tools for this account");
    }
    const credentialHash = hashWeComCredential(context);
    return {
        profile: {
            accountId: `wecom_mcp:mcp:${credentialHash}`,
            displayName: `WeCom MCP · ${credentialHash.slice(-6)}`,
        },
        metadata: {
            mcpHost: context.endpoint.hostname,
            discoveredToolCount: tools.length,
        },
    };
}
async function listWeComTools(context) {
    return {
        tools: await runWeComMcp("execute", () => discoverWeComTools(context)),
    };
}
async function callWeComTool(context, input) {
    const toolName = requiredString(input.toolName, "toolName", (message) => new ProviderRequestError(400, message));
    const argumentsValue = readToolArguments(input.arguments);
    const result = await runWeComMcp("execute", () => withWeComMcpClient(context, async (client) => {
        const toolResult = await client.callTool({
            name: toolName,
            arguments: argumentsValue,
        }, {
            timeout: defaultProviderRequestTimeoutMs,
            signal: context.signal,
        });
        return normalizeWeComMcpToolResult(toolName, toolResult);
    }));
    return { result };
}
async function discoverWeComTools(context) {
    return withWeComMcpClient(context, async (client) => {
        const result = await client.listTools({}, {
            timeout: defaultProviderRequestTimeoutMs,
            signal: context.signal,
        });
        return result.tools.map((tool) => {
            const summary = {
                name: tool.name,
                inputSchema: tool.inputSchema,
            };
            if (tool.description) {
                summary.description = tool.description;
            }
            if (tool.annotations) {
                summary.annotations = tool.annotations;
            }
            return summary;
        });
    });
}
async function withWeComMcpClient(context, run) {
    const headers = new Headers();
    headers.set("user-agent", providerUserAgent);
    return withMcpClient({
        endpoint: context.endpoint,
        transport: "streamable_http",
        fetcher: createWeComRateLimitedFetch(context.fetcher, hashWeComRateLimitKey(context)),
        headers,
        redirect: "manual",
        signal: context.signal,
        mapError: mapWeComMcpError,
    }, run);
}
function readWeComCredential(values) {
    return { endpoint: normalizeWeComMcpEndpoint(values.mcpUrl) };
}
function readToolArguments(value) {
    if (value === undefined) {
        return {};
    }
    const argumentsValue = optionalRecord(value);
    if (!argumentsValue) {
        throw new ProviderRequestError(400, "arguments must be a JSON object");
    }
    return argumentsValue;
}
function normalizeWeComMcpToolResult(toolName, result) {
    if ("content" in result && result.isError) {
        throw new ProviderRequestError(502, `WeCom MCP tool ${toolName} returned an error: ${formatWeComMcpToolContent(result)}`, result);
    }
    if ("toolResult" in result) {
        return result;
    }
    return result.structuredContent ?? result;
}
function formatWeComMcpToolContent(result) {
    const content = "content" in result && Array.isArray(result.content) ? result.content : [];
    const text = content
        .map((item) => {
        if (item.type === "text") {
            return item.text;
        }
        if (item.type === "resource") {
            return "text" in item.resource ? item.resource.text : item.resource.uri;
        }
        if (item.type === "resource_link") {
            return item.uri;
        }
        return item.type;
    })
        .filter(Boolean)
        .join("; ");
    return text.slice(0, 300) || "empty error content";
}
function mapWeComMcpError(error) {
    if (error instanceof ProviderRequestError) {
        return error;
    }
    if (error instanceof UnauthorizedError) {
        return new ProviderRequestError(401, "WeCom MCP token is invalid or expired", error);
    }
    if (error instanceof SdkHttpError) {
        const status = error.status;
        return new ProviderRequestError(status === 401 || status === 403
            ? 401
            : status === 429
                ? 429
                : status && status >= 400 && status < 500
                    ? 400
                    : 502, `WeCom MCP request failed: ${error.message}`, error);
    }
    if (error instanceof SdkError && error.code === SdkErrorCode.RequestTimeout) {
        return new ProviderRequestError(504, "WeCom MCP request timed out", error);
    }
    if (error instanceof ProtocolError) {
        return new ProviderRequestError(502, `WeCom MCP request failed: ${error.message}`, error);
    }
    if (isAbortError(error)) {
        return new ProviderRequestError(504, "WeCom MCP request timed out", error);
    }
    return new ProviderRequestError(502, error instanceof Error ? `WeCom MCP request failed: ${error.message}` : "WeCom MCP request failed", error);
}
async function runWeComMcp(phase, run) {
    try {
        return await run();
    }
    catch (error) {
        if (error instanceof ProviderRequestError && error.status === 401) {
            throw new ProviderRequestError(phase === "validate" ? 400 : 401, "WeCom MCP URL is invalid or expired", error);
        }
        throw error;
    }
}
function hashWeComCredential(credential) {
    return createHash("sha256").update(credential.endpoint.toString()).digest("hex").slice(0, 16);
}
function hashWeComRateLimitKey(credential) {
    return createHash("sha256").update(credential.endpoint.toString()).update("\0").digest("hex");
}
export function toWeComExecutionError(error) {
    return toProviderExecutionError(error, "WeCom MCP request failed");
}
function isAbortError(error) {
    return error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");
}

import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
const tokenPrefix = "oct_";
export class RuntimeTokenService {
    store;
    logger;
    constructor(store, logger) {
        this.store = store;
        this.logger = logger;
    }
    async createToken(name, policy = {
        allowedActions: [],
        blockedActions: [],
        allowedProxies: [],
        allowedConnections: [],
    }, options = {}) {
        const token = `${tokenPrefix}${randomBytes(32).toString("base64url")}`;
        const now = new Date().toISOString();
        const record = {
            id: randomUUID(),
            name: name.trim(),
            tokenHash: hashRuntimeToken(token),
            allowedActions: policy.allowedActions,
            blockedActions: policy.blockedActions,
            allowedProxies: policy.allowedProxies,
            allowedConnections: policy.allowedConnections ?? [],
            allowedTriggers: policy.allowedTriggers ?? [],
            createdAt: now,
            scope: options.scope,
            allowConnect: options.allowConnect ? true : undefined,
        };
        await this.store.add(record);
        return { token, record };
    }
    async listTokens() {
        return (await this.store.list()).map(summarizeRuntimeToken);
    }
    async revokeToken(id) {
        return this.store.revoke(id);
    }
    async updateTokenPolicy(id, policy) {
        const record = await this.store.updatePolicy(id, policy);
        return record ? summarizeRuntimeToken(record) : undefined;
    }
    async resolveToken(token) {
        if (!token.startsWith(tokenPrefix)) {
            return undefined;
        }
        const tokenHash = hashRuntimeToken(token);
        const matched = await this.store.findByHash(tokenHash);
        if (!matched || !equalHashes(matched.tokenHash, tokenHash)) {
            return undefined;
        }
        await this.recordLastUsed(matched.id);
        return {
            tokenId: matched.id,
            allowedActions: matched.allowedActions,
            blockedActions: matched.blockedActions,
            allowedProxies: matched.allowedProxies,
            allowedConnections: matched.allowedConnections ?? [],
            allowedTriggers: matched.allowedTriggers ?? [],
            scope: matched.scope,
            allowConnect: matched.allowConnect,
        };
    }
    async verifyToken(token) {
        return Boolean(await this.resolveToken(token));
    }
    /**
     * `last_used_at` is best-effort audit metadata, so a failed write is logged
     * instead of turning an authenticated caller into a failed request.
     */
    async recordLastUsed(tokenId) {
        try {
            await this.store.markUsed(tokenId, new Date().toISOString());
        }
        catch (error) {
            this.logger?.warn({ tokenId, err: error }, "runtime token last use update failed");
        }
    }
}
export function hashRuntimeToken(token) {
    return createHash("sha256").update(token).digest("base64url");
}
export function summarizeRuntimeToken(record) {
    return {
        id: record.id,
        name: record.name,
        allowedActions: record.allowedActions,
        blockedActions: record.blockedActions,
        allowedProxies: record.allowedProxies,
        allowedConnections: record.allowedConnections,
        allowedTriggers: record.allowedTriggers ?? [],
        createdAt: record.createdAt,
        lastUsedAt: record.lastUsedAt,
        scope: record.scope,
        allowConnect: record.allowConnect,
    };
}
function equalHashes(left, right) {
    const leftBuffer = Buffer.from(left);
    const rightBuffer = Buffer.from(right);
    return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

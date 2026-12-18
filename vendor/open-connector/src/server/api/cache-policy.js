const catalogBrowserCacheControl = "public, max-age=0, must-revalidate";
export function getResponseCachePolicy(method, path, status, dynamicCatalog = false) {
    if (isCatalogResponse(method, path) && ((status >= 200 && status < 300) || status === 304)) {
        if (dynamicCatalog)
            return { cacheControl: "private, no-store" };
        return {
            cacheControl: catalogBrowserCacheControl,
            vary: isProviderCatalog(path)
                ? "Authorization, Cookie, Accept-Encoding, Accept-Language"
                : "Authorization, Cookie, Accept-Encoding",
        };
    }
    if (path.startsWith("/v1/connection-requests/") ||
        path === "/api/oauth/connection-requests" ||
        path.startsWith("/api/oauth/connection-requests/") ||
        path === "/oauth/saas/complete")
        return { cacheControl: "private, no-store" };
    if (isRuntimeResponsePath(path)) {
        return { cacheControl: "no-store" };
    }
    return undefined;
}
function isCatalogResponse(method, path) {
    if (method !== "GET" && method !== "HEAD") {
        return false;
    }
    // Runtime catalogs depend on mutable configuration and access policy.
    // Only static catalogs can use the shared edge cache.
    return (path === "/api/providers" ||
        /^\/api\/providers\/[^/]+$/.test(path) ||
        path === "/api/actions" ||
        (path !== "/api/actions/search" && /^\/api\/actions\/[^/]+$/.test(path)));
}
function isRuntimeResponsePath(path) {
    return (path === "/health" ||
        path === "/openapi.json" ||
        path === "/docs" ||
        path.startsWith("/docs/") ||
        path === "/api" ||
        path.startsWith("/api/") ||
        path === "/v1" ||
        path.startsWith("/v1/") ||
        path === "/mcp" ||
        path.startsWith("/mcp/") ||
        path === "/oauth" ||
        path.startsWith("/oauth/"));
}
function isProviderCatalog(path) {
    return path === "/api/providers" || /^\/api\/providers\/[^/]+$/.test(path);
}

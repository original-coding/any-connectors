/** Generated lazy imports for provider executors. Default build: selected optional packages only. */
export const executorModules = {
    "github": () => import("./github/executors.js"),
    "gitlab": () => import("./gitlab/executors.js"),
    "hackernews": () => import("./hackernews/executors.js"),
    "wecom_bot": () => import("./wecom_bot/executors.js"),
    "wecom_mcp": () => import("./wecom_mcp/executors.js"),
};

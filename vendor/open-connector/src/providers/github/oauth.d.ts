import type { ProviderOAuthRuntime } from "../../oauth/oauth-token.ts";
/** GitHub revokes a single app token through its app-owner API, not RFC 7009. */
export declare const githubOAuthRuntime: ProviderOAuthRuntime;

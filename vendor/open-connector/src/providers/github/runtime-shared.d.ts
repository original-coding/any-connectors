import type { TransitFileWriter } from "../../core/types.ts";
import { compactObject } from "../../core/cast.ts";
import { ProviderRequestError } from "../provider-runtime.ts";
export { compactObject };
export declare const githubApiBaseUrl = "https://api.github.com";
export declare const githubApiVersion = "2022-11-28";
export declare const githubDefaultAcceptHeader = "application/vnd.github+json";
export declare const githubUserAgent = "oomol-connect";
export type GitHubActionContext = {
    accessToken: string;
    fetcher: typeof fetch;
    transitFiles?: TransitFileWriter;
    signal?: AbortSignal;
    installation?: boolean;
};
export type GitHubActionHandler = (input: Record<string, unknown>, context: GitHubActionContext) => Promise<unknown>;
interface GitHubJsonRequest {
    signal?: AbortSignal;
    method?: string;
    path: string;
    query?: Record<string, string | number | boolean | undefined>;
    body?: Record<string, unknown>;
    accessToken: string;
    fetcher: typeof fetch;
}
interface GitHubNoContentRequest {
    method: string;
    path: string;
    body?: Record<string, unknown>;
    accessToken: string;
    fetcher: typeof fetch;
}
interface GitHubTextTailRequest {
    path: string;
    accessToken: string;
    fetcher: typeof fetch;
    maxBytes: number;
    signal?: AbortSignal;
}
interface GitHubTextTail {
    text: string;
    sizeBytes: number;
    returnedBytes: number;
    truncated: boolean;
}
export declare function githubRequestJson<T>(input: GitHubJsonRequest): Promise<T>;
export declare function githubRequestNoContent(input: GitHubNoContentRequest): Promise<void>;
/** Download a GitHub text response while retaining only its trailing bytes. */
export declare function githubRequestTextTail(input: GitHubTextTailRequest): Promise<GitHubTextTail>;
export declare function buildGitHubUrl(path: string, query?: Record<string, string | number | boolean | undefined>): string;
export declare function buildRepoContentsPath(owner: string, repo: string, path?: string): string;
export declare function githubHeaders(accessToken: string, hasJsonBody: boolean): Record<string, string>;
export declare function readJsonResponse(response: Response): Promise<unknown>;
export declare function normalizeGitHubError(response: Response, payload: unknown, fallbackMessage: string): ProviderRequestError;
export declare function decodeGitHubContent(contentBase64: string, encoding?: string): string | null;
export declare function resolveGitHubWriteContent(input: Record<string, unknown>): string;
export declare function mapReviewComment(comment: unknown): Record<string, unknown>;
export declare function normalizeRequestedReviewersResponse(payload: Record<string, unknown>): {
    pull_request: Record<string, unknown>;
    requested_reviewers: Record<string, unknown>[];
    requested_teams: Record<string, unknown>[];
};
export declare function buildIssueAndPullRequestSearchQuery(input: Record<string, unknown>): string;

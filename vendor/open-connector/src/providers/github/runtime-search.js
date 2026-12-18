import { optionalInteger, optionalString } from "../../core/cast.js";
import { compactObject, githubRequestJson } from "./runtime-shared.js";
export const searchActionHandlers = {
    search_repositories(input, { accessToken, fetcher }) {
        return searchRepositories(input, accessToken, fetcher);
    },
    search_users(input, { accessToken, fetcher }) {
        return searchUsers(input, accessToken, fetcher);
    },
    search_commits(input, { accessToken, fetcher }) {
        return searchCommits(input, accessToken, fetcher);
    },
    search_code(input, { accessToken, fetcher }) {
        return searchCode(input, accessToken, fetcher);
    },
    search_labels(input, { accessToken, fetcher }) {
        return searchLabels(input, accessToken, fetcher);
    },
    search_topics(input, { accessToken, fetcher }) {
        return searchTopics(input, accessToken, fetcher);
    },
};
async function searchRepositories(input, accessToken, fetcher) {
    const response = await githubRequestJson({
        path: "/search/repositories",
        query: compactObject({
            q: String(input.query),
            sort: optionalString(input.sort),
            order: optionalString(input.order),
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return {
        total_count: Number(response.total_count ?? 0),
        incomplete_results: Boolean(response.incomplete_results),
        repositories: Array.isArray(response.items) ? response.items : [],
    };
}
async function searchUsers(input, accessToken, fetcher) {
    const response = await githubRequestJson({
        path: "/search/users",
        query: compactObject({
            q: String(input.query),
            sort: optionalString(input.sort),
            order: optionalString(input.order),
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return {
        total_count: Number(response.total_count ?? 0),
        incomplete_results: Boolean(response.incomplete_results),
        items: Array.isArray(response.items) ? response.items : [],
    };
}
async function searchCommits(input, accessToken, fetcher) {
    const response = await githubRequestJson({
        path: "/search/commits",
        query: compactObject({
            q: String(input.query),
            sort: optionalString(input.sort),
            order: optionalString(input.order),
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return {
        total_count: Number(response.total_count ?? 0),
        incomplete_results: Boolean(response.incomplete_results),
        items: Array.isArray(response.items) ? response.items : [],
    };
}
async function searchCode(input, accessToken, fetcher) {
    const response = await githubRequestJson({
        path: "/search/code",
        query: compactObject({
            q: String(input.query),
            sort: optionalString(input.sort),
            order: optionalString(input.order),
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return {
        total_count: Number(response.total_count ?? 0),
        incomplete_results: Boolean(response.incomplete_results),
        items: Array.isArray(response.items) ? response.items : [],
    };
}
async function searchLabels(input, accessToken, fetcher) {
    const response = await githubRequestJson({
        path: "/search/labels",
        query: compactObject({
            repository_id: optionalInteger(input.repositoryId),
            q: String(input.query),
            sort: optionalString(input.sort),
            order: optionalString(input.order),
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return {
        total_count: Number(response.total_count ?? 0),
        incomplete_results: Boolean(response.incomplete_results),
        items: Array.isArray(response.items) ? response.items : [],
    };
}
async function searchTopics(input, accessToken, fetcher) {
    const response = await githubRequestJson({
        path: "/search/topics",
        query: compactObject({
            q: String(input.query),
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return {
        total_count: Number(response.total_count ?? 0),
        incomplete_results: Boolean(response.incomplete_results),
        items: Array.isArray(response.items) ? response.items : [],
    };
}

import { optionalInteger, optionalString } from "../../core/cast.js";
import { buildGitHubUrl, compactObject, githubHeaders, githubRequestJson, githubRequestNoContent, normalizeGitHubError, readJsonResponse, } from "./runtime-shared.js";
export const activityActionHandlers = {
    list_public_events(input, { accessToken, fetcher }) {
        return listActivityEvents("/events", input, accessToken, fetcher);
    },
    list_user_public_events(input, { accessToken, fetcher }) {
        return listActivityEvents(`/users/${encodeURIComponent(String(input.username))}/events/public`, input, accessToken, fetcher);
    },
    list_user_received_public_events(input, { accessToken, fetcher }) {
        return listActivityEvents(`/users/${encodeURIComponent(String(input.username))}/received_events/public`, input, accessToken, fetcher);
    },
    list_authenticated_user_events(input, { accessToken, fetcher }) {
        return listActivityEvents(`/users/${encodeURIComponent(String(input.username))}/events`, input, accessToken, fetcher);
    },
    list_authenticated_user_received_events(input, { accessToken, fetcher }) {
        return listActivityEvents(`/users/${encodeURIComponent(String(input.username))}/received_events`, input, accessToken, fetcher);
    },
    list_repository_events(input, { accessToken, fetcher }) {
        return listActivityEvents(`/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/events`, input, accessToken, fetcher);
    },
    star_repository(input, { accessToken, fetcher }) {
        return starRepository(input, accessToken, fetcher);
    },
    unstar_repository(input, { accessToken, fetcher }) {
        return unstarRepository(input, accessToken, fetcher);
    },
    check_repository_starred(input, { accessToken, fetcher }) {
        return checkRepositoryStarred(input, accessToken, fetcher);
    },
    list_repository_stargazers(input, { accessToken, fetcher }) {
        return listRepositoryStargazers(input, accessToken, fetcher);
    },
    list_my_starred_repositories(input, { accessToken, fetcher }) {
        return listMyStarredRepositories(input, accessToken, fetcher);
    },
    list_repository_watchers(input, { accessToken, fetcher }) {
        return listRepositoryWatchers(input, accessToken, fetcher);
    },
};
async function listActivityEvents(path, input, accessToken, fetcher) {
    const events = await githubRequestJson({
        path,
        query: compactObject({
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { events };
}
async function starRepository(input, accessToken, fetcher) {
    await githubRequestNoContent({
        method: "PUT",
        path: `/user/starred/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}`,
        accessToken,
        fetcher,
    });
    return { ok: true };
}
async function unstarRepository(input, accessToken, fetcher) {
    await githubRequestNoContent({
        method: "DELETE",
        path: `/user/starred/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}`,
        accessToken,
        fetcher,
    });
    return { ok: true };
}
async function checkRepositoryStarred(input, accessToken, fetcher) {
    const response = await fetcher(buildGitHubUrl(`/user/starred/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}`), {
        method: "GET",
        headers: githubHeaders(accessToken, false),
    });
    if (response.status === 204) {
        return { starred: true };
    }
    if (response.status === 404) {
        return { starred: false };
    }
    const payload = await readJsonResponse(response);
    if (!response.ok) {
        throw normalizeGitHubError(response, payload, "github api request failed");
    }
    throw normalizeGitHubError(response, payload, "unexpected github star-status");
}
async function listRepositoryStargazers(input, accessToken, fetcher) {
    const stargazers = await githubRequestJson({
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/stargazers`,
        query: compactObject({
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { stargazers };
}
async function listMyStarredRepositories(input, accessToken, fetcher) {
    const repositories = await githubRequestJson({
        path: "/user/starred",
        query: compactObject({
            sort: optionalString(input.sort),
            direction: optionalString(input.direction),
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { repositories };
}
async function listRepositoryWatchers(input, accessToken, fetcher) {
    const watchers = await githubRequestJson({
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/subscribers`,
        query: compactObject({
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { watchers };
}

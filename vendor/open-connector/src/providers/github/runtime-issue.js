import { nullableInteger, optionalInteger, optionalRawString, optionalString } from "../../core/cast.js";
import { ProviderRequestError } from "../provider-runtime.js";
import { buildIssueAndPullRequestSearchQuery, compactObject, githubRequestJson, githubRequestNoContent, } from "./runtime-shared.js";
export const issueActionHandlers = {
    list_repository_issues(input, { accessToken, fetcher }) {
        return listRepositoryIssues(input, accessToken, fetcher);
    },
    create_issue(input, { accessToken, fetcher }) {
        return githubRequestJson({
            method: "POST",
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues`,
            body: compactObject({
                title: String(input.title),
                body: optionalRawString(input.body),
                assignees: Array.isArray(input.assignees) ? input.assignees.map(String) : undefined,
                labels: Array.isArray(input.labels) ? input.labels.map(String) : undefined,
                milestone: optionalInteger(input.milestone),
            }),
            accessToken,
            fetcher,
        });
    },
    get_issue(input, { accessToken, fetcher }) {
        return githubRequestJson({
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}`,
            accessToken,
            fetcher,
        });
    },
    update_issue(input, { accessToken, fetcher }) {
        return githubRequestJson({
            method: "PATCH",
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}`,
            body: compactObject({
                title: optionalRawString(input.title),
                body: optionalRawString(input.body),
                state: optionalString(input.state),
                assignees: Array.isArray(input.assignees) ? input.assignees.map(String) : undefined,
                labels: Array.isArray(input.labels) ? input.labels.map(String) : undefined,
                milestone: nullableInteger(input.milestone),
            }),
            accessToken,
            fetcher,
        });
    },
    list_repository_labels(input, { accessToken, fetcher }) {
        return listRepositoryLabels(input, accessToken, fetcher);
    },
    create_label(input, { accessToken, fetcher }) {
        return githubRequestJson({
            method: "POST",
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/labels`,
            body: compactObject({
                name: String(input.name),
                color: String(input.color),
                description: optionalRawString(input.description),
            }),
            accessToken,
            fetcher,
        });
    },
    list_issue_labels(input, { accessToken, fetcher }) {
        return listIssueLabels(input, accessToken, fetcher);
    },
    add_issue_labels(input, { accessToken, fetcher }) {
        return addIssueLabels(input, accessToken, fetcher);
    },
    set_issue_labels(input, { accessToken, fetcher }) {
        return setIssueLabels(input, accessToken, fetcher);
    },
    remove_issue_label(input, { accessToken, fetcher }) {
        return removeIssueLabel(input, accessToken, fetcher);
    },
    clear_issue_labels(input, { accessToken, fetcher }) {
        return clearIssueLabels(input, accessToken, fetcher);
    },
    add_issue_assignees(input, { accessToken, fetcher }) {
        return githubRequestJson({
            method: "POST",
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/assignees`,
            body: {
                assignees: input.assignees.map(String),
            },
            accessToken,
            fetcher,
        });
    },
    remove_issue_assignees(input, { accessToken, fetcher }) {
        return githubRequestJson({
            method: "DELETE",
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/assignees`,
            body: {
                assignees: input.assignees.map(String),
            },
            accessToken,
            fetcher,
        });
    },
    lock_issue(input, { accessToken, fetcher }) {
        return lockIssue(input, accessToken, fetcher);
    },
    unlock_issue(input, { accessToken, fetcher }) {
        return unlockIssue(input, accessToken, fetcher);
    },
    list_issue_comments(input, { accessToken, fetcher }) {
        return listIssueComments(input, accessToken, fetcher);
    },
    create_issue_comment(input, { accessToken, fetcher }) {
        return githubRequestJson({
            method: "POST",
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/comments`,
            body: {
                body: String(input.body),
            },
            accessToken,
            fetcher,
        });
    },
    search_issues_and_pull_requests(input, { accessToken, fetcher }) {
        return searchIssuesAndPullRequests(input, accessToken, fetcher);
    },
    list_issue_timeline_events(input, { accessToken, fetcher }) {
        return listIssueTimelineEvents(input, accessToken, fetcher);
    },
    list_issue_events(input, { accessToken, fetcher }) {
        return listIssueEvents(input, accessToken, fetcher);
    },
    list_repository_issue_events(input, { accessToken, fetcher }) {
        return listRepositoryIssueEvents(input, accessToken, fetcher);
    },
    list_milestones(input, { accessToken, fetcher }) {
        return listMilestones(input, accessToken, fetcher);
    },
    get_milestone(input, { accessToken, fetcher }) {
        return githubRequestJson({
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/milestones/${String(input.milestoneNumber)}`,
            accessToken,
            fetcher,
        });
    },
    create_milestone(input, { accessToken, fetcher }) {
        return githubRequestJson({
            method: "POST",
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/milestones`,
            body: compactObject({
                title: String(input.title),
                state: optionalString(input.state),
                description: optionalRawString(input.description),
                due_on: optionalString(input.dueOn),
            }),
            accessToken,
            fetcher,
        });
    },
    update_milestone(input, { accessToken, fetcher }) {
        return githubRequestJson({
            method: "PATCH",
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/milestones/${String(input.milestoneNumber)}`,
            body: compactObject({
                title: optionalRawString(input.title),
                state: optionalString(input.state),
                description: optionalRawString(input.description),
                due_on: optionalString(input.dueOn),
            }),
            accessToken,
            fetcher,
        });
    },
    delete_milestone(input, { accessToken, fetcher }) {
        return deleteMilestone(input, accessToken, fetcher);
    },
    get_issue_comment(input, { accessToken, fetcher }) {
        return githubRequestJson({
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/comments/${String(input.commentId)}`,
            accessToken,
            fetcher,
        });
    },
    update_issue_comment(input, { accessToken, fetcher }) {
        return githubRequestJson({
            method: "PATCH",
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/comments/${String(input.commentId)}`,
            body: {
                body: String(input.body),
            },
            accessToken,
            fetcher,
        });
    },
    delete_issue_comment(input, { accessToken, fetcher }) {
        return deleteIssueComment(input, accessToken, fetcher);
    },
    get_label(input, { accessToken, fetcher }) {
        return githubRequestJson({
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/labels/${encodeURIComponent(String(input.name))}`,
            accessToken,
            fetcher,
        });
    },
    update_label(input, { accessToken, fetcher }) {
        return updateLabel(input, accessToken, fetcher);
    },
    delete_label(input, { accessToken, fetcher }) {
        return deleteLabel(input, accessToken, fetcher);
    },
    list_assignees(input, { accessToken, fetcher }) {
        return listAssignees(input, accessToken, fetcher);
    },
    create_issue_reaction(input, { accessToken, fetcher }) {
        return githubRequestJson({
            method: "POST",
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/reactions`,
            body: {
                content: String(input.content),
            },
            accessToken,
            fetcher,
        });
    },
    create_issue_comment_reaction(input, { accessToken, fetcher }) {
        return githubRequestJson({
            method: "POST",
            path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/comments/${String(input.commentId)}/reactions`,
            body: {
                content: String(input.content),
            },
            accessToken,
            fetcher,
        });
    },
};
async function listRepositoryIssues(input, accessToken, fetcher) {
    const perPage = optionalInteger(input.perPage) ?? 30;
    const issues = await githubRequestJson({
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues`,
        query: compactObject({
            state: optionalString(input.state),
            labels: Array.isArray(input.labels) ? input.labels.join(",") : undefined,
            sort: optionalString(input.sort),
            direction: optionalString(input.direction),
            since: optionalString(input.since),
            per_page: perPage,
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return {
        // The raw GitHub page mixes issues and pull requests; filtering PRs out
        // destroys the only pagination signal page-number callers have (the raw
        // page length). `pageInfo.fetched` preserves it: a caller must continue
        // paginating while `fetched` equals `perPage`, even when `issues` comes
        // back short or empty.
        issues: issues.filter((issue) => issue.pull_request == null),
        pageInfo: { fetched: issues.length },
    };
}
async function listRepositoryLabels(input, accessToken, fetcher) {
    const labels = await githubRequestJson({
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/labels`,
        query: compactObject({
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { labels };
}
async function listIssueLabels(input, accessToken, fetcher) {
    const labels = await githubRequestJson({
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/labels`,
        query: compactObject({
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { labels };
}
async function addIssueLabels(input, accessToken, fetcher) {
    const labels = await githubRequestJson({
        method: "POST",
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/labels`,
        body: {
            labels: input.labels.map(String),
        },
        accessToken,
        fetcher,
    });
    return { labels };
}
async function setIssueLabels(input, accessToken, fetcher) {
    const labels = await githubRequestJson({
        method: "PUT",
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/labels`,
        body: {
            labels: Array.isArray(input.labels) ? input.labels.map(String) : [],
        },
        accessToken,
        fetcher,
    });
    return { labels };
}
async function removeIssueLabel(input, accessToken, fetcher) {
    const labels = await githubRequestJson({
        method: "DELETE",
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/labels/${encodeURIComponent(String(input.label))}`,
        accessToken,
        fetcher,
    });
    return { labels };
}
async function clearIssueLabels(input, accessToken, fetcher) {
    await githubRequestNoContent({
        method: "DELETE",
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/labels`,
        accessToken,
        fetcher,
    });
    return { ok: true };
}
async function lockIssue(input, accessToken, fetcher) {
    await githubRequestNoContent({
        method: "PUT",
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/lock`,
        body: compactObject({
            lock_reason: optionalString(input.lockReason),
        }),
        accessToken,
        fetcher,
    });
    return { locked: true };
}
async function unlockIssue(input, accessToken, fetcher) {
    await githubRequestNoContent({
        method: "DELETE",
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/lock`,
        accessToken,
        fetcher,
    });
    return { locked: false };
}
async function listIssueComments(input, accessToken, fetcher) {
    const comments = await githubRequestJson({
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/comments`,
        query: compactObject({
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { comments };
}
async function searchIssuesAndPullRequests(input, accessToken, fetcher) {
    const response = await githubRequestJson({
        path: "/search/issues",
        query: compactObject({
            q: buildIssueAndPullRequestSearchQuery(input),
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
async function listIssueTimelineEvents(input, accessToken, fetcher) {
    const events = await githubRequestJson({
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/timeline`,
        query: compactObject({
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { events };
}
async function listIssueEvents(input, accessToken, fetcher) {
    const events = await githubRequestJson({
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/${String(input.issueNumber)}/events`,
        query: compactObject({
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { events };
}
async function listRepositoryIssueEvents(input, accessToken, fetcher) {
    const events = await githubRequestJson({
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/events`,
        query: compactObject({
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { events };
}
async function listMilestones(input, accessToken, fetcher) {
    const milestones = await githubRequestJson({
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/milestones`,
        query: compactObject({
            state: optionalString(input.state),
            sort: optionalString(input.sort),
            direction: optionalString(input.direction),
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { milestones };
}
async function deleteMilestone(input, accessToken, fetcher) {
    await githubRequestNoContent({
        method: "DELETE",
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/milestones/${String(input.milestoneNumber)}`,
        accessToken,
        fetcher,
    });
    return { ok: true };
}
async function deleteIssueComment(input, accessToken, fetcher) {
    await githubRequestNoContent({
        method: "DELETE",
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/issues/comments/${String(input.commentId)}`,
        accessToken,
        fetcher,
    });
    return { ok: true };
}
async function updateLabel(input, accessToken, fetcher) {
    const color = optionalRawString(input.color);
    if (color !== undefined && !/^[0-9a-fA-F]{6}$/u.test(color)) {
        throw new ProviderRequestError(400, "color must be a 6-character hex color without #");
    }
    return githubRequestJson({
        method: "PATCH",
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/labels/${encodeURIComponent(String(input.name))}`,
        body: compactObject({
            new_name: optionalRawString(input.newName),
            color,
            description: optionalRawString(input.description),
        }),
        accessToken,
        fetcher,
    });
}
async function deleteLabel(input, accessToken, fetcher) {
    await githubRequestNoContent({
        method: "DELETE",
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/labels/${encodeURIComponent(String(input.name))}`,
        accessToken,
        fetcher,
    });
    return { ok: true };
}
async function listAssignees(input, accessToken, fetcher) {
    const assignees = await githubRequestJson({
        path: `/repos/${encodeURIComponent(String(input.owner))}/${encodeURIComponent(String(input.repo))}/assignees`,
        query: compactObject({
            per_page: optionalInteger(input.perPage),
            page: optionalInteger(input.page),
        }),
        accessToken,
        fetcher,
    });
    return { assignees };
}

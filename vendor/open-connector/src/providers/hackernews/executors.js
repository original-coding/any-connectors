import { optionalBoolean, optionalInteger, positiveInteger, requiredString } from "../../core/cast.js";
import { defineProviderExecutors } from "../provider-executors.js";
import { defineProviderProxy } from "../provider-proxy.js";
import { readProviderJson, setSearchParams } from "../provider-runtime.js";
const service = "hackernews";
const firebaseBaseUrl = "https://hacker-news.firebaseio.com/v0";
const algoliaBaseUrl = "https://hn.algolia.com/api/v1";
const maxTruncatedTextLength = 500;
/**
 * Action names implemented by the Hacker News provider.
 */
/**
 * Hacker News action handlers backed by public Firebase and Algolia endpoints.
 */
const hackernewsActionHandlers = {
    get_ask_stories(input, context) {
        return getStoryIdList("askstories", input, context.fetcher, false);
    },
    get_best_stories(input, context) {
        return getStoryIdList("beststories", input, context.fetcher, true);
    },
    get_item(input, context) {
        return getItem(input, context.fetcher);
    },
    get_item_with_id(input, context) {
        return getItemWithId(input, context.fetcher);
    },
    get_job_stories(input, context) {
        return getStoryIdList("jobstories", input, context.fetcher, false);
    },
    get_latest_posts(input, context) {
        return getLatestPosts(input, context.fetcher);
    },
    get_max_item_id(input, context) {
        return getMaxItemId(input, context.fetcher);
    },
    get_new_stories(input, context) {
        return getStoryIdList("newstories", input, context.fetcher, true);
    },
    get_show_stories(input, context) {
        return getStoryIdList("showstories", input, context.fetcher, false);
    },
    get_top_stories(input, context) {
        return getStoryIdList("topstories", input, context.fetcher, true);
    },
    get_updates(input, context) {
        return getUpdates(input, context.fetcher);
    },
    get_user(input, context) {
        return getUser(input, context.fetcher);
    },
    get_user_by_username(input, context) {
        return getUserByUsername(input, context.fetcher);
    },
    search_posts(input, context) {
        return searchPosts(input, context.fetcher);
    },
};
export const executors = defineProviderExecutors({
    service,
    handlers: hackernewsActionHandlers,
    createContext(_context, fetcher) {
        return { fetcher };
    },
});
async function getStoryIdList(feed, input, fetcher, includeCount) {
    const storyIds = await requestFirebase(`${feed}.json`, fetcher, readPrettyQuery(input));
    return includeCount ? { story_ids: storyIds, count: storyIds.length } : { story_ids: storyIds };
}
async function getItem(input, fetcher) {
    return requestFirebase(`item/${positiveInteger(input.id, "id")}.json`, fetcher, readPrettyQuery(input));
}
async function getItemWithId(input, fetcher) {
    const itemId = positiveInteger(input.item_id, "item_id");
    const rootItem = await fetchFirebaseItem(itemId, fetcher);
    if (!rootItem) {
        return {
            found: false,
            error_message: `item not found: ${itemId}`,
        };
    }
    return {
        found: true,
        item: await buildTreeItem(rootItem, {
            storyId: await resolveStoryId(rootItem, fetcher),
            maxDepth: optionalInteger(input.max_depth) ?? 2,
            maxChildren: optionalInteger(input.max_children) ?? 10,
            truncateText: optionalBoolean(input.truncate_text) ?? true,
        }, fetcher),
    };
}
async function getLatestPosts(input, fetcher) {
    return requestAlgolia("search_by_date", fetcher, {
        page: String(optionalInteger(input.page) ?? 0),
        tags: readOptionalTags(input.tags),
        hitsPerPage: String(toHitsPerPage(optionalInteger(input.size), 5)),
    });
}
async function getMaxItemId(input, fetcher) {
    return {
        max_item_id: await requestFirebase("maxitem.json", fetcher, readPrettyQuery(input)),
    };
}
async function getUpdates(input, fetcher) {
    return requestFirebase("updates.json", fetcher, readPrettyQuery(input));
}
async function getUser(input, fetcher) {
    const user = await requestFirebase(`user/${encodeURIComponent(requiredString(input.username, "username"))}.json`, fetcher, readPrettyQuery(input));
    if (!user) {
        return null;
    }
    return {
        username: user.id,
        karma: user.karma,
        about: user.about,
    };
}
async function getUserByUsername(input, fetcher) {
    return requestFirebase(`user/${encodeURIComponent(requiredString(input.username, "username"))}.json`, fetcher, readPrettyQuery(input));
}
async function searchPosts(input, fetcher) {
    return requestAlgolia("search", fetcher, {
        query: requiredString(input.query, "query"),
        page: String(optionalInteger(input.page) ?? 0),
        tags: readOptionalTags(input.tags),
        hitsPerPage: String(toHitsPerPage(optionalInteger(input.size), 5)),
    });
}
async function buildTreeItem(item, options, fetcher) {
    const childIds = Array.isArray(item.kids) ? item.kids.filter((id) => Number.isInteger(id)) : [];
    const storyId = options.storyId ?? (item.type === "story" || item.type === "poll" ? item.id : undefined);
    const baseItem = {
        id: item.id,
        type: item.type,
        url: item.url,
        text: item.text ? maybeTruncateText(item.text, options.truncateText) : undefined,
        title: item.title,
        author: item.by,
        points: item.score,
        options: item.parts,
        story_id: storyId,
        parent_id: item.parent,
        created_at: typeof item.time === "number" ? new Date(item.time * 1000).toISOString() : undefined,
        created_at_i: item.time,
    };
    if (childIds.length === 0) {
        return baseItem;
    }
    if (options.maxDepth <= 0) {
        return {
            ...baseItem,
            children: [],
            children_shown: 0,
            max_depth_reached: true,
            children_truncated: false,
            total_children_count: childIds.length,
        };
    }
    const limitedChildIds = childIds.slice(0, options.maxChildren);
    const childItems = (await Promise.all(limitedChildIds.map(async (childId) => {
        const child = await fetchFirebaseItem(childId, fetcher);
        return child
            ? buildTreeItem(child, {
                storyId,
                maxDepth: options.maxDepth - 1,
                maxChildren: options.maxChildren,
                truncateText: options.truncateText,
            }, fetcher)
            : null;
    }))).filter((child) => child != null);
    return {
        ...baseItem,
        children: childItems,
        children_shown: childItems.length,
        max_depth_reached: false,
        children_truncated: childIds.length > limitedChildIds.length,
        total_children_count: childIds.length,
    };
}
async function resolveStoryId(item, fetcher) {
    if (item.type === "story" || item.type === "poll") {
        return item.id;
    }
    if (item.type !== "comment" || typeof item.parent !== "number") {
        return undefined;
    }
    let currentParentId = item.parent;
    for (let depth = 0; depth < 32; depth += 1) {
        const parent = await fetchFirebaseItem(currentParentId, fetcher);
        if (!parent)
            return undefined;
        if (parent.type === "story" || parent.type === "poll")
            return parent.id;
        if (parent.type !== "comment" || typeof parent.parent !== "number")
            return undefined;
        currentParentId = parent.parent;
    }
    return undefined;
}
async function fetchFirebaseItem(id, fetcher) {
    return requestFirebase(`item/${id}.json`, fetcher);
}
async function requestFirebase(path, fetcher, query) {
    const url = new URL(`${firebaseBaseUrl}/${path}`);
    setSearchParams(url, query ?? {});
    return readProviderJson(await fetcher(url), "hackernews firebase");
}
async function requestAlgolia(path, fetcher, query) {
    const url = new URL(`${algoliaBaseUrl}/${path}`);
    setSearchParams(url, query);
    return readProviderJson(await fetcher(url), "hackernews algolia");
}
function readPrettyQuery(input) {
    return input.print === "pretty" ? { print: "pretty" } : undefined;
}
function readOptionalTags(value) {
    if (!Array.isArray(value) || value.length === 0) {
        return undefined;
    }
    const tags = value.filter((tag) => typeof tag === "string" && tag.length > 0);
    return tags.length > 0 ? tags.join(",") : undefined;
}
function toHitsPerPage(value, fallback) {
    if (value == null)
        return fallback;
    if (value <= 0)
        return 20;
    return value;
}
function maybeTruncateText(value, truncate) {
    if (!truncate || value.length <= maxTruncatedTextLength) {
        return value;
    }
    return value.slice(0, maxTruncatedTextLength);
}
export const proxy = defineProviderProxy({
    service,
    baseUrl: "https://hacker-news.firebaseio.com/v0",
    auth: { type: "none" },
});

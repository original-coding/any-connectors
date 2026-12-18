import MiniSearch from "minisearch";
const indexFields = ["service", "name", "description"];
const storeFields = ["id", "service", "name", "description"];
const DEFAULT_ACTION_SEARCH_BOOST = {
    service: 3,
    name: 2,
    description: 1,
};
export const DEFAULT_ACTION_SEARCH_FUZZY = 0.1;
export const DEFAULT_ACTION_SEARCH_LIMIT = 20;
const stopWords = new Set([
    "i",
    "me",
    "my",
    "myself",
    "we",
    "our",
    "ours",
    "ourselves",
    "you",
    "your",
    "yours",
    "yourself",
    "yourselves",
    "he",
    "him",
    "his",
    "himself",
    "she",
    "her",
    "hers",
    "herself",
    "it",
    "its",
    "itself",
    "they",
    "them",
    "their",
    "theirs",
    "themselves",
    "what",
    "which",
    "who",
    "whom",
    "this",
    "that",
    "these",
    "those",
    "am",
    "is",
    "are",
    "was",
    "were",
    "be",
    "been",
    "being",
    "have",
    "has",
    "had",
    "having",
    "do",
    "does",
    "did",
    "doing",
    "a",
    "an",
    "the",
    "and",
    "but",
    "if",
    "or",
    "because",
    "as",
    "until",
    "while",
    "of",
    "at",
    "by",
    "for",
    "with",
    "about",
    "against",
    "between",
    "into",
    "through",
    "during",
    "before",
    "after",
    "above",
    "below",
    "to",
    "from",
    "up",
    "down",
    "in",
    "out",
    "on",
    "off",
    "over",
    "under",
    "again",
    "further",
    "then",
    "once",
    "here",
    "there",
    "when",
    "where",
    "why",
    "how",
    "all",
    "any",
    "both",
    "each",
    "few",
    "more",
    "most",
    "other",
    "some",
    "such",
    "no",
    "nor",
    "not",
    "only",
    "own",
    "same",
    "than",
    "too",
    "very",
    "can",
    "will",
    "just",
    "should",
    "now",
    "please",
    "via",
    "using",
    "kindly",
    "let",
    "know",
    "want",
    "need",
    "new",
    "would",
    "could",
    "so",
    "right",
    "tell",
]);
const querySynonyms = {
    mail: ["mail", "email"],
    email: ["email", "mail"],
    msg: ["msg", "message"],
    message: ["message", "msg"],
    doc: ["doc", "document"],
    document: ["document", "doc"],
    repo: ["repo", "repository"],
    repository: ["repository", "repo"],
};
const miniSearchOptions = {
    idField: "id",
    fields: [...indexFields],
    storeFields: [...storeFields],
    processTerm: indexProcessTerm,
};
export function toActionSearchDocument(action) {
    return {
        id: action.id,
        service: action.service,
        name: action.name,
        description: action.description,
    };
}
export function buildActionSearchIndex(actions) {
    const index = new MiniSearch(miniSearchOptions);
    index.addAll(Array.from(actions, toActionSearchDocument));
    return index;
}
export function createActionSearchIndexProvider(actions) {
    let indexPromise;
    return {
        get() {
            if (!indexPromise) {
                const building = Promise.resolve().then(() => buildActionSearchIndex(actions));
                building.catch(() => {
                    if (indexPromise === building) {
                        indexPromise = undefined;
                    }
                });
                indexPromise = building;
            }
            return indexPromise;
        },
    };
}
export function searchActions(index, query, options = {}) {
    const { limit = DEFAULT_ACTION_SEARCH_LIMIT, fuzzy = DEFAULT_ACTION_SEARCH_FUZZY, prefix = true, service, acceptsAction, } = options;
    const results = index.search(query, {
        fuzzy,
        prefix,
        combineWith: "OR",
        boost: DEFAULT_ACTION_SEARCH_BOOST,
        weights: { fuzzy: 0.5, prefix: 0.1 },
        processTerm: searchProcessTerm,
        filter: service || acceptsAction
            ? (result) => (!service || result.service === service) && (!acceptsAction || acceptsAction(result.id))
            : undefined,
    });
    return results.slice(0, limit).map(toActionSearchResult);
}
function normalizeTerm(term) {
    return term.toLowerCase();
}
function indexProcessTerm(term) {
    const normalized = normalizeTerm(term);
    return stopWords.has(normalized) ? null : normalized;
}
function searchProcessTerm(term) {
    const normalized = normalizeTerm(term);
    if (stopWords.has(normalized)) {
        return null;
    }
    const synonyms = querySynonyms[normalized];
    return synonyms ? [...synonyms] : normalized;
}
function toActionSearchResult(result) {
    return {
        id: result.id,
        service: result.service,
        name: result.name,
        description: result.description,
    };
}

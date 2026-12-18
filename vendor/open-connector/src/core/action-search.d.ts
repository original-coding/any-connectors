import MiniSearch from "minisearch";
/**
 * The subset of an action that is indexed and returned in search results.
 */
export interface ActionSearchDocument {
    id: string;
    service: string;
    name: string;
    description: string;
}
interface ActionSearchOptions {
    limit?: number;
    fuzzy?: number;
    prefix?: boolean;
    service?: string;
    acceptsAction?: (actionId: string) => boolean;
}
export interface ActionSearchIndexProvider {
    get(): Promise<MiniSearch<ActionSearchDocument>>;
}
export declare const DEFAULT_ACTION_SEARCH_FUZZY = 0.1;
export declare const DEFAULT_ACTION_SEARCH_LIMIT = 20;
export declare function toActionSearchDocument(action: ActionSearchDocument): ActionSearchDocument;
export declare function buildActionSearchIndex(actions: Iterable<ActionSearchDocument>): MiniSearch<ActionSearchDocument>;
export declare function createActionSearchIndexProvider(actions: Iterable<ActionSearchDocument>): ActionSearchIndexProvider;
export declare function searchActions(index: MiniSearch<ActionSearchDocument>, query: string, options?: ActionSearchOptions): ActionSearchDocument[];
export {};

export interface ResponseCachePolicy {
    cacheControl: string;
    vary?: string;
}
export declare function getResponseCachePolicy(method: string, path: string, status: number, dynamicCatalog?: boolean): ResponseCachePolicy | undefined;

export interface ResponseCachePolicy {
    cacheControl: string;
    cloudflareCdnCacheControl?: string;
    vary?: string;
}
export declare function getResponseCachePolicy(method: string, path: string, status: number, explicitLocale?: boolean, dynamicCatalog?: boolean): ResponseCachePolicy | undefined;

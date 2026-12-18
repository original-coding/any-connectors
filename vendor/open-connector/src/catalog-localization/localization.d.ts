import type { CatalogProviderMetadata } from "../catalog-store.ts";
import type { ProviderSetupLabels } from "../core/provider-setup.ts";
export type CatalogLocale = "en" | "zh-CN";
export declare const catalogSetupLabels: Record<CatalogLocale, ProviderSetupLabels | undefined>;
/** Explicit locale wins over weighted language preferences; unsupported locales use English. */
export declare function resolveCatalogLocale(locale?: string, acceptLanguage?: string): CatalogLocale;
/** Creates a display-only projection; action contracts and authentication mechanics retain their original values. */
export declare function localizeProvider<T extends CatalogProviderMetadata>(provider: T, locale: CatalogLocale): T & {
    categoryDisplayNames?: Record<string, string>;
};

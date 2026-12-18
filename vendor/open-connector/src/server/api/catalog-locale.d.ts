import type { CatalogLocale } from "../../catalog-localization/localization.ts";
import type { Context } from "hono";
/** Selects one display language for all metadata in a catalog response. */
export declare function catalogLocale(context: Context): CatalogLocale;

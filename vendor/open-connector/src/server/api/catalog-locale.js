import { resolveCatalogLocale } from "../../catalog-localization/localization.js";
/** Selects one display language for all metadata in a catalog response. */
export function catalogLocale(context) {
    const locale = resolveCatalogLocale(context.req.query("locale"), context.req.header("Accept-Language"));
    context.header("Content-Language", locale);
    return locale;
}

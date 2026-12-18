export declare const oauthCompletionStrings: {
    en: {
        badge: string;
        title: string;
        body: string;
        closeButton: string;
        autoClose: string;
        manualClose: string;
        checkingTitle: string;
        checking: string;
        signIn: string;
        login: string;
        retry: string;
        missing: string;
        retrying: string;
        waiting: string;
        failed: string;
        network: string;
        notFound: string;
        forbidden: string;
        refusedBadge: string;
        cancelledTitle: string;
        refusedTitle: string;
        refusedBody: string;
    };
    "zh-CN": {
        badge: string;
        title: string;
        body: string;
        closeButton: string;
        autoClose: string;
        manualClose: string;
        checkingTitle: string;
        checking: string;
        signIn: string;
        login: string;
        retry: string;
        missing: string;
        retrying: string;
        waiting: string;
        failed: string;
        network: string;
        notFound: string;
        forbidden: string;
        refusedBadge: string;
        cancelledTitle: string;
        refusedTitle: string;
        refusedBody: string;
    };
    "zh-TW": {
        badge: string;
        title: string;
        body: string;
        closeButton: string;
        autoClose: string;
        manualClose: string;
        checkingTitle: string;
        checking: string;
        signIn: string;
        login: string;
        retry: string;
        missing: string;
        retrying: string;
        waiting: string;
        failed: string;
        network: string;
        notFound: string;
        forbidden: string;
        refusedBadge: string;
        cancelledTitle: string;
        refusedTitle: string;
        refusedBody: string;
    };
    ja: {
        badge: string;
        title: string;
        body: string;
        closeButton: string;
        autoClose: string;
        manualClose: string;
        checkingTitle: string;
        checking: string;
        signIn: string;
        login: string;
        retry: string;
        missing: string;
        retrying: string;
        waiting: string;
        failed: string;
        network: string;
        notFound: string;
        forbidden: string;
        refusedBadge: string;
        cancelledTitle: string;
        refusedTitle: string;
        refusedBody: string;
    };
    fr: {
        badge: string;
        title: string;
        body: string;
        closeButton: string;
        autoClose: string;
        manualClose: string;
        checkingTitle: string;
        checking: string;
        signIn: string;
        login: string;
        retry: string;
        missing: string;
        retrying: string;
        waiting: string;
        failed: string;
        network: string;
        notFound: string;
        forbidden: string;
        refusedBadge: string;
        cancelledTitle: string;
        refusedTitle: string;
        refusedBody: string;
    };
    ru: {
        badge: string;
        title: string;
        body: string;
        closeButton: string;
        autoClose: string;
        manualClose: string;
        checkingTitle: string;
        checking: string;
        signIn: string;
        login: string;
        retry: string;
        missing: string;
        retrying: string;
        waiting: string;
        failed: string;
        network: string;
        notFound: string;
        forbidden: string;
        refusedBadge: string;
        cancelledTitle: string;
        refusedTitle: string;
        refusedBody: string;
    };
};
export declare const oauthCompletionStyles = "\n:root {\n  --background: hsl(0 0% 100%);\n  --foreground: hsl(222.2 84% 4.9%);\n  --card: hsl(0 0% 100%);\n  --card-foreground: hsl(222.2 84% 4.9%);\n  --muted: hsl(210 40% 96.1%);\n  --muted-foreground: hsl(215.4 16.3% 46.9%);\n  --border: hsl(214.3 31.8% 91.4%);\n  --primary: hsl(222.2 47.4% 11.2%);\n  --primary-foreground: hsl(210 40% 98%);\n  --ring: hsl(222.2 84% 4.9%);\n}\n* {\n  box-sizing: border-box;\n}\nbody {\n  min-height: 100vh;\n  margin: 0;\n  display: grid;\n  place-items: center;\n  padding: 24px;\n  background: var(--background);\n  color: var(--foreground);\n  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif;\n}\n.card {\n  width: min(100%, 420px);\n  padding: 24px;\n  border: 1px solid var(--border);\n  border-radius: 12px;\n  background: var(--card);\n  color: var(--card-foreground);\n  box-shadow: 0 1px 2px hsl(222.2 84% 4.9% / 0.04), 0 12px 32px hsl(222.2 84% 4.9% / 0.08);\n}\n.header {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n.badge {\n  width: fit-content;\n  display: inline-flex;\n  align-items: center;\n  border: 1px solid transparent;\n  border-radius: 999px;\n  padding: 2px 10px;\n  background: var(--primary);\n  color: var(--primary-foreground);\n  font-size: 12px;\n  font-weight: 600;\n  line-height: 20px;\n}\nh1 {\n  margin: 0;\n  font-size: 20px;\n  line-height: 28px;\n  font-weight: 600;\n}\np {\n  margin: 0;\n  color: var(--muted-foreground);\n  font-size: 14px;\n  line-height: 22px;\n}\ncode {\n  border-radius: 6px;\n  background: var(--muted);\n  padding: 2px 6px;\n  color: var(--foreground);\n  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, \"Liberation Mono\", monospace;\n  font-size: 13px;\n}\n.actions {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  flex-wrap: wrap;\n  margin-top: 24px;\n}\n.button {\n  appearance: none;\n  border: 1px solid var(--border);\n  border-radius: 8px;\n  background: var(--card);\n  color: var(--foreground);\n  padding: 8px 14px;\n  font: inherit;\n  font-size: 14px;\n  font-weight: 500;\n  line-height: 20px;\n  cursor: pointer;\n}\n.button:focus-visible {\n  outline: 2px solid var(--ring);\n  outline-offset: 2px;\n}\n.button:hover {\n  background: var(--muted);\n}\n.close-note {\n  font-size: 12px;\n  line-height: 18px;\n}\n\n[hidden]{display:none!important}\n.button:disabled{opacity:.5;cursor:wait}\na.button{text-decoration:none}\n.actions{justify-content:flex-start}\n";
export declare const oauthCompletionLocaleScript = "const pick=()=>{try{const stored=localStorage.getItem(\"oomol-connect.lang\");if(Object.hasOwn(STR,stored))return stored;}catch{}const langs=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||\"en\"];for(const raw of langs){const l=String(raw).toLowerCase();if(l.startsWith(\"zh\"))return (!l.includes(\"hans\")&&(l.includes(\"tw\")||l.includes(\"hk\")||l.includes(\"mo\")||l.includes(\"hant\")))?\"zh-TW\":\"zh-CN\";const primary=l.split(\"-\")[0];if(STR[raw])return raw;if(STR[primary])return primary;}return \"en\";};";
/** Seconds the OAuth completion page counts down before it tries to close its window. */
export declare const DEFAULT_OAUTH_CLOSE_DELAY_SECONDS = 5;
export declare function renderOAuthCompletionPage(service: string, closeDelaySeconds?: number): string;
/** The `type` of the message a refusal page posts to the window that opened it. */
export declare const oauthRefusedType = "oauth.refused";
/**
 * Reads the origins a refusal page may post its result to: a comma-separated
 * list of exact HTTP(S) origins. `*` and anything that is not an origin are
 * rejected, so the result can never be broadcast to an arbitrary opener.
 */
export declare function parseOAuthResultOrigins(value: string | undefined): string[];
/**
 * The same rules for origins given as a list, such as the `oauthResultOrigins`
 * runtime option: blank entries are skipped and duplicates dropped; anything
 * that is not an exact http(s) origin, `*` included, throws.
 */
export declare function normalizeOAuthResultOrigins(entries: readonly string[]): string[];
/** A provider error code that is safe to echo: short and code-shaped, else `provider_error`. */
export declare function oauthProviderErrorCode(providerError: string): string;
export interface OAuthRefusedPageInput {
    /** The provider's error code, already passed through `oauthProviderErrorCode`. */
    code: string;
    /** The state of the refused authorization; set only when this callback ended a pending one. */
    state?: string;
    /** Origins allowed to receive the result; empty means the page posts nothing. */
    resultOrigins: readonly string[];
    closeDelaySeconds?: number;
}
/**
 * The page a provider's refusal lands on when the authorization has no return
 * address. When this window was opened by a page on an allowed origin, it
 * posts `{ type: "oauth.refused", status, code, state }` to that origin only;
 * either way the shared countdown closes it after `closeDelaySeconds`. Success is never
 * reported this way: the opener learns it from its own server.
 */
export declare function renderOAuthRefusedPage(input: OAuthRefusedPageInput): string;

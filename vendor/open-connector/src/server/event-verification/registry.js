/**
 * Channel services that expose `POST /v1/providers/{service}/events/verify`.
 *
 * This map is the single list of verifiable channels: the route dispatches
 * through it and the auth middleware exempts exactly these paths from the
 * admin/runtime token. Each verifier loads on first use, so a runtime that never
 * verifies a channel never loads its protocol code (or jose, for Teams).
 */
const channelEventVerifiers = {
    slackbot: async () => (await import("./slackbot.js")).slackbotEventVerifier,
    microsoft_teams_bot: async () => (await import("./microsoft-teams-bot.js")).microsoftTeamsBotEventVerifier,
    feishu_app_bot: async () => (await import("./feishu-app-bot.js")).feishuAppBotEventVerifier,
};
/** Every registered channel with its verifier loader, in registration order. */
export function listChannelEventVerifiers() {
    return Object.entries(channelEventVerifiers);
}
/**
 * Whether a request targets a registered channel's verify route. That route checks
 * the dedicated event verification token itself, so the global admin/runtime
 * middleware must let it through; unregistered services stay behind normal auth.
 */
export function isChannelEventVerifyRequest(path, method) {
    const service = /^\/v1\/providers\/([^/]+)\/events\/verify$/.exec(path)?.[1];
    return method === "POST" && service !== undefined && Object.hasOwn(channelEventVerifiers, service);
}

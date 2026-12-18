import type { BotFrameworkActivityInput, BotFrameworkActivityResult } from "../../triggers/sources/teams-bot-token.ts";
import type { ChannelEventVerifier } from "./contract.ts";
export type TeamsBotEventVerificationResult = BotFrameworkActivityResult | {
    valid: false;
    reason: "body_too_large";
};
/**
 * Bot Framework authenticates the sender with a bearer token whose audience is
 * the bot's Application (client) ID on the selected connection. The token does
 * not sign the activity body; only its serviceUrl is bound to the token.
 */
export declare const microsoftTeamsBotEventVerifier: ChannelEventVerifier<string>;
/** Verifies an inbound Teams activity request within the shared event body limit. */
export declare function verifyTeamsBotEventRequest(input: BotFrameworkActivityInput): Promise<TeamsBotEventVerificationResult>;

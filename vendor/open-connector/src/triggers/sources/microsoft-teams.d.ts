import type { CreateEventSource, EventSource, UpdateEventSource } from "./configuration.ts";
import type { EventSourceDefinition } from "./definition.ts";
/**
 * One Azure Bot registration delivers every activity to its messaging endpoint,
 * so a Source belongs to one Teams Bot connection and is verified with the
 * Bot Framework token on each request rather than a stored secret.
 */
export declare const microsoftTeamsBot: EventSourceDefinition<CreateEventSource, UpdateEventSource, Pick<EventSource, "appId" | "manageSubscriptions" | "verificationTokenConfigured" | "encryptKeyConfigured" | "signingSecretConfigured" | "verifiedAt" | "tenantId">>;

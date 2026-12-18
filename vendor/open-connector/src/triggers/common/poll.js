export const maximumPollCheckpointBytes = 64 * 1024;
export const maximumPollDedupeKeyBytes = 1024;
export const maximumPollEventsPerPage = 100;
export function eventsPollOutputs(events) {
    return { events: events.map((event) => event.payload) };
}
export class PollConnectionError extends Error {
    name = "PollConnectionError";
}
export class PermanentPollError extends Error {
    name = "PermanentPollError";
}
export class TransientPollError extends Error {
    name = "TransientPollError";
}

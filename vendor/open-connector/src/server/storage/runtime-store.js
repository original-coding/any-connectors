export const DEFAULT_RUN_LIMIT = 5_000;
export function encodeRunLogCursor(run) {
    return encodeURIComponent(JSON.stringify({ startedAt: run.startedAt, id: run.id }));
}
export function decodeRunLogCursor(cursor) {
    if (cursor === undefined || cursor === "") {
        return undefined;
    }
    const value = JSON.parse(decodeURIComponent(cursor));
    if (typeof value.startedAt !== "string" || typeof value.id !== "string") {
        throw new Error("Invalid run log cursor.");
    }
    return {
        startedAt: value.startedAt,
        id: value.id,
    };
}

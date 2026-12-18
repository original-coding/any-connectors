// Identifier grammars shared by the edge and its console adapters.
//
// They mirror the runtime: provider/custom-MCP services are
// `[a-z0-9_-]{1,100}` and actions are `<service>.<tool>` where a custom MCP
// tool name is `[A-Za-z0-9_.-]{1,128}`. Callers decode path segments before
// testing these anchored patterns, so encoded slashes and dot segments are
// rejected while valid names such as `get-item` or `sum.v1` pass through.

export const SERVICE_ID = /^[a-z0-9_-]{1,100}$/;
export const ACTION_ID = /^[a-z0-9_-]{1,100}\.[A-Za-z0-9_.-]{1,128}$/;

export function isServiceId(value) {
  return typeof value === "string" && SERVICE_ID.test(value);
}

export function isActionId(value) {
  return typeof value === "string" && ACTION_ID.test(value);
}

import type { ActionDefinition, ActionExecutor, ExecutionContext, ExecutionResult } from "./types.ts";
export declare const unavailableActionExecutor: ActionExecutor;
/**
 * Validate input and run a local executor for an action.
 *
 * When `executor` is undefined, the action is treated as catalog-only and a
 * stable `executor_unavailable` error is returned.
 */
export declare function executeAction(action: ActionDefinition, executor: ActionExecutor | undefined, input: unknown, context: ExecutionContext): Promise<ExecutionResult>;

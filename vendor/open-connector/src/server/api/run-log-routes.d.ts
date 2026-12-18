import type { ActionRunner } from "../actions/action-runner.ts";
import { Hono } from "hono";
interface RunLogRoutesOptions {
    actions: ActionRunner;
}
/** Action execution run log query and inspection routes. */
export declare function createRunLogRoutes({ actions }: RunLogRoutesOptions): Hono;
export {};

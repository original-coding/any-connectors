import type { ProviderActionHandlerSubset } from "../provider-executors.ts";
import type { GitHubActionHandler } from "./runtime-shared.ts";
export declare const pullRequestActionHandlers: ProviderActionHandlerSubset<"github", GitHubActionHandler>;

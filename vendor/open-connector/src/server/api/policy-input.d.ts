import type { PolicyRules, TokenPolicy } from "../../core/action-policy.ts";
import type { JsonRequestBody } from "./http-utils.ts";
export declare const policyRequestMaxBytes: number;
export declare const policyRuleMaxBytes: number;
export declare const policyRuleListMaxItems: number;
export declare function readRuntimePolicyRules(body: JsonRequestBody): PolicyRules;
export declare function readTokenPolicy(body: JsonRequestBody, allowOmitted?: boolean): TokenPolicy;

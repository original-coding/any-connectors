interface SlackSignatureInput {
    timestamp: string;
    signature: string;
    rawBody: Uint8Array;
    signingSecret: string;
    now: number;
}
/** Verify Slack's timestamp and signature over the original request bytes. */
export declare function verifySlackSignature(input: SlackSignatureInput): Promise<"timestamp" | "signature" | undefined>;
export {};

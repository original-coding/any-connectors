/** Release ordinary responses immediately and SSE responses when their body ends or is cancelled. */
export declare function releaseAfterResponse(response: Response, controller: AbortController, release: () => void): Response;

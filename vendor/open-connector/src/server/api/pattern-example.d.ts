/**
 * Conservative pattern sampler for action-guide examples.
 *
 * A JSON Schema `pattern` is a validation contract; an example that does not
 * match it is rejected by the runtime. This module turns the common shapes
 * (digit runs, fixed-width identifiers, dates, times, literal prefixes, and
 * alternations of them) into a short literal that matches, and returns
 * `undefined` for constructs it cannot sample safely (lookbehind,
 * backreferences, Unicode property escapes) so the caller can fall back.
 */
/**
 * Sample a short literal that matches `pattern`, or `undefined` when the
 * pattern uses constructs this sampler does not support. Lookaheads are checked against the result, without searching for a match.
 *
 * `minLength` grows unbounded quantifiers (`+`, `*`, `{n,}`) until the sample
 * reaches the schema's minimum, when the pattern allows it. A `minLength`
 * beyond the sample bound returns `undefined` so the caller can fall back to a
 * placeholder that still honors it.
 */
export declare function samplePattern(pattern: string, options?: {
    minLength?: number;
}): string | undefined;

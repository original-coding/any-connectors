/**
 * Storage contracts for the Node OAuth 2.1 authorization server.
 *
 * Types and interfaces only: SQL and backend specifics live in the
 * sqlite/postgres/d1 runtime stores. Opaque credentials (authorization codes,
 * access tokens, refresh tokens, client secrets) reach these stores only as
 * SHA-256 digests, the same discipline as `RuntimeTokenService`.
 */
export {};

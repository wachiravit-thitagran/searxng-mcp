# Native OAuth for the SearXNG MCP fork

## Goal

Provide a **self-contained OAuth 2.1 authorization server and MCP protected resource in the same application**, without requiring an OAuth gateway, a separately deployed authorization server, or a custom cryptographic implementation.

This proposal targets the **MCP 2026-07-28 authorization profile** and retains the existing static Bearer and external-JWT resource-server modes for backwards compatibility.

## Dependencies (reuse upstream packages)

- `better-auth`: session lifecycle, password hashing, persistence and authorization infrastructure.
- `@better-auth/mcp`: OAuth provider and resource-bound MCP tokens; JWT verification/challenges via `requireMcpAuth`.
- `@better-auth/cimd`: MCP Client ID Metadata Documents (CIMD draft-00 profile).
- `@modelcontextprotocol/server`, `@modelcontextprotocol/node`: existing MCP protocol/transport.

Use **one supported authentication library**, never implement authorization-code exchange, PKCE verification, JWT signing, password hashing or token rotation by hand.

## Target interfaces

- `GET /.well-known/oauth-protected-resource/mcp`: RFC 9728 metadata for the canonical `https://<public-host>/mcp` resource.
- OAuth AS metadata: RFC 8414 discovery at the issuer's well-known path.
- `GET /api/auth/oauth2/authorize`: authorization with PKCE S256.
- `POST /api/auth/oauth2/token`: resource-bound access/refresh token exchange.
- `GET /api/auth/jwks`: issuer signing keys (provided by Better Auth).
- `GET /login` and `GET /consent`: same-origin, CSP-hardened operator pages.
- `POST /mcp`: **unauthenticated** `server/discover` and `tools/list` for capability discovery; the SDK must still reject `tools/call`, `resources/read`, privileged prompts and every other protected method without a valid access token. The authorization policy must be method-aware and must not trust the unverified `MCP-Method` header alone.
- `GET /health`: unprivileged liveness only; never expose tokens, client metadata, or user information.

Use CIMD for new clients. DCR (RFC 7591) is **off by default**, with an explicit compatibility opt-in and rate limiting. Never enable anonymous client registration merely to avoid consent. Explicit user approval is required before token issuance.

## Deployment and state

Configuration must be parameterized; **no hostnames, bucket names, user emails, passwords, or personal endpoint URLs are embedded in the repository**. Runtime secrets and persistent authorization state live outside the Git worktree.

The operator must set the canonical public HTTPS base URL, a strong signing/session secret, the database path or connection, and an allowed operator identity. Disable public account signup by default and use a separate local-only bootstrap path for the initial account. Never ship default login credentials or a prefilled login screen.

In single-instance mode an SQLite store is acceptable; to operate multiple instances or HA, use a shared supported database and shared signing/session state. Reverse proxies and tunnels must preserve the public scheme and host, while the application enforces Host/Origin checks.

## Acceptance tests

1. Clean build and existing unit/integration suites remain green in static and external-JWT modes.
2. Anonymous `server/discover` and `tools/list` work without login or session setup, but never return private data. Anonymous `tools/call` and protected methods receive `401` with a valid `resource_metadata` URL; invalid scopes receive `403`.
3. OAuth resource metadata and authorization-server discovery expose correct HTTPS URLs and PKCE S256 support.
4. Valid CIMD client: login, explicit consent, authorization code + PKCE, resource-bound access token, MCP `initialize`/`tools/list`/`tools/call`, refresh and revocation.
5. Reject method-spoofed requests (including forged headers), batched JSON-RPC containing privileged methods and tools called without authorization. Reject wrong resource audience, forged JWT, expired token, mismatched client or redirect URI, reused authorization code, wrong PKCE verifier, spoofed Host/Origin and cross-user session reuse.
6. DCR is unavailable unless explicitly enabled; if enabled, registered client credentials remain scoped to this issuer.
7. Cookies are HttpOnly/Secure/SameSite; login and consent defend against CSRF and client name spoofing; no credentials appear in response bodies/logs.
8. Deployments require persistent state and secure secrets; failure or restart does not invalidate healthy stored sessions unexpectedly.
9. Verify behavior from an actual MCP client over HTTPS before marking production-ready.

## Rollout

1. Develop and test the native provider on a feature branch.
2. Build from this fork and validate on loopback **without replacing existing production containers**.
3. Only after all gates pass, switch the deployed MCP container to the fork image and enable the public HTTPS route; retain a rollback image.
4. No external OAuth gateway is part of this architecture.

References: https://better-auth.com/docs/plugins/mcp ; https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization

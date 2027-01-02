# sse-auth Specification

## Purpose

TBD - created by archiving change add-sse-notification-infrastructure. Update Purpose after archive.

## Requirements

### Requirement: Short-lived ticket authentication for SSE endpoint

`EventSource` cannot send an `Authorization` header and the `jwt` cookie is an opaque refresh token, so the SSE subscribe endpoint SHALL authenticate connections with a short-lived signed ticket obtained from `GET /api/v1/sse/ticket`.

#### Scenario: Issue ticket for an authenticated user

- **WHEN** an authenticated client calls `GET /api/v1/sse/ticket` with a valid access JWT in the `Authorization` header
- **THEN** the system SHALL return 200 with `{ data: { ticket, expiresInSeconds } }`
- **AND** the ticket SHALL be an HS256 JWT with issuer `mi-api`, audience `mi-sse`, `purpose: 'sse'`, `userId` claim and TTL `SSE_TICKET_TTL_SECONDS` (default 60s)

#### Scenario: Reject ticket request without authentication

- **WHEN** a client calls `GET /api/v1/sse/ticket` without a valid access token
- **THEN** the system SHALL respond with HTTP 401 Unauthorized

#### Scenario: Authenticate subscribe with valid ticket

- **WHEN** a client opens `GET /api/v1/sse/subscribe?ticket=<valid-ticket>`
- **THEN** the server SHALL verify the ticket, extract the `userId` and allow the stream to proceed

#### Scenario: Reject missing or malformed ticket

- **WHEN** a client opens `/api/v1/sse/subscribe` without a ticket or with a malformed/tampered ticket
- **THEN** the system SHALL respond with HTTP 401 Unauthorized and close the connection

#### Scenario: Reject expired or wrong-audience ticket

- **WHEN** a client opens `/api/v1/sse/subscribe` with an expired ticket or a JWT issued for another audience/purpose (e.g. access JWT)
- **THEN** the system SHALL respond with HTTP 401 Unauthorized

#### Scenario: Pass userId to channel authorization and SseManager

- **WHEN** ticket validation succeeds
- **THEN** the resolved `userId` SHALL be used for channel authorization and passed to `SseManager.subscribe`

### Requirement: Client ticket exchange

The SSE client SHALL fetch a fresh ticket for each connection attempt using the authenticated HTTP client and use it as the `ticket` query parameter of the EventSource URL.

#### Scenario: Ticket fetched before connecting

- **WHEN** the shared notification stream is retained by a mounted component with an access token
- **THEN** the client SHALL call `GET /api/v1/sse/ticket`, then open `/api/v1/sse/subscribe?ticket=...&channels=...`

#### Scenario: Fresh ticket on reconnect

- **WHEN** the stream errors with a network failure and the client schedules a reconnect
- **THEN** the client SHALL fetch a new ticket before reopening the stream

#### Scenario: Auth failure stops reconnection

- **WHEN** fetching a ticket fails with HTTP 401 or 403
- **THEN** the client SHALL surface permanent error status and SHALL NOT automatically retry

### Requirement: Token expiry during long-lived connections

Long-lived SSE connections MAY outlive the access token. The stream SHALL stay authenticated by the ticket issued at connection time; when the connection drops, the client SHALL obtain a fresh ticket using the normal authenticated/refresh flow.

#### Scenario: Connection stays open while the access token expires

- **WHEN** the access token expires while an SSE stream is open
- **THEN** the server SHALL keep the stream open (the ticket was validated at connect time)

#### Scenario: Reconnect requires a fresh ticket

- **WHEN** the stream drops after the access token expired
- **THEN** the client SHALL obtain a new ticket through the authenticated/refresh flow before reconnecting

# 0006: `temporal-polyfill` is an optional peer

## Status

Accepted (M0, spike S5). No test: this spike reads only `docs/research.md`.

## Context

Temporal is TC39 Stage 4 (March 2026). Firefox 139+ and Chrome 144+ ship it. Safari stable
support is not confirmed in the research.

## Decision

- `@millwork-ts/temporal` uses the global `Temporal` when it is there.
- `temporal-polyfill` is an optional peer dependency. The docs tell Safari users to install it.
- The cache keeps the raw ISO string. A Temporal object does not survive `structuredClone`
  (ADR 0001).

## Consequences

- No polyfill cost for apps that target only Firefox and Chrome.
- Before the M4 release, check the Safari state again and update the docs.

## Evidence

- `docs/research.md`, section 3.1 (Temporal entry). Not confirmed with a test.

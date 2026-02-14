# ADR: Postgres-Backed Job Queue via Graphile Worker (Phase 1)

## Context
Phase 1 requires high reliability for critical transactions (trade execution, settlement, void, correction, ingestion) without introducing unnecessary operational complexity.

We need:
- durable at-least-once job execution,
- deduplication/uniqueness to support idempotent handlers,
- good introspection for retries/failures,
- minimal infrastructure (prefer avoiding Redis in Phase 1).

## Options considered
1. Redis + BullMQ
2. Postgres-backed queue via pg-boss
3. Postgres-backed queue via Graphile Worker

## Decision
Use **Graphile Worker** for Phase 1 background jobs.

## Consequences
- Fewer moving parts (Postgres is already required).
- Job handlers must still be idempotent and keyed; uniqueness/dedup is used as defense-in-depth.
- If we later outgrow Postgres-based scheduling throughput, we can migrate to Redis-based queues with the same handler contracts.

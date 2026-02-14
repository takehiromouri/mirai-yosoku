# ADR: Store Outcome Evidence Snapshots as Hash + Metadata (Phase 1)

## Context
Phase 1 market resolution is a manual admin workflow with **allowlisted sources**. To prevent disputes and reduce critical bugs from incorrect resolution, we need a durable, auditable record of the evidence used at resolution time.

We want:
- low operational complexity in Phase 1,
- a record that is useful for debugging and corrections,
- a path to richer storage later (object storage, screenshots, structured extraction).

## Options considered
1. Store only the evidence URL + a human note.
2. Store full fetched page contents in the database.
3. Store a **cryptographic hash** of fetched evidence + minimal metadata (and optional excerpt), with a future path to blob storage.

## Decision
Use **Option 3** in Phase 1:
- On admin resolve/correct, the server fetches each evidence URL and stores:
  - `source_url`, `source_domain`, `captured_at_utc`
  - `http_status`, `content_type`
  - `content_sha256` (hash of the full response bytes)
  - a small `body_excerpt` for quick operator inspection (non-authoritative)
- Do not require blob/object storage in Phase 1.

## Consequences
- Evidence is auditable without introducing new infrastructure.
- Excerpts may not be sufficient for legal-grade archival; Phase 2 can add blob storage keyed by `content_sha256`.
- Fetch failures must be handled explicitly: resolution should fail or require alternate evidence, not silently proceed.


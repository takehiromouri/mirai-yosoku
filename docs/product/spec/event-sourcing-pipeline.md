# Event Sourcing Pipeline (Phase 1)

Phase 1 sources new markets via **semi-automated feeds + admin approval**.

## Goals
- Provide a reliable stream of candidate events without auto-publishing risky markets.
- Prevent duplicates and low-quality/ambiguous markets from reaching users.
- Create a scalable path to automation later without rewriting the workflow.

## Inputs: event sources
Maintain an allowlisted set of sources in `event_sources`:
- Type: RSS, JSON feed, or manual “paste URL” ingestion.
- Each source has:
  - `domain` (used for allowlist enforcement)
  - categories/tags mapping
  - fetch interval (default 10 minutes)

## Candidate ingestion
Worker job `ingest.feed:{source_id}:{window}`:
- fetches new items
- normalizes title/url/published_at/summary
- computes `dedupe_hash`
- inserts `event_candidates(status='new')` if not already present

### Dedupe rules (must be deterministic)
Compute:
- `canonical_url` (strip tracking params, normalize scheme/host)
- `normalized_title` (trim, collapse whitespace)
- `date_bucket` (e.g., YYYY-MM-DD in UTC)
- `dedupe_hash = sha256(canonical_url + normalized_title + date_bucket)`

Enforce uniqueness:
- unique index on `(dedupe_hash)`

## Admin review queue
Admin UI provides:
- list/filter candidates by status/source/category
- "start review" action sets status to `reviewing` via `POST /api/admin/candidates/:id/start-review`
- decision actions:
  - approve (status `approved`)
  - reject (status `rejected`, must provide reason)

Phase 1 note:
- `snooze` is not implemented as a separate state/action in Phase 1.

## Candidate → Market conversion
From an approved candidate:
- create a market draft pre-filled with:
  - title
  - description (from summary)
  - source/publisher label
  - one initial evidence URL (candidate url) if allowlisted
- editor must:
  - define options (binary or multi-option)
  - define close_at and resolution_date
  - fill structured resolution criteria
  - pass validation checklist

## Allowlist enforcement
Domains used for candidate ingestion must also be eligible for resolution evidence unless explicitly disallowed per category.

## Failure handling
- If a source fetch fails repeatedly:
  - mark source as degraded in admin
  - auto-disable after N failures (configurable; default 20) and alert

## API mapping (Phase 1)
Admin workflows in this document must be implemented via:
- `GET /api/admin/candidates`
- `POST /api/admin/candidates/:id/start-review`
- `POST /api/admin/candidates/:id/approve`
- `POST /api/admin/candidates/:id/reject`
- `POST /api/admin/candidates/:id/convert`
- `POST /api/admin/event-sources/:id/disable`
- `POST /api/admin/event-sources/:id/enable`

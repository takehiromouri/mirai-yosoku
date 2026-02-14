# Event Sourcing Pipeline (Phase 1)

Phase 1 sources new markets via **feed ingestion + LLM draft generation + human approve/publish**.

## Goals
- Maximize breadth of candidate coverage while keeping final publish under human control.
- Preserve deterministic provenance for ingestion and settlement evidence.
- Keep ingestion resilient (retries, failure streak handling, auto-disable alerts).

## Inputs: event sources
Maintain an allowlisted set of sources in `event_sources`:
- Type: RSS or JSON feed.
- Each source has:
  - `domain` (used for allowlist enforcement)
  - `feed_url`
  - categories/tags mapping
  - fetch interval (default 10 minutes)
  - `fetch_article` (fetch canonical article text before LLM)
  - `send_to_llm` (generate market draft fields with OpenRouter)
  - `use_for_settlement`

Phase 1 default sources (actual JP feeds):
- `source:nhk:top` (RSS): `https://news.web.nhk/n-data/conf/na/rss/cat0.xml`
- `source:nhk:politics` (RSS): `https://news.web.nhk/n-data/conf/na/rss/cat4.xml`
- `source:nhk:economy` (RSS): `https://news.web.nhk/n-data/conf/na/rss/cat5.xml`
- `source:nhk:culture` (RSS): `https://news.web.nhk/n-data/conf/na/rss/cat2.xml`
- `source:nhk:sports` (RSS): `https://news.web.nhk/n-data/conf/na/rss/cat7.xml`
- `source:jma:regular` (Atom): `https://www.data.jma.go.jp/developer/xml/feed/regular.xml`
- `source:jma:extra` (Atom): `https://www.data.jma.go.jp/developer/xml/feed/extra.xml`

## Candidate ingestion
Worker job `ingest.feed:{source_id}:{window}`:
- fetches feed items
- normalizes title/url/published_at/summary
- enforces candidate URL domain matches source allowlist domain (exact or subdomain)
- computes deterministic dedupe fields
- inserts `event_candidates(status='new')` idempotently if not already present

### Dedupe rules (must be deterministic)
Compute:
- `canonical_url` (strip tracking params, normalize scheme/host)
- `normalized_title` (trim, collapse whitespace)
- `date_bucket` (e.g., YYYY-MM-DD in UTC)
- `dedupe_hash = sha256(canonical_url + normalized_title + date_bucket)`

Persist candidate provenance:
- `canonical_url`
- `normalized_title`
- `dedupe_hash`
- `llm_input_sha256`
- `llm_model`
- `llm_prompt_hash`
- `llm_output_sha256`
- `llm_output_json`

## LLM draft generation
When `send_to_llm=true`, ingestion calls OpenRouter with schema-constrained JSON output for:
- market question/title
- market description
- category
- options
- resolution criteria/source hint
- close/resolution datetime suggestions

Failure policy:
- retry OpenRouter up to 3 attempts
- if still failing, drop that item (do not create candidate)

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
- create a market draft pre-filled from LLM output when present (fallback to feed fields)
- create as `draft` only; human approval/publish remains required in Phase 1

## Allowlist enforcement
Domains used for candidate ingestion must also be eligible for resolution evidence unless explicitly disallowed per category.

## Failure handling
- If a source fetch fails repeatedly:
  - increment `failure_streak`
  - auto-disable after N failures (configurable; default 20)
  - emit operational alert `ingestion_source_auto_disabled`
- On successful fetch:
  - reset `failure_streak`
  - update `last_fetched_at`

## Settlement evidence gate
- Resolve/correct writes evidence rows immediately, but settlement is queued.
- Evidence capture job fetches URL and stores metadata + `content_sha256` only (no raw body).
- Settlement job is enqueued only after all evidence rows for that resolution are captured successfully.
- If evidence capture exhausts retries, settlement remains blocked and an alert is emitted.

## API mapping (Phase 1)
Admin workflows in this document must be implemented via:
- `GET /api/admin/candidates`
- `POST /api/admin/candidates/:id/start-review`
- `POST /api/admin/candidates/:id/approve`
- `POST /api/admin/candidates/:id/reject`
- `POST /api/admin/candidates/:id/convert`
- `POST /api/admin/event-sources/:id/disable`
- `POST /api/admin/event-sources/:id/enable`

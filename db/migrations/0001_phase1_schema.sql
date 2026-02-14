-- Phase 1 baseline schema (PostgreSQL 16)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE market_status AS ENUM ('draft', 'open', 'betting_closed', 'resolved', 'voided', 'suspended');
CREATE TYPE candidate_status AS ENUM ('new', 'reviewing', 'approved', 'rejected', 'converted');
CREATE TYPE outbox_status AS ENUM ('pending', 'delivered', 'failed');
CREATE TYPE settlement_run_status AS ENUM ('queued', 'running', 'succeeded', 'failed');
CREATE TYPE admin_role AS ENUM ('super_admin', 'market_admin', 'support');

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  gender TEXT,
  birth_date DATE,
  age_gate_passed BOOLEAN NOT NULL DEFAULT false,
  onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  phone_verified BOOLEAN NOT NULL DEFAULT false,
  phone_e164_masked TEXT,
  phone_e164_hash TEXT,
  points_balance BIGINT NOT NULL DEFAULT 0 CHECK (points_balance >= 0),
  points_debt BIGINT NOT NULL DEFAULT 0 CHECK (points_debt >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_auth_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  email TEXT,
  UNIQUE (provider, provider_user_id)
);

CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE markets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  status market_status NOT NULL DEFAULT 'draft',
  close_at TIMESTAMPTZ NOT NULL,
  resolution_date TIMESTAMPTZ NOT NULL,
  resolution_criteria TEXT NOT NULL,
  resolution_source TEXT NOT NULL,
  pricing_model TEXT NOT NULL DEFAULT 'AMM_LMSR',
  b_points BIGINT NOT NULL DEFAULT 500,
  payout_points_per_share BIGINT NOT NULL DEFAULT 100,
  amm_version BIGINT NOT NULL DEFAULT 0,
  max_loss_points BIGINT NOT NULL DEFAULT 0,
  reserve_points_balance BIGINT NOT NULL DEFAULT 0 CHECK (reserve_points_balance >= 0),
  featured BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (close_at < resolution_date)
);

CREATE INDEX idx_markets_status_close_at ON markets(status, close_at);
CREATE INDEX idx_markets_status_resolution_date ON markets(status, resolution_date);
CREATE INDEX idx_markets_category_status_close_at ON markets(category, status, close_at);
CREATE INDEX idx_markets_featured ON markets(featured);

CREATE TABLE market_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  market_id UUID NOT NULL REFERENCES markets(id),
  label TEXT NOT NULL,
  display_order INTEGER NOT NULL,
  q_points BIGINT NOT NULL DEFAULT 0 CHECK (q_points >= 0),
  is_winner BOOLEAN,
  CHECK ((q_points % 100) = 0),
  UNIQUE (market_id, label)
);

CREATE INDEX idx_market_options_market_display_order ON market_options(market_id, display_order);

CREATE TABLE trades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  market_id UUID NOT NULL REFERENCES markets(id),
  option_id UUID NOT NULL REFERENCES market_options(id),
  side TEXT NOT NULL,
  shares BIGINT NOT NULL,
  cost_points BIGINT,
  proceeds_points BIGINT,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_trades_user_created_at ON trades(user_id, created_at DESC);

CREATE TABLE positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  market_id UUID NOT NULL REFERENCES markets(id),
  option_id UUID NOT NULL REFERENCES market_options(id),
  shares BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, market_id)
);

CREATE INDEX idx_positions_user_updated_at ON positions(user_id, updated_at DESC);

CREATE TABLE position_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  market_id UUID NOT NULL REFERENCES markets(id),
  user_id UUID NOT NULL REFERENCES users(id),
  option_id UUID NOT NULL REFERENCES market_options(id),
  shares_at_close BIGINT NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_position_snapshots_market_id ON position_snapshots(market_id);

CREATE TABLE ledger_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL,
  user_id UUID REFERENCES users(id),
  market_id UUID REFERENCES markets(id)
);

CREATE TABLE ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES ledger_accounts(id),
  amount BIGINT NOT NULL CHECK (amount <> 0),
  type TEXT NOT NULL,
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  idempotency_key TEXT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_ledger_entries_idempotency_key ON ledger_entries(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX idx_ledger_entries_reference ON ledger_entries(reference_type, reference_id);

CREATE TABLE balance_projections (
  user_id UUID PRIMARY KEY REFERENCES users(id),
  points_balance BIGINT NOT NULL CHECK (points_balance >= 0),
  points_debt BIGINT NOT NULL DEFAULT 0 CHECK (points_debt >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE market_state_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  market_id UUID NOT NULL REFERENCES markets(id),
  snapshot_type TEXT NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  option_q_points JSONB NOT NULL,
  position_hash TEXT NOT NULL,
  UNIQUE (market_id, snapshot_type)
);

CREATE TABLE market_probability_snapshots_v2 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  market_id UUID NOT NULL REFERENCES markets(id),
  snapshot_at TIMESTAMPTZ NOT NULL,
  b_points BIGINT NOT NULL,
  options JSONB NOT NULL
);

CREATE TABLE settlement_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  market_id UUID NOT NULL REFERENCES markets(id),
  status settlement_run_status NOT NULL,
  trigger TEXT NOT NULL,
  inputs_hash TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX uq_settlement_active_run
  ON settlement_runs(market_id)
  WHERE status IN ('queued', 'running');

CREATE TABLE market_resolutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  market_id UUID NOT NULL REFERENCES markets(id),
  winning_option_id UUID NOT NULL REFERENCES market_options(id),
  resolved_by_admin_id UUID,
  resolved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolution_note TEXT NOT NULL,
  reason TEXT NOT NULL,
  supersedes_resolution_id UUID REFERENCES market_resolutions(id)
);

CREATE TABLE resolution_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resolution_id UUID NOT NULL REFERENCES market_resolutions(id),
  source_url TEXT NOT NULL,
  source_domain TEXT NOT NULL,
  captured_at_utc TIMESTAMPTZ NOT NULL,
  http_status INTEGER NOT NULL,
  content_type TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  extracted_fact TEXT NOT NULL
);

CREATE TABLE outbox_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status outbox_status NOT NULL DEFAULT 'pending',
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ
);

CREATE INDEX idx_outbox_events_status_created_at ON outbox_events(status, created_at);

CREATE TABLE event_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  domain TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  category_tags JSONB NOT NULL,
  fetch_interval_minutes INTEGER NOT NULL DEFAULT 10,
  failure_streak INTEGER NOT NULL DEFAULT 0,
  last_fetched_at TIMESTAMPTZ
);

CREATE TABLE event_candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES event_sources(id),
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  published_at TIMESTAMPTZ NOT NULL,
  summary TEXT NOT NULL,
  dedupe_hash TEXT NOT NULL,
  category TEXT NOT NULL,
  status candidate_status NOT NULL DEFAULT 'new',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dedupe_hash)
);

CREATE INDEX idx_event_candidates_status_published_at ON event_candidates(status, published_at DESC);
CREATE INDEX idx_event_candidates_source_published_at ON event_candidates(source_id, published_at DESC);

CREATE TABLE event_candidate_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id UUID NOT NULL REFERENCES event_candidates(id),
  decided_by_admin_id UUID,
  decision TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE candidate_to_market_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id UUID NOT NULL REFERENCES event_candidates(id),
  market_id UUID NOT NULL REFERENCES markets(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role admin_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES admin_users(id),
  token_hash TEXT NOT NULL UNIQUE,
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES admin_users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  request_id TEXT NOT NULL,
  diff JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE device_identities (
  device_id_hash TEXT PRIMARY KEY,
  first_seen_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL,
  last_user_id UUID,
  initial_grant_user_id UUID,
  initial_grant_at TIMESTAMPTZ
);

CREATE TABLE phone_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  phone_e164_hash TEXT NOT NULL,
  phone_e164_masked TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ
);

CREATE TABLE push_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  token TEXT NOT NULL,
  platform TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, token)
);

CREATE TABLE rate_limit_counters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_key TEXT NOT NULL,
  window_seconds INTEGER NOT NULL,
  window_start_epoch_seconds BIGINT NOT NULL,
  count INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

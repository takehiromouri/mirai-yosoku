PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  gender TEXT,
  birth_date TEXT,
  onboarding_completed INTEGER NOT NULL DEFAULT 0,
  age_gate_passed INTEGER NOT NULL DEFAULT 0,
  phone_verified INTEGER NOT NULL DEFAULT 0,
  phone_e164_masked TEXT,
  phone_e164_hash TEXT,
  phone_verified_at TEXT,
  invite_code_entered TEXT,
  referral_code TEXT,
  referral_applied_code TEXT,
  initial_grant_applied INTEGER NOT NULL DEFAULT 0,
  banned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_auth_providers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  email TEXT,
  UNIQUE(provider, provider_user_id)
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  revoked_at TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS markets (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL,
  close_at TEXT NOT NULL,
  resolution_date TEXT NOT NULL,
  resolution_criteria TEXT NOT NULL,
  resolution_source TEXT NOT NULL,
  pricing_model TEXT NOT NULL DEFAULT 'AMM_LMSR',
  b_points INTEGER NOT NULL,
  payout_points_per_share INTEGER NOT NULL DEFAULT 100,
  amm_version INTEGER NOT NULL DEFAULT 0,
  max_loss_points INTEGER NOT NULL,
  featured INTEGER NOT NULL DEFAULT 0,
  source_label TEXT NOT NULL,
  market_reserve_account_id TEXT,
  snapshot_captured INTEGER NOT NULL DEFAULT 0,
  latest_winner_option_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (close_at < resolution_date)
);

CREATE TABLE IF NOT EXISTS market_options (
  id TEXT PRIMARY KEY,
  market_id TEXT NOT NULL REFERENCES markets(id),
  label TEXT NOT NULL,
  display_order INTEGER NOT NULL,
  q_points INTEGER NOT NULL DEFAULT 0 CHECK (q_points >= 0) CHECK ((q_points % 100) = 0),
  is_winner INTEGER,
  UNIQUE(market_id, label)
);

CREATE TABLE IF NOT EXISTS trades (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  market_id TEXT NOT NULL REFERENCES markets(id),
  option_id TEXT NOT NULL REFERENCES market_options(id),
  side TEXT NOT NULL,
  shares INTEGER NOT NULL,
  cost_points INTEGER,
  proceeds_points INTEGER,
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS positions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  market_id TEXT NOT NULL REFERENCES markets(id),
  option_id TEXT NOT NULL REFERENCES market_options(id),
  shares INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  buy_cost_points_total INTEGER NOT NULL,
  sell_proceeds_points_total INTEGER NOT NULL,
  UNIQUE(user_id, market_id)
);

CREATE TABLE IF NOT EXISTS position_snapshots (
  id TEXT PRIMARY KEY,
  market_id TEXT NOT NULL REFERENCES markets(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  option_id TEXT NOT NULL REFERENCES market_options(id),
  shares_at_close INTEGER NOT NULL,
  captured_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_accounts (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  user_id TEXT,
  market_id TEXT,
  UNIQUE(user_id),
  UNIQUE(market_id)
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES ledger_accounts(id),
  amount INTEGER NOT NULL CHECK (amount != 0),
  type TEXT NOT NULL,
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  idempotency_key TEXT,
  reason TEXT,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX uq_ledger_entries_idempotency_key ON ledger_entries(idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS balance_projections (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  points_balance INTEGER NOT NULL DEFAULT 0 CHECK (points_balance >= 0),
  points_debt INTEGER NOT NULL DEFAULT 0 CHECK (points_debt >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settlement_runs (
  id TEXT PRIMARY KEY,
  market_id TEXT NOT NULL REFERENCES markets(id),
  status TEXT NOT NULL,
  trigger TEXT NOT NULL,
  inputs_hash TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE UNIQUE INDEX uq_settlement_active_run ON settlement_runs(market_id) WHERE status IN ('queued', 'running');

CREATE TABLE IF NOT EXISTS market_state_snapshots (
  id TEXT PRIMARY KEY,
  market_id TEXT NOT NULL REFERENCES markets(id),
  snapshot_type TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  option_q_points_json TEXT NOT NULL,
  position_hash TEXT NOT NULL,
  UNIQUE(market_id, snapshot_type)
);

CREATE TABLE IF NOT EXISTS market_probability_snapshots_v2 (
  id TEXT PRIMARY KEY,
  market_id TEXT NOT NULL REFERENCES markets(id),
  snapshot_at TEXT NOT NULL,
  b_points INTEGER NOT NULL,
  options_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS market_resolutions (
  id TEXT PRIMARY KEY,
  market_id TEXT NOT NULL REFERENCES markets(id),
  winning_option_id TEXT NOT NULL REFERENCES market_options(id),
  resolved_by_admin_id TEXT NOT NULL,
  resolved_at TEXT NOT NULL,
  resolution_note TEXT NOT NULL,
  reason TEXT NOT NULL,
  supersedes_resolution_id TEXT
);

CREATE TABLE IF NOT EXISTS resolution_evidence (
  id TEXT PRIMARY KEY,
  resolution_id TEXT NOT NULL REFERENCES market_resolutions(id),
  source_url TEXT NOT NULL,
  source_domain TEXT NOT NULL,
  captured_at_utc TEXT NOT NULL,
  http_status INTEGER NOT NULL,
  content_type TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  extracted_fact TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS outbox_events (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  delivered_at TEXT
);

CREATE TABLE IF NOT EXISTS event_sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  type TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  category_tags_json TEXT NOT NULL,
  fetch_interval_minutes INTEGER NOT NULL,
  failure_streak INTEGER NOT NULL,
  last_fetched_at TEXT
);

CREATE TABLE IF NOT EXISTS event_candidates (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES event_sources(id),
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  published_at TEXT NOT NULL,
  summary TEXT NOT NULL,
  dedupe_hash TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (dedupe_hash)
);

CREATE TABLE IF NOT EXISTS event_candidate_decisions (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES event_candidates(id),
  decided_by_admin_id TEXT NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS candidate_to_market_links (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES event_candidates(id),
  market_id TEXT NOT NULL REFERENCES markets(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  request_id TEXT NOT NULL,
  diff_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS request_traces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  request_json TEXT,
  response_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS analytics_events (
  event_id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  screen_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  platform TEXT NOT NULL,
  app_version TEXT NOT NULL,
  auth_state TEXT NOT NULL,
  user_id TEXT,
  timestamp_utc TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS engine_state_snapshots (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state_blob BLOB NOT NULL,
  updated_at TEXT NOT NULL
);

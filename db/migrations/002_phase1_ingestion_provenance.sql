ALTER TABLE event_sources ADD COLUMN feed_url TEXT NOT NULL DEFAULT '';
ALTER TABLE event_sources ADD COLUMN fetch_article INTEGER NOT NULL DEFAULT 1;
ALTER TABLE event_sources ADD COLUMN send_to_llm INTEGER NOT NULL DEFAULT 1;
ALTER TABLE event_sources ADD COLUMN use_for_settlement INTEGER NOT NULL DEFAULT 1;

ALTER TABLE event_candidates ADD COLUMN canonical_url TEXT;
ALTER TABLE event_candidates ADD COLUMN normalized_title TEXT;
ALTER TABLE event_candidates ADD COLUMN llm_input_sha256 TEXT;
ALTER TABLE event_candidates ADD COLUMN llm_model TEXT;
ALTER TABLE event_candidates ADD COLUMN llm_prompt_hash TEXT;
ALTER TABLE event_candidates ADD COLUMN llm_output_sha256 TEXT;
ALTER TABLE event_candidates ADD COLUMN llm_output_json TEXT;

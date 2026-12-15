CREATE TABLE IF NOT EXISTS kankan_usage (
  user_id text PRIMARY KEY,
  free_used integer NOT NULL DEFAULT 0 CHECK (free_used BETWEEN 0 AND 3),
  bonus_remaining integer NOT NULL DEFAULT 0 CHECK (bonus_remaining >= 0)
);

CREATE TABLE IF NOT EXISTS kankan_trial_codes (
  code_hash text PRIMARY KEY,
  claimed_by text REFERENCES kankan_usage(user_id),
  claimed_at timestamptz
);

CREATE INDEX IF NOT EXISTS kankan_trial_codes_claimed_by_idx ON kankan_trial_codes(claimed_by);

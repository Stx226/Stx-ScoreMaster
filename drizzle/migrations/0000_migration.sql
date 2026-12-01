CREATE TABLE public.prediction_snapshots (
  match_id text PRIMARY KEY,
  match_date timestamptz NOT NULL,
  league text NOT NULL,
  home_name text NOT NULL,
  away_name text NOT NULL,
  prediction jsonb NOT NULL,
  observed_pre boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'pre',
  final_home integer,
  final_away integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.prediction_snapshots TO service_role;
ALTER TABLE public.prediction_snapshots ENABLE ROW LEVEL SECURITY;
CREATE INDEX prediction_snapshots_match_date_idx ON public.prediction_snapshots (match_date DESC);
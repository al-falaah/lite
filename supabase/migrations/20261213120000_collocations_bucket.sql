-- Public bucket for the collocation dictionary's data files (about 63 MB of
-- JSON). Kept out of the site build so each Vercel deployment stays small.
-- Public bucket: anyone can read; only the service role uploads.
INSERT INTO storage.buckets (id, name, public)
VALUES ('collocations', 'collocations', true)
ON CONFLICT (id) DO UPDATE SET public = true;

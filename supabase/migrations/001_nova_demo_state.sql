-- NOVA Hackathon Demo: Shared Public Demonstration State
-- Run this script once in the Supabase SQL Editor for your project.
-- Security note: This creates a single openly accessible demonstration row ('public-demo')
-- for synthetic hackathon data only. Do not store real student PII in this table.

CREATE TABLE IF NOT EXISTS public.nova_demo_state (
  id TEXT PRIMARY KEY,
  state JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT nova_demo_state_id_check CHECK (id = 'public-demo'),
  CONSTRAINT nova_demo_state_shape_check CHECK (
    jsonb_typeof(state) = 'object'
    AND state ? 'students'
    AND jsonb_typeof(state->'students') = 'array'
    AND state ? 'thresholds'
    AND jsonb_typeof(state->'thresholds') = 'object'
    AND state ? 'parentOutreach'
    AND jsonb_typeof(state->'parentOutreach') = 'object'
    AND state ? 'teacherCases'
    AND jsonb_typeof(state->'teacherCases') = 'object'
  )
);

CREATE OR REPLACE FUNCTION public.set_nova_demo_state_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_nova_demo_state_updated_at ON public.nova_demo_state;
CREATE TRIGGER trg_nova_demo_state_updated_at
  BEFORE UPDATE ON public.nova_demo_state
  FOR EACH ROW
  EXECUTE FUNCTION public.set_nova_demo_state_updated_at();

ALTER TABLE public.nova_demo_state ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.nova_demo_state FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.nova_demo_state TO anon, authenticated;

DROP POLICY IF EXISTS "nova_demo_select_public_demo" ON public.nova_demo_state;
CREATE POLICY "nova_demo_select_public_demo"
  ON public.nova_demo_state
  FOR SELECT
  TO anon, authenticated
  USING (id = 'public-demo');

DROP POLICY IF EXISTS "nova_demo_insert_public_demo" ON public.nova_demo_state;
CREATE POLICY "nova_demo_insert_public_demo"
  ON public.nova_demo_state
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (id = 'public-demo');

DROP POLICY IF EXISTS "nova_demo_update_public_demo" ON public.nova_demo_state;
CREATE POLICY "nova_demo_update_public_demo"
  ON public.nova_demo_state
  FOR UPDATE
  TO anon, authenticated
  USING (id = 'public-demo')
  WITH CHECK (id = 'public-demo');

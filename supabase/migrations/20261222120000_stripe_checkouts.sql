-- Checkout sessions made by create-stripe-checkout. The Stripe webhook only
-- enrols a student for a session recorded here, so a checkout made any other
-- way (any amount, any student) is ignored. Service role only.
CREATE TABLE IF NOT EXISTS public.stripe_checkouts (
  session_id TEXT PRIMARY KEY,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  program TEXT NOT NULL,
  plan_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.stripe_checkouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_checkouts FROM anon, authenticated;

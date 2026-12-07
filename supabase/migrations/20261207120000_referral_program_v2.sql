-- Referral program v2: opt-in membership, 30-day hold, reversals.
--
-- * A student joins from the portal by accepting the terms and giving payout
--   bank details (referral_members). Their Stripe promotion code is created or
--   activated only then (edge function referral-join).
-- * A referral counts (qualifies) 30 days after the referred student's first
--   payment, unless a director reverses it (refund, chargeback, abuse).
-- * $50 NZD is owed for every 3 qualifying referrals. sync_referral_payouts()
--   creates the payout rows; it replaces the old on-insert trigger, which
--   counted referrals the moment they were logged.
-- * All writes to referral_members go through edge functions (service role).

-- 1) Membership
CREATE TABLE IF NOT EXISTS referral_members (
  student_id UUID PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  terms_version TEXT NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  bank_account_name TEXT,
  bank_account_number TEXT,
  removed_at TIMESTAMPTZ,
  removed_by UUID REFERENCES auth.users(id),
  removed_reason_key TEXT,
  removed_note TEXT,
  forfeited_unpaid BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE referral_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students view own referral membership" ON referral_members;
CREATE POLICY "Students view own referral membership"
  ON referral_members FOR SELECT
  USING (student_id IN (SELECT id FROM students WHERE auth_user_id = auth.uid()));

DROP POLICY IF EXISTS "Directors view referral members" ON referral_members;
CREATE POLICY "Directors view referral members"
  ON referral_members FOR SELECT
  USING (EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'director'));

-- 2) Referrals: hold period and reversal
ALTER TABLE referrals
  ADD COLUMN IF NOT EXISTS qualifies_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reversed_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS reversed_reason TEXT;

UPDATE referrals SET qualifies_at = created_at + interval '30 days' WHERE qualifies_at IS NULL;
ALTER TABLE referrals ALTER COLUMN qualifies_at SET DEFAULT (now() + interval '30 days');
ALTER TABLE referrals ALTER COLUMN qualifies_at SET NOT NULL;

-- 3) Payouts: director can cancel (forfeit) an unpaid payout
ALTER TABLE referral_payouts
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS cancelled_reason TEXT;

-- 4) Replace the on-insert milestone trigger
DROP TRIGGER IF EXISTS trg_referrals_check_milestone ON referrals;
DROP FUNCTION IF EXISTS check_referral_milestone();

-- Brings payout rows in line with qualifying referrals.
--   * creates a payout for each reached milestone (3, 6, 9 ...)
--   * deletes unpaid, uncancelled payouts whose milestone is no longer reached
--     (a referral was reversed before the payout was sent)
-- Paid and cancelled payouts are never touched. A removed member who forfeited
-- unpaid payouts gets no new rows.
-- p_student NULL = all referrers.
CREATE OR REPLACE FUNCTION sync_referral_payouts(p_student UUID DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r RECORD;
  m INTEGER;
BEGIN
  FOR r IN
    SELECT ref.referrer_student_id AS sid, count(*) AS n
    FROM referrals ref
    WHERE ref.reversed_at IS NULL
      AND ref.qualifies_at <= now()
      AND (p_student IS NULL OR ref.referrer_student_id = p_student)
    GROUP BY ref.referrer_student_id
  LOOP
    IF EXISTS (SELECT 1 FROM referral_members rm WHERE rm.student_id = r.sid AND rm.forfeited_unpaid) THEN
      CONTINUE;
    END IF;
    m := 3;
    WHILE m <= r.n LOOP
      INSERT INTO referral_payouts (referrer_student_id, milestone_count)
      VALUES (r.sid, m)
      ON CONFLICT (referrer_student_id, milestone_count) DO NOTHING;
      m := m + 3;
    END LOOP;
  END LOOP;

  DELETE FROM referral_payouts p
  WHERE p.paid_at IS NULL
    AND p.cancelled_at IS NULL
    AND (p_student IS NULL OR p.referrer_student_id = p_student)
    AND p.milestone_count > (
      SELECT count(*) FROM referrals ref
      WHERE ref.referrer_student_id = p.referrer_student_id
        AND ref.reversed_at IS NULL
        AND ref.qualifies_at <= now()
    );
END $$;

REVOKE ALL ON FUNCTION sync_referral_payouts(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sync_referral_payouts(UUID) TO service_role;

-- Director: sync everyone (called when the director opens the Referrals tab).
CREATE OR REPLACE FUNCTION director_sync_referral_payouts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'director') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  PERFORM sync_referral_payouts(NULL);
END $$;

REVOKE ALL ON FUNCTION director_sync_referral_payouts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION director_sync_referral_payouts() TO authenticated;

-- 5) Student summary for the portal. Returns the caller's membership, code,
-- referrals (first name of the referred student only) and payouts.
CREATE OR REPLACE FUNCTION my_referral_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sid UUID;
  result JSONB;
BEGIN
  SELECT id INTO sid FROM students WHERE auth_user_id = auth.uid() LIMIT 1;
  IF sid IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM sync_referral_payouts(sid);

  SELECT jsonb_build_object(
    'student_id', s.id,
    'referral_code', s.referral_code,
    'member', (
      SELECT jsonb_build_object(
        'status', rm.status,
        'terms_version', rm.terms_version,
        'accepted_at', rm.accepted_at,
        'bank_account_name', rm.bank_account_name,
        'bank_account_number', rm.bank_account_number,
        'removed_at', rm.removed_at
      )
      FROM referral_members rm WHERE rm.student_id = s.id
    ),
    'referrals', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', ref.id,
        'first_name', split_part(trim(coalesce(rs.full_name, '')), ' ', 1),
        'program', ref.program,
        'created_at', ref.created_at,
        'qualifies_at', ref.qualifies_at,
        'reversed_at', ref.reversed_at
      ) ORDER BY ref.created_at DESC)
      FROM referrals ref
      LEFT JOIN students rs ON rs.id = ref.referred_student_id
      WHERE ref.referrer_student_id = s.id
    ), '[]'::jsonb),
    'payouts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id,
        'milestone_count', p.milestone_count,
        'amount', p.amount,
        'currency', p.currency,
        'owed_at', p.owed_at,
        'paid_at', p.paid_at,
        'cancelled_at', p.cancelled_at
      ) ORDER BY p.milestone_count)
      FROM referral_payouts p
      WHERE p.referrer_student_id = s.id
    ), '[]'::jsonb)
  ) INTO result
  FROM students s WHERE s.id = sid;

  RETURN result;
END $$;

REVOKE ALL ON FUNCTION my_referral_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION my_referral_summary() TO authenticated;

-- 6) Payouts: directors keep full access (existing policy). Students keep
-- read access to their own rows (existing policy).

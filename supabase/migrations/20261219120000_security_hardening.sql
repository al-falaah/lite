-- Security hardening, from an audit of the live database (Dec 2026).
--
--  1. Profiles: users could set their own is_admin / role (become staff).
--  2. Students: could change their own status (enrolled without paying),
--     Stripe ids, program... Teachers: their own is_active, staff id, email.
--     Suspended users could clear profiles.suspended_at.
--  3. Applications: anyone could read every application.
--  4. Blog posts / subscribers, store orders / items / products: any
--     signed-in user (or anyone) could read or change them.
--  5. teacher_student_assignments: anyone could read; any signed-in user
--     could add, change or remove assignments.
--  6. Certificates: anyone could list every certificate. Verification now
--     goes through verify_certificate(code).
--  7. Storage: payment proofs were public; any signed-in user could read or
--     delete any recitation recording.
--  8. Functions callable by anyone: create_enrollment (any student, any fee),
--     get_active_recitation (any student's recitation), cleanup and payout
--     sync. Fixed search_path on SECURITY DEFINER functions.
--  9. Store orders go through place_store_order(), which takes prices from
--     store_products instead of the browser.
-- 10. Applications: payment reminders and "incomplete" (see
--     mark_application_incomplete).

-- Helpers for policies. SECURITY DEFINER so policies on students and
-- teacher_student_assignments do not call each other in a loop.
CREATE OR REPLACE FUNCTION public.my_student_ids()
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT id FROM students WHERE auth_user_id = auth.uid() $$;

CREATE OR REPLACE FUNCTION public.my_teacher_ids()
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT id FROM teachers WHERE auth_user_id = auth.uid() $$;

-- Students currently assigned to the signed-in teacher.
CREATE OR REPLACE FUNCTION public.my_assigned_student_ids()
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT a.student_id FROM teacher_student_assignments a
  JOIN teachers t ON t.id = a.teacher_id
  WHERE t.auth_user_id = auth.uid() AND a.status = 'assigned'
$$;

REVOKE ALL ON FUNCTION public.my_student_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_teacher_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_assigned_student_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_student_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_teacher_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_assigned_student_ids() TO authenticated;

-- ---------------------------------------------------------------------------
-- 1-2. Fields people may not change on their own records
-- ---------------------------------------------------------------------------
-- A whitelist: people may change only these fields on their own row.
-- Everything else (role, status, program, Stripe ids, account links...) is
-- for staff or the service role.
CREATE OR REPLACE FUNCTION public.guard_own_record()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_allowed TEXT[];
BEGIN
  -- Staff, the service role, database jobs and the role-sync triggers
  -- (nested updates) may change anything.
  IF coalesce(auth.role(), '') <> 'authenticated' OR public.is_admin() OR pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  v_allowed := CASE TG_TABLE_NAME
    WHEN 'profiles' THEN ARRAY['full_name', 'updated_at']
    WHEN 'students' THEN ARRAY['full_name', 'phone', 'gender', 'date_of_birth', 'preferred_days', 'preferred_times',
                               'preferred_slots', 'timezone', 'availability_notes', 'first_login', 'updated_at']
    WHEN 'teachers' THEN ARRAY['full_name', 'phone', 'gender', 'country_of_residence', 'first_login', 'meeting_link',
                               'timezone', 'updated_at']
  END;

  IF (to_jsonb(NEW) - v_allowed) IS DISTINCT FROM (to_jsonb(OLD) - v_allowed) THEN
    RAISE EXCEPTION 'Only the office can change these details' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_own_record ON public.profiles;
CREATE TRIGGER guard_own_record BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_own_record();
DROP TRIGGER IF EXISTS guard_own_record ON public.students;
CREATE TRIGGER guard_own_record BEFORE UPDATE ON public.students FOR EACH ROW EXECUTE FUNCTION public.guard_own_record();
DROP TRIGGER IF EXISTS guard_own_record ON public.teachers;
CREATE TRIGGER guard_own_record BEFORE UPDATE ON public.teachers FOR EACH ROW EXECUTE FUNCTION public.guard_own_record();

-- ---------------------------------------------------------------------------
-- 3. Applications
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anon can view own applications" ON public.applications;

-- ---------------------------------------------------------------------------
-- 4. Blog and store
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated users can manage blog posts" ON public.blog_posts;

-- notify-blog-subscribers can be called by anyone (the publish trigger uses
-- the public key), so it emails subscribers about a post only once.
ALTER TABLE public.blog_posts ADD COLUMN IF NOT EXISTS subscribers_notified_at TIMESTAMPTZ;
UPDATE public.blog_posts SET subscribers_notified_at = coalesce(published_at, now())
  WHERE status = 'published' AND subscribers_notified_at IS NULL;

DROP POLICY IF EXISTS "public_update" ON public.blog_subscribers;
DROP POLICY IF EXISTS "authenticated_all" ON public.blog_subscribers;
DROP POLICY IF EXISTS "Admins manage blog subscribers" ON public.blog_subscribers;
CREATE POLICY "Admins manage blog subscribers" ON public.blog_subscribers
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "store_orders_select_policy" ON public.store_orders;
DROP POLICY IF EXISTS "store_orders_update_policy" ON public.store_orders;
DROP POLICY IF EXISTS "store_orders_delete_policy" ON public.store_orders;
DROP POLICY IF EXISTS "store_orders_insert_policy" ON public.store_orders;
DROP POLICY IF EXISTS "Public can create orders" ON public.store_orders;
DROP POLICY IF EXISTS "anyone_can_insert_orders" ON public.store_orders;
DROP POLICY IF EXISTS "authenticated_can_manage_orders" ON public.store_orders;

DROP POLICY IF EXISTS "store_order_items_select_policy" ON public.store_order_items;
DROP POLICY IF EXISTS "store_order_items_update_policy" ON public.store_order_items;
DROP POLICY IF EXISTS "store_order_items_delete_policy" ON public.store_order_items;
DROP POLICY IF EXISTS "store_order_items_insert_policy" ON public.store_order_items;
DROP POLICY IF EXISTS "Public can create order items" ON public.store_order_items;
DROP POLICY IF EXISTS "anyone_can_insert_order_items" ON public.store_order_items;
DROP POLICY IF EXISTS "authenticated_can_manage_order_items" ON public.store_order_items;
DROP POLICY IF EXISTS "Admins manage order items" ON public.store_order_items;
CREATE POLICY "Admins manage order items" ON public.store_order_items
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin can manage store products" ON public.store_products;

-- 9. Place an order: items [{product_id, quantity}], prices from store_products.
CREATE OR REPLACE FUNCTION public.place_store_order(p_order JSONB, p_items JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_order store_orders%ROWTYPE;
  v_item JSONB;
  v_product store_products%ROWTYPE;
  v_qty INT;
  v_subtotal NUMERIC := 0;
  v_lines JSONB := '[]'::jsonb;
BEGIN
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 OR jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'The order has no items' USING ERRCODE = '22023';
  END IF;
  IF coalesce(btrim(p_order->>'customer_name'), '') = '' OR coalesce(btrim(p_order->>'customer_email'), '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Name and a valid email are required' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::INT;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 100 THEN
      RAISE EXCEPTION 'Invalid quantity' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_product FROM store_products WHERE id = (v_item->>'product_id')::UUID AND is_active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A product in the cart is no longer available' USING ERRCODE = '22023';
    END IF;
    v_subtotal := v_subtotal + v_product.price_nzd * v_qty;
    v_lines := v_lines || jsonb_build_object('id', v_product.id, 'name', v_product.name, 'price', v_product.price_nzd, 'qty', v_qty);
  END LOOP;

  INSERT INTO store_orders (
    customer_name, customer_email, customer_phone, customer_whatsapp,
    delivery_address_line1, delivery_address_line2, delivery_city, delivery_postal_code, delivery_country,
    customer_notes, subtotal_nzd, status)
  VALUES (
    left(btrim(p_order->>'customer_name'), 200), left(btrim(p_order->>'customer_email'), 200),
    left(coalesce(p_order->>'customer_phone', ''), 50), left(coalesce(nullif(p_order->>'customer_whatsapp', ''), p_order->>'customer_phone', ''), 50),
    left(coalesce(p_order->>'delivery_address_line1', ''), 300), left(nullif(p_order->>'delivery_address_line2', ''), 300),
    left(coalesce(p_order->>'delivery_city', ''), 100), left(coalesce(p_order->>'delivery_postal_code', ''), 20),
    left(coalesce(p_order->>'delivery_country', ''), 100), left(nullif(p_order->>'customer_notes', ''), 2000),
    v_subtotal, 'pending')
  RETURNING * INTO v_order;

  INSERT INTO store_order_items (order_id, product_id, product_name, product_price_nzd, quantity, subtotal_nzd)
  SELECT v_order.id, (l->>'id')::UUID, l->>'name', (l->>'price')::NUMERIC, (l->>'qty')::INT, (l->>'price')::NUMERIC * (l->>'qty')::INT
  FROM jsonb_array_elements(v_lines) l;

  RETURN jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number, 'subtotal', v_subtotal, 'items', v_lines);
END;
$$;
REVOKE ALL ON FUNCTION public.place_store_order(JSONB, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_store_order(JSONB, JSONB) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Teacher assignments
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can view assignments" ON public.teacher_student_assignments;
DROP POLICY IF EXISTS "Authenticated users can delete assignments" ON public.teacher_student_assignments;
DROP POLICY IF EXISTS "Authenticated users can insert assignments" ON public.teacher_student_assignments;
DROP POLICY IF EXISTS "Authenticated users can update assignments" ON public.teacher_student_assignments;
DROP POLICY IF EXISTS "Admins manage assignments" ON public.teacher_student_assignments;
DROP POLICY IF EXISTS "Teachers see own assignments" ON public.teacher_student_assignments;
DROP POLICY IF EXISTS "Students see own assignments" ON public.teacher_student_assignments;
CREATE POLICY "Admins manage assignments" ON public.teacher_student_assignments
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Teachers see own assignments" ON public.teacher_student_assignments
  FOR SELECT TO authenticated USING (teacher_id IN (SELECT public.my_teacher_ids()));
CREATE POLICY "Students see own assignments" ON public.teacher_student_assignments
  FOR SELECT TO authenticated USING (student_id IN (SELECT public.my_student_ids()));

-- ---------------------------------------------------------------------------
-- 6. Certificates
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can verify certificates" ON public.certificates;

CREATE OR REPLACE FUNCTION public.verify_certificate(p_code TEXT)
RETURNS TABLE (student_name TEXT, program_id TEXT, weighted_total NUMERIC, issued_at TIMESTAMPTZ, verification_code TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT c.student_name, c.program_id, c.weighted_total::numeric, c.issued_at, c.verification_code
  FROM certificates c WHERE c.verification_code = upper(btrim(p_code)) LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.verify_certificate(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_certificate(TEXT) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Storage
-- ---------------------------------------------------------------------------
UPDATE storage.buckets SET public = false WHERE id = 'payment-documents';
DROP POLICY IF EXISTS "Anyone can view payment proofs" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload payment proofs" ON storage.objects;
DROP POLICY IF EXISTS "Admins can view payment proofs" ON storage.objects;
CREATE POLICY "Admins can view payment proofs" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'payment-documents' AND public.is_admin());

-- Recordings live at <student id>/<recitation id>/<file>.
DROP POLICY IF EXISTS "Users can read recitation audio" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload recitation audio" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete recitation audio" ON storage.objects;
DROP POLICY IF EXISTS "Recitation audio: read" ON storage.objects;
DROP POLICY IF EXISTS "Recitation audio: upload" ON storage.objects;
DROP POLICY IF EXISTS "Recitation audio: update" ON storage.objects;
DROP POLICY IF EXISTS "Recitation audio: delete" ON storage.objects;

CREATE OR REPLACE FUNCTION public.can_use_recitation_folder(p_name TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_admin()
    OR (storage.foldername(p_name))[1] IN (SELECT id::text FROM public.my_student_ids() id)
    OR (storage.foldername(p_name))[1] IN (SELECT id::text FROM public.my_assigned_student_ids() id)
$$;
REVOKE ALL ON FUNCTION public.can_use_recitation_folder(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_use_recitation_folder(TEXT) TO authenticated;

CREATE POLICY "Recitation audio: read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'recitations' AND public.can_use_recitation_folder(name));
CREATE POLICY "Recitation audio: upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'recitations' AND public.can_use_recitation_folder(name));
CREATE POLICY "Recitation audio: update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'recitations' AND public.can_use_recitation_folder(name))
  WITH CHECK (bucket_id = 'recitations' AND public.can_use_recitation_folder(name));
CREATE POLICY "Recitation audio: delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'recitations' AND public.can_use_recitation_folder(name));

-- ---------------------------------------------------------------------------
-- 8. Functions
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.create_enrollment(UUID, TEXT, TEXT, NUMERIC, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_enrollment(UUID, TEXT, TEXT, UUID, NUMERIC, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_enrollment(UUID, TEXT, TEXT, NUMERIC, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_enrollment(UUID, TEXT, TEXT, UUID, NUMERIC, INTEGER) TO service_role;
ALTER FUNCTION public.create_enrollment(UUID, TEXT, TEXT, NUMERIC, NUMERIC) SET search_path = public;
ALTER FUNCTION public.create_enrollment(UUID, TEXT, TEXT, UUID, NUMERIC, INTEGER) SET search_path = public;

REVOKE ALL ON FUNCTION public.cleanup_expired_recitations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_recitations() TO service_role;
ALTER FUNCTION public.cleanup_expired_recitations() SET search_path = public;

REVOKE ALL ON FUNCTION public.sync_referral_payouts(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_referral_payouts(UUID) TO service_role;

ALTER FUNCTION public.get_admin_users() SET search_path = public;
ALTER FUNCTION public.is_admin_alt() SET search_path = public;

-- A student's latest recitation: only for the student, their teacher or staff.
CREATE OR REPLACE FUNCTION public.get_active_recitation(p_student_id uuid, p_program_id text)
 RETURNS TABLE(id uuid, student_id uuid, teacher_id uuid, program_id text, passage text, notes text, status text, student_audio_url text, teacher_audio_url text, grade text, feedback text, created_at timestamp with time zone, submitted_at timestamp with time zone, reviewed_at timestamp with time zone, feedback_seen_at timestamp with time zone, sura integer, aya_from integer, aya_to integer, word_count integer, level integer, student_audio_deleted_at timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path = public
AS $function$
  SELECT id, student_id, teacher_id, program_id, passage, notes, status,
         student_audio_url, teacher_audio_url, grade, feedback,
         created_at, submitted_at, reviewed_at, feedback_seen_at,
         sura, aya_from, aya_to, word_count, level, student_audio_deleted_at
  FROM recitations
  WHERE recitations.student_id = p_student_id
    AND recitations.program_id = p_program_id
    AND (public.is_admin()
         OR p_student_id IN (SELECT public.my_student_ids())
         OR p_student_id IN (SELECT public.my_assigned_student_ids()))
  ORDER BY created_at DESC
  LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION public.get_active_recitation(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_recitation(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 10. Applications: payment reminders and "incomplete"
-- ---------------------------------------------------------------------------
ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS payment_reminders INT NOT NULL DEFAULT 0;
ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS last_reminded_at TIMESTAMPTZ;
ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS incomplete_at TIMESTAMPTZ;

ALTER TABLE public.applications DROP CONSTRAINT IF EXISTS applications_status_check;
ALTER TABLE public.applications ADD CONSTRAINT applications_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'incomplete'));

-- Approved but never paid: close the application. The pending student
-- record (no account, no payment) is removed, so the payment link stops
-- working; the person can apply again.
CREATE OR REPLACE FUNCTION public.mark_application_incomplete(p_application UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_app applications%ROWTYPE;
  v_student students%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_app FROM applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND OR v_app.status <> 'approved' THEN
    RAISE EXCEPTION 'Only an approved application can be marked incomplete' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_student FROM students WHERE application_id = p_application LIMIT 1;
  IF FOUND THEN
    IF v_student.status <> 'pending_payment' OR v_student.auth_user_id IS NOT NULL
       OR EXISTS (SELECT 1 FROM payments WHERE student_id = v_student.id) THEN
      RAISE EXCEPTION 'This applicant has already paid or has an account' USING ERRCODE = '22023';
    END IF;
    DELETE FROM enrollments WHERE student_id = v_student.id;
    DELETE FROM students WHERE id = v_student.id;
  END IF;
  UPDATE applications SET status = 'incomplete', incomplete_at = now() WHERE id = p_application;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_application_incomplete(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_application_incomplete(UUID) TO authenticated;

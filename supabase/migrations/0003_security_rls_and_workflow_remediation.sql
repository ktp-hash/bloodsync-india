-- ============================================================================
-- BloodSync India — Security, RLS & Workflow Remediation Migration
-- ============================================================================

ALTER TYPE public.request_status ADD VALUE IF NOT EXISTS 'declined';
ALTER TABLE public.emergency_requests ADD COLUMN IF NOT EXISTS requester_phone TEXT;

-- 1. Role lookup helper (avoids recursive RLS on profiles)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

-- 2. Private contact table for requester verified +91 phones
CREATE TABLE IF NOT EXISTS public.emergency_request_contacts (
  request_id UUID PRIMARY KEY REFERENCES public.emergency_requests(id) ON DELETE CASCADE,
  requester_phone TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.emergency_request_contacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS erc_insert_requester ON public.emergency_request_contacts;
CREATE POLICY erc_insert_requester ON public.emergency_request_contacts
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.emergency_requests er
      WHERE er.id = request_id
        AND (er.requester_id IS NULL OR er.requester_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS erc_select_authorized ON public.emergency_request_contacts;
CREATE POLICY erc_select_authorized ON public.emergency_request_contacts
  FOR SELECT
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM public.emergency_requests er
      WHERE er.id = emergency_request_contacts.request_id
        AND (
          er.requester_id = auth.uid()
          OR (er.accepted_donor_id = auth.uid() AND er.status = 'accepted')
          OR (
            er.accepted_centre_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM public.blood_centres bc
              WHERE bc.id = er.accepted_centre_id AND bc.admin_user_id = auth.uid()
            )
          )
        )
    )
  );

-- 3. Tighten PROFILES RLS (Donor & Patient phone privacy under DPDP Act 2023)
DROP POLICY IF EXISTS profiles_read_all ON public.profiles;
DROP POLICY IF EXISTS profiles_read_own ON public.profiles;
DROP POLICY IF EXISTS profiles_insert_all ON public.profiles;
DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;

CREATE POLICY profiles_read_own ON public.profiles
  FOR SELECT
  USING (
    id = auth.uid()
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT
  WITH CHECK (id = auth.uid());

CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = public.current_user_role());

-- 4. Tighten DONOR_PROFILES RLS
DROP POLICY IF EXISTS donor_profiles_read_all ON public.donor_profiles;
DROP POLICY IF EXISTS donor_profiles_read_own ON public.donor_profiles;
DROP POLICY IF EXISTS donor_profiles_write ON public.donor_profiles;
DROP POLICY IF EXISTS donor_profiles_insert_own ON public.donor_profiles;
DROP POLICY IF EXISTS donor_profiles_update_own ON public.donor_profiles;

CREATE POLICY donor_profiles_read_own ON public.donor_profiles
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY donor_profiles_insert_own ON public.donor_profiles
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY donor_profiles_update_own ON public.donor_profiles
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 5. Tighten BLOOD_CENTRES RLS
DROP POLICY IF EXISTS blood_centres_public ON public.blood_centres;
DROP POLICY IF EXISTS blood_centres_admin ON public.blood_centres;
DROP POLICY IF EXISTS blood_centres_read_public ON public.blood_centres;
DROP POLICY IF EXISTS blood_centres_admin_write ON public.blood_centres;

CREATE POLICY blood_centres_read_public ON public.blood_centres
  FOR SELECT
  USING (
    verification_status = 'verified'
    OR admin_user_id = auth.uid()
    OR public.current_user_role() = 'admin'
  );

CREATE POLICY blood_centres_admin_insert ON public.blood_centres
  FOR INSERT
  WITH CHECK (public.current_user_role() = 'admin');

CREATE POLICY blood_centres_admin_update ON public.blood_centres
  FOR UPDATE
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

CREATE POLICY blood_centres_admin_delete ON public.blood_centres
  FOR DELETE
  USING (public.current_user_role() = 'admin');

-- 6. Tighten BLOOD_INVENTORY RLS
DROP POLICY IF EXISTS blood_inventory_public ON public.blood_inventory;
DROP POLICY IF EXISTS blood_inventory_update ON public.blood_inventory;

CREATE POLICY blood_inventory_read_public ON public.blood_inventory
  FOR SELECT
  USING (true);

CREATE POLICY blood_inventory_staff_insert ON public.blood_inventory
  FOR INSERT
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM public.blood_centres bc
      WHERE bc.id = blood_inventory.centre_id AND bc.admin_user_id = auth.uid()
    )
  );

CREATE POLICY blood_inventory_staff_update ON public.blood_inventory
  FOR UPDATE
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM public.blood_centres bc
      WHERE bc.id = blood_inventory.centre_id AND bc.admin_user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM public.blood_centres bc
      WHERE bc.id = blood_inventory.centre_id AND bc.admin_user_id = auth.uid()
    )
  );

CREATE POLICY blood_inventory_staff_delete ON public.blood_inventory
  FOR DELETE
  USING (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM public.blood_centres bc
      WHERE bc.id = blood_inventory.centre_id AND bc.admin_user_id = auth.uid()
    )
  );

-- 7. Tighten EMERGENCY_REQUESTS RLS
DROP POLICY IF EXISTS emergency_requests_all ON public.emergency_requests;
DROP POLICY IF EXISTS emergency_requests_select ON public.emergency_requests;
DROP POLICY IF EXISTS emergency_requests_insert_requester ON public.emergency_requests;
DROP POLICY IF EXISTS emergency_requests_requester_cancel ON public.emergency_requests;
DROP POLICY IF EXISTS emergency_requests_donor_accept ON public.emergency_requests;
DROP POLICY IF EXISTS emergency_requests_centre_staff_update ON public.emergency_requests;

CREATE POLICY emergency_requests_select ON public.emergency_requests
  FOR SELECT
  USING (
    requester_id = auth.uid()
    OR accepted_donor_id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR (
      accepted_centre_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.blood_centres bc
        WHERE bc.id = emergency_requests.accepted_centre_id
          AND bc.admin_user_id = auth.uid()
      )
    )
    OR (
      accepted_centre_id IS NULL
      AND status = 'pending'
      AND public.current_user_role() = 'donor'
    )
    OR requester_id IS NULL
  );

CREATE POLICY emergency_requests_insert_requester ON public.emergency_requests
  FOR INSERT
  WITH CHECK (
    status = 'pending'
    AND accepted_donor_id IS NULL
    AND (requester_id IS NULL OR requester_id = auth.uid())
  );

CREATE POLICY emergency_requests_requester_cancel ON public.emergency_requests
  FOR UPDATE
  USING (
    auth.uid() IS NOT NULL
    AND requester_id = auth.uid()
    AND status = 'pending'
  )
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND requester_id = auth.uid()
    AND status = 'cancelled'
    AND accepted_donor_id IS NULL
  );

CREATE POLICY emergency_requests_donor_accept ON public.emergency_requests
  FOR UPDATE
  USING (
    auth.uid() IS NOT NULL
    AND accepted_centre_id IS NULL
    AND status = 'pending'
    AND (requester_id IS NULL OR requester_id <> auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.donor_profiles dp
      WHERE dp.user_id = auth.uid()
        AND dp.is_available = true
        AND dp.temporary_deferral = false
        AND (dp.next_eligible_date IS NULL OR dp.next_eligible_date <= CURRENT_DATE)
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND accepted_centre_id IS NULL
    AND status = 'accepted'
    AND accepted_donor_id = auth.uid()
  );

CREATE POLICY emergency_requests_centre_staff_update ON public.emergency_requests
  FOR UPDATE
  USING (
    auth.uid() IS NOT NULL
    AND (
      public.current_user_role() = 'admin'
      OR (
        accepted_centre_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.blood_centres bc
          WHERE bc.id = emergency_requests.accepted_centre_id
            AND bc.admin_user_id = auth.uid()
        )
      )
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND status IN ('accepted', 'declined', 'fulfilled', 'cancelled')
    AND accepted_donor_id IS NULL
  );

-- 8. Tighten REQUEST_ALERTS, DONATION_HISTORY, AUDIT_LOGS RLS
DROP POLICY IF EXISTS request_alerts_all ON public.request_alerts;
CREATE POLICY request_alerts_select ON public.request_alerts
  FOR SELECT
  USING (
    donor_id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM public.emergency_requests er
      WHERE er.id = request_alerts.request_id AND er.requester_id = auth.uid()
    )
  );
CREATE POLICY request_alerts_donor_update ON public.request_alerts
  FOR UPDATE
  USING (donor_id = auth.uid())
  WITH CHECK (donor_id = auth.uid());

DROP POLICY IF EXISTS donation_history_select ON public.donation_history;
CREATE POLICY donation_history_select ON public.donation_history
  FOR SELECT
  USING (
    donor_id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM public.blood_centres bc
      WHERE bc.id = donation_history.centre_id AND bc.admin_user_id = auth.uid()
    )
  );
CREATE POLICY donation_history_staff_insert ON public.donation_history
  FOR INSERT
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM public.blood_centres bc
      WHERE bc.id = donation_history.centre_id AND bc.admin_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS audit_logs_admin_select ON public.audit_logs;
DROP POLICY IF EXISTS audit_logs_admin_insert ON public.audit_logs;
CREATE POLICY audit_logs_admin_select ON public.audit_logs
  FOR SELECT
  USING (public.current_user_role() = 'admin');
CREATE POLICY audit_logs_admin_insert ON public.audit_logs
  FOR INSERT
  WITH CHECK (public.current_user_role() = 'admin' AND actor_id = auth.uid());

-- 9. Harden reveal_contacts() RPC
CREATE OR REPLACE FUNCTION public.reveal_contacts(p_request UUID)
RETURNS TABLE (party TEXT, display_name TEXT, phone_e164 TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.emergency_requests r
    WHERE r.id = p_request
      AND r.requester_id = auth.uid()
      AND r.status = 'accepted'
      AND r.accepted_donor_id IS NOT NULL
  ) THEN
    RETURN QUERY
    SELECT 'donor'::text, p.full_name, p.phone_e164
    FROM public.emergency_requests r
    JOIN public.profiles p ON p.id = r.accepted_donor_id
    WHERE r.id = p_request;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.emergency_requests r
    WHERE r.id = p_request
      AND r.accepted_donor_id = auth.uid()
      AND r.status = 'accepted'
  ) THEN
    RETURN QUERY
    SELECT
      'requester'::text,
      COALESCE(NULLIF(r.patient_name, ''), p.full_name, 'Emergency Attendant'),
      COALESCE(erc.requester_phone, p.phone_e164)
    FROM public.emergency_requests r
    LEFT JOIN public.profiles p ON p.id = r.requester_id
    LEFT JOIN public.emergency_request_contacts erc ON erc.request_id = r.id
    WHERE r.id = p_request;
    RETURN;
  END IF;

  RAISE EXCEPTION 'Not authorized to reveal contacts' USING errcode = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.reveal_contacts(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reveal_contacts(UUID) TO authenticated;

-- 10. Atomic Blood Centre Approve & Reserve RPC
CREATE OR REPLACE FUNCTION public.approve_and_reserve_centre_request(p_request_id UUID)
RETURNS TABLE (new_units_available INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req RECORD;
  v_inv_id UUID;
  v_avail INT;
  v_new_avail INT;
BEGIN
  SELECT * INTO v_req
  FROM public.emergency_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;

  IF v_req.accepted_centre_id IS NULL THEN
    RAISE EXCEPTION 'Not a Blood Centre reservation request';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Request is no longer pending (current status: %)', v_req.status;
  END IF;

  IF NOT (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM public.blood_centres bc
      WHERE bc.id = v_req.accepted_centre_id AND bc.admin_user_id = auth.uid()
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized to approve requests for this Blood Centre' USING errcode = '42501';
  END IF;

  SELECT id, units_available INTO v_inv_id, v_avail
  FROM public.blood_inventory
  WHERE centre_id = v_req.accepted_centre_id
    AND blood_group = v_req.blood_group
    AND component = v_req.component
  FOR UPDATE;

  IF v_inv_id IS NOT NULL THEN
    v_new_avail := GREATEST(0, v_avail - COALESCE(v_req.units_required, 1));
    UPDATE public.blood_inventory
    SET units_available = v_new_avail,
        units_reserved = units_reserved + COALESCE(v_req.units_required, 1),
        updated_at = NOW()
    WHERE id = v_inv_id;
  ELSE
    v_new_avail := 0;
  END IF;

  UPDATE public.emergency_requests
  SET status = 'accepted'
  WHERE id = p_request_id;

  RETURN QUERY SELECT v_new_avail;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_and_reserve_centre_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_and_reserve_centre_request(UUID) TO authenticated;

-- 11. Fetch Blood Centre incoming queue with verified patient +91 phone (staff/admin only)
CREATE OR REPLACE FUNCTION public.get_centre_incoming_requests(p_centre_id UUID)
RETURNS TABLE (
  id UUID,
  request_code TEXT,
  hospital_name TEXT,
  patient_name TEXT,
  blood_group public.blood_group,
  component public.blood_component,
  units_required INT,
  urgency_level public.urgency_level,
  status public.request_status,
  created_at TIMESTAMPTZ,
  requester_phone TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT (
    public.current_user_role() = 'admin'
    OR EXISTS (
      SELECT 1 FROM public.blood_centres bc
      WHERE bc.id = p_centre_id AND bc.admin_user_id = auth.uid()
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized to view centre queue' USING errcode = '42501';
  END IF;

  RETURN QUERY
  SELECT
    er.id,
    er.request_code,
    er.hospital_name,
    er.patient_name,
    er.blood_group,
    er.component,
    er.units_required,
    er.urgency_level,
    er.status,
    er.created_at,
    COALESCE(erc.requester_phone, p.phone_e164, er.requester_phone) AS requester_phone
  FROM public.emergency_requests er
  LEFT JOIN public.emergency_request_contacts erc ON erc.request_id = er.id
  LEFT JOIN public.profiles p ON p.id = er.requester_id
  WHERE er.accepted_centre_id = p_centre_id
  ORDER BY er.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.get_centre_incoming_requests(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_centre_incoming_requests(UUID) TO authenticated;

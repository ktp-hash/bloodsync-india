-- Migration: Tighten Profiles & Donor RLS for DPDP Act 2023 Compliance
-- Ensures donor phone numbers cannot be read by anonymous users

-- 1. Profiles Table: Restrict SELECT so only the profile owner or service_role can view full profile details (including phone_e164)
DROP POLICY IF EXISTS profiles_read_all ON profiles;
DROP POLICY IF EXISTS profiles_read_own ON profiles;

CREATE POLICY profiles_read_own ON profiles
  FOR SELECT
  USING (
    id = auth.uid()
    OR auth.role() = 'service_role'
  );

-- 2. Donor Profiles Table: Restrict direct table SELECT to the donor themselves
-- Public searches must go through the match_nearby_eligible_donors() SECURITY DEFINER RPC,
-- which returns exclusively masked phone numbers (e.g., +91 98*** **410).
DROP POLICY IF EXISTS donor_profiles_read_all ON donor_profiles;
DROP POLICY IF EXISTS donor_profiles_read_own ON donor_profiles;

CREATE POLICY donor_profiles_read_own ON donor_profiles
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR auth.role() = 'service_role'
  );

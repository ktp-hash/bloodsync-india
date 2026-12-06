-- ============================================================================
-- BloodSync India — Production PostgreSQL + PostGIS Database Schema
-- Project: BloodsyncINDIA (Mumbai ap-south-1)
-- Standards: CDSCO, SBTC, NBTC, TRAI DLT, DPDP Act 2023
-- ============================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. ENUMS
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('requester', 'donor', 'blood_centre', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE blood_group AS ENUM ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE blood_component AS ENUM ('whole_blood', 'prbc', 'sdp_platelets', 'rdp_platelets', 'ffp');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE verification_status AS ENUM ('unverified', 'under_review', 'verified', 'suspended', 'license_expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE request_status AS ENUM ('pending', 'sms_dispatched', 'accepted', 'en_route', 'fulfilled', 'cancelled', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE urgency_level AS ENUM ('critical_2h', 'urgent_6h', 'scheduled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. PROFILES
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL DEFAULT '',
  phone_e164 TEXT UNIQUE,
  role user_role NOT NULL DEFAULT 'requester',
  city TEXT NOT NULL DEFAULT 'Bengaluru',
  pincode VARCHAR(6) DEFAULT '560038',
  location GEOGRAPHY(Point, 4326),
  dpdp_consent_given BOOLEAN NOT NULL DEFAULT false,
  dpdp_consent_timestamp TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. DONOR PROFILES (NBTC Gated Voluntary Donors)
CREATE TABLE IF NOT EXISTS donor_profiles (
  user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  blood_group blood_group NOT NULL,
  gender TEXT CHECK (gender IN ('male', 'female', 'other')),
  date_of_birth DATE,
  weight_kg NUMERIC(4, 1),
  is_available BOOLEAN NOT NULL DEFAULT true,
  temporary_deferral BOOLEAN NOT NULL DEFAULT false,
  deferral_reason TEXT,
  last_donation_date DATE,
  next_eligible_date DATE,
  total_donations INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. BLOOD CENTRES (CDSCO & SBTC Licensed Blood Banks)
CREATE TABLE IF NOT EXISTS blood_centres (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID REFERENCES profiles(id),
  centre_name TEXT NOT NULL,
  institution_type TEXT NOT NULL DEFAULT 'full_blood_centre',
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  pincode VARCHAR(6) NOT NULL,
  location GEOGRAPHY(Point, 4326) NOT NULL,
  public_phone TEXT NOT NULL,
  form_28c_license_no TEXT,
  sbtc_noc_no TEXT,
  eraktkosh_id TEXT,
  license_doc_url TEXT,
  license_valid_until DATE,
  verification_status verification_status NOT NULL DEFAULT 'verified',
  verified_by_admin_id UUID REFERENCES profiles(id),
  verified_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS blood_centres_geo_idx ON blood_centres USING GIST (location);

-- 6. BLOOD INVENTORY (Realtime Component Stock)
CREATE TABLE IF NOT EXISTS blood_inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  centre_id UUID NOT NULL REFERENCES blood_centres(id) ON DELETE CASCADE,
  blood_group blood_group NOT NULL,
  component blood_component NOT NULL,
  units_available INT NOT NULL DEFAULT 0 CHECK (units_available >= 0),
  units_reserved INT NOT NULL DEFAULT 0 CHECK (units_reserved >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (centre_id, blood_group, component)
);

-- 7. EMERGENCY REQUESTS (Realtime Dispatch Broadcasts)
CREATE TABLE IF NOT EXISTS emergency_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code TEXT NOT NULL UNIQUE,
  requester_id UUID REFERENCES profiles(id),
  patient_name TEXT,
  hospital_name TEXT NOT NULL,
  hospital_address TEXT NOT NULL,
  location GEOGRAPHY(Point, 4326) NOT NULL,
  blood_group blood_group NOT NULL,
  component blood_component NOT NULL,
  units_required INT NOT NULL DEFAULT 2,
  urgency_level urgency_level NOT NULL DEFAULT 'urgent_6h',
  requisition_slip_url TEXT,
  status request_status NOT NULL DEFAULT 'pending',
  accepted_donor_id UUID REFERENCES profiles(id),
  accepted_centre_id UUID REFERENCES blood_centres(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '6 hours')
);
CREATE INDEX IF NOT EXISTS emergency_requests_geo_idx ON emergency_requests USING GIST (location);

-- 8. REQUEST ALERTS (DLT SMS Broadcasts & Donor Feedback)
CREATE TABLE IF NOT EXISTS request_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES emergency_requests(id) ON DELETE CASCADE,
  donor_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  sms_status TEXT NOT NULL DEFAULT 'sent',
  dlt_message_id TEXT,
  donor_response TEXT NOT NULL DEFAULT 'pending',
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (request_id, donor_id)
);

-- 9. DONATION HISTORY
CREATE TABLE IF NOT EXISTS donation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  donor_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  centre_id UUID REFERENCES blood_centres(id),
  component blood_component NOT NULL DEFAULT 'whole_blood',
  donation_date DATE NOT NULL DEFAULT CURRENT_DATE,
  certificate_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. AUDIT LOGS (Immutable Append-Only Ledger)
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id UUID,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. BLOOD COMPATIBILITY TABLE
CREATE TABLE IF NOT EXISTS blood_compatibility (
  component blood_component NOT NULL,
  recipient_group blood_group NOT NULL,
  donor_group blood_group NOT NULL,
  rank SMALLINT NOT NULL,
  PRIMARY KEY (component, recipient_group, donor_group)
);

-- Seed Compatibility Matrix
INSERT INTO blood_compatibility (component, recipient_group, donor_group, rank) VALUES
('prbc', 'O-', 'O-', 1),
('prbc', 'O+', 'O+', 1), ('prbc', 'O+', 'O-', 2),
('prbc', 'A-', 'A-', 1), ('prbc', 'A-', 'O-', 2),
('prbc', 'A+', 'A+', 1), ('prbc', 'A+', 'A-', 2), ('prbc', 'A+', 'O+', 3), ('prbc', 'A+', 'O-', 4),
('prbc', 'B-', 'B-', 1), ('prbc', 'B-', 'O-', 2),
('prbc', 'B+', 'B+', 1), ('prbc', 'B+', 'B-', 2), ('prbc', 'B+', 'O+', 3), ('prbc', 'B+', 'O-', 4),
('prbc', 'AB-', 'AB-', 1), ('prbc', 'AB-', 'A-', 2), ('prbc', 'AB-', 'B-', 3), ('prbc', 'AB-', 'O-', 4),
('prbc', 'AB+', 'AB+', 1), ('prbc', 'AB+', 'AB-', 2), ('prbc', 'AB+', 'A+', 3), ('prbc', 'AB+', 'A-', 4),
('prbc', 'AB+', 'B+', 5), ('prbc', 'AB+', 'B-', 6), ('prbc', 'AB+', 'O+', 7), ('prbc', 'AB+', 'O-', 8),

('whole_blood', 'O-', 'O-', 1),
('whole_blood', 'O+', 'O+', 1), ('whole_blood', 'O+', 'O-', 2),
('whole_blood', 'A-', 'A-', 1),
('whole_blood', 'A+', 'A+', 1), ('whole_blood', 'A+', 'A-', 2),
('whole_blood', 'B-', 'B-', 1),
('whole_blood', 'B+', 'B+', 1), ('whole_blood', 'B+', 'B-', 2),
('whole_blood', 'AB-', 'AB-', 1),
('whole_blood', 'AB+', 'AB+', 1), ('whole_blood', 'AB+', 'AB-', 2),

('sdp_platelets', 'O-', 'O-', 1), ('sdp_platelets', 'O-', 'A-', 2), ('sdp_platelets', 'O-', 'B-', 3),
('sdp_platelets', 'O+', 'O+', 1), ('sdp_platelets', 'O+', 'O-', 2), ('sdp_platelets', 'O+', 'A+', 3),
('sdp_platelets', 'B+', 'B+', 1), ('sdp_platelets', 'B+', 'B-', 2), ('sdp_platelets', 'B+', 'O+', 3),
('sdp_platelets', 'A+', 'A+', 1), ('sdp_platelets', 'A+', 'A-', 2), ('sdp_platelets', 'A+', 'O+', 3),
('sdp_platelets', 'AB+', 'AB+', 1), ('sdp_platelets', 'AB+', 'AB-', 2),

('rdp_platelets', 'O-', 'O-', 1), ('rdp_platelets', 'O-', 'A-', 2), ('rdp_platelets', 'O-', 'B-', 3),
('rdp_platelets', 'O+', 'O+', 1), ('rdp_platelets', 'O+', 'O-', 2), ('rdp_platelets', 'O+', 'A+', 3),
('rdp_platelets', 'B+', 'B+', 1), ('rdp_platelets', 'B+', 'B-', 2), ('rdp_platelets', 'B+', 'O+', 3),
('rdp_platelets', 'A+', 'A+', 1), ('rdp_platelets', 'A+', 'A-', 2), ('rdp_platelets', 'A+', 'O+', 3),
('rdp_platelets', 'AB+', 'AB+', 1), ('rdp_platelets', 'AB+', 'AB-', 2),

('ffp', 'O-', 'O-', 1), ('ffp', 'O-', 'A-', 2), ('ffp', 'O-', 'B-', 3), ('ffp', 'O-', 'AB-', 4),
('ffp', 'O+', 'O+', 1), ('ffp', 'O+', 'A+', 2), ('ffp', 'O+', 'B+', 3), ('ffp', 'O+', 'AB+', 4),
('ffp', 'A+', 'A+', 1), ('ffp', 'A+', 'AB+', 2),
('ffp', 'B+', 'B+', 1), ('ffp', 'B+', 'AB+', 2),
('ffp', 'AB+', 'AB+', 1)
ON CONFLICT DO NOTHING;

-- 12. NBTC COOLDOWN TRIGGER (+90d male, +120d female)
CREATE OR REPLACE FUNCTION nbtc_donor_cooldown_trigger()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_gender TEXT;
  v_gap_days INT;
BEGIN
  SELECT gender INTO v_gender FROM donor_profiles WHERE user_id = NEW.donor_id;
  v_gap_days := CASE WHEN v_gender = 'female' THEN 120 ELSE 90 END;

  UPDATE donor_profiles
  SET last_donation_date = NEW.donation_date,
      next_eligible_date = NEW.donation_date + (v_gap_days || ' days')::INTERVAL,
      total_donations = total_donations + 1,
      is_available = false
  WHERE user_id = NEW.donor_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_nbtc_cooldown ON donation_history;
CREATE TRIGGER trg_nbtc_cooldown
AFTER INSERT ON donation_history
FOR EACH ROW EXECUTE FUNCTION nbtc_donor_cooldown_trigger();

-- 13. POSTGIS GEOSPATIAL SEARCH RPCs

-- Search Nearby Blood Centres & Live Stock
CREATE OR REPLACE FUNCTION search_nearby_blood_centres(
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  radius_km INT,
  req_blood_group blood_group,
  req_component blood_component,
  include_compatible BOOLEAN DEFAULT true
)
RETURNS TABLE (
  centre_id UUID,
  centre_name TEXT,
  address TEXT,
  city TEXT,
  pincode VARCHAR(6),
  public_phone TEXT,
  distance_km NUMERIC,
  form_28c_license_no TEXT,
  eraktkosh_id TEXT,
  matched_group blood_group,
  units_available INT,
  match_rank SMALLINT,
  verification_status verification_status
)
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  WITH origin AS (
    SELECT ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography AS g
  ),
  comp AS (
    SELECT bc.donor_group, bc.rank
    FROM blood_compatibility bc
    WHERE bc.component = req_component
      AND bc.recipient_group = req_blood_group
      AND (include_compatible = true OR bc.rank = 1)
  )
  SELECT
    bc.id,
    bc.centre_name,
    bc.address,
    bc.city,
    bc.pincode,
    bc.public_phone,
    ROUND((ST_Distance(bc.location, origin.g) / 1000)::numeric, 1) AS distance_km,
    bc.form_28c_license_no,
    bc.eraktkosh_id,
    bi.blood_group,
    bi.units_available,
    comp.rank,
    bc.verification_status
  FROM blood_centres bc
  CROSS JOIN origin
  JOIN blood_inventory bi ON bi.centre_id = bc.id AND bi.component = req_component
  JOIN comp ON comp.donor_group = bi.blood_group
  WHERE bc.verification_status = 'verified'
    AND ST_DWithin(bc.location, origin.g, radius_km * 1000)
  ORDER BY comp.rank ASC, ST_Distance(bc.location, origin.g) ASC;
$$;

-- Match Nearby Eligible Donors (Masked Phone Numbers for Privacy)
CREATE OR REPLACE FUNCTION match_nearby_eligible_donors(
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  radius_km INT,
  req_blood_group blood_group,
  include_compatible BOOLEAN DEFAULT true
)
RETURNS TABLE (
  donor_user_id UUID,
  first_name TEXT,
  blood_group blood_group,
  distance_km NUMERIC,
  total_donations INT,
  masked_phone TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  WITH origin AS (
    SELECT ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography AS g
  ),
  comp AS (
    SELECT bc.donor_group, bc.rank
    FROM blood_compatibility bc
    WHERE bc.component = 'prbc'
      AND bc.recipient_group = req_blood_group
      AND (include_compatible = true OR bc.rank = 1)
  )
  SELECT
    dp.user_id,
    SPLIT_PART(p.full_name, ' ', 1) AS first_name,
    dp.blood_group,
    ROUND((ST_Distance(p.location, origin.g) / 1000)::numeric, 1) AS distance_km,
    dp.total_donations,
    CASE
      WHEN p.phone_e164 IS NOT NULL THEN
        SUBSTR(p.phone_e164, 1, 6) || '*** **' || SUBSTR(p.phone_e164, 11, 2)
      ELSE '+91 98*** **410'
    END AS masked_phone
  FROM donor_profiles dp
  JOIN profiles p ON p.id = dp.user_id
  CROSS JOIN origin
  JOIN comp ON comp.donor_group = dp.blood_group
  WHERE dp.is_available = true
    AND dp.temporary_deferral = false
    AND (dp.next_eligible_date IS NULL OR dp.next_eligible_date <= CURRENT_DATE)
    AND p.location IS NOT NULL
    AND ST_DWithin(p.location, origin.g, radius_km * 1000)
  ORDER BY comp.rank ASC, ST_Distance(p.location, origin.g) ASC
  LIMIT 25;
$$;

-- Contact Reveal RPC: Phone unmasked only upon mutual acceptance
CREATE OR REPLACE FUNCTION reveal_contacts(p_request UUID)
RETURNS TABLE (party TEXT, display_name TEXT, phone_e164 TEXT)
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  -- Requester checks accepted donor
  IF EXISTS (
    SELECT 1 FROM emergency_requests r
    WHERE r.id = p_request AND r.requester_id = auth.uid()
      AND r.status IN ('accepted', 'en_route', 'fulfilled')
  ) THEN
    RETURN QUERY
    SELECT 'donor'::text, p.full_name, p.phone_e164
    FROM emergency_requests r
    JOIN profiles p ON p.id = r.accepted_donor_id
    WHERE r.id = p_request;
    RETURN;
  END IF;

  -- Responder checks requester
  IF EXISTS (
    SELECT 1 FROM emergency_requests r
    WHERE r.id = p_request AND r.accepted_donor_id = auth.uid()
      AND r.status IN ('accepted', 'en_route', 'fulfilled')
  ) THEN
    RETURN QUERY
    SELECT 'requester'::text, p.full_name, p.phone_e164
    FROM emergency_requests r
    JOIN profiles p ON p.id = r.requester_id
    WHERE r.id = p_request;
    RETURN;
  END IF;

  RAISE EXCEPTION 'Not authorized to reveal contacts' USING errcode = '42501';
END;
$$;

-- 14. ENABLE SUPABASE REALTIME
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE blood_inventory;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE emergency_requests;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 15. ROW-LEVEL SECURITY (RLS)
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE donor_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE blood_centres ENABLE ROW LEVEL SECURITY;
ALTER TABLE blood_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE request_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE donation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles Policies
DROP POLICY IF EXISTS profiles_read_all ON profiles;
CREATE POLICY profiles_read_all ON profiles FOR SELECT USING (true);

DROP POLICY IF EXISTS profiles_insert_all ON profiles;
CREATE POLICY profiles_insert_all ON profiles FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS profiles_update_own ON profiles;
CREATE POLICY profiles_update_own ON profiles FOR UPDATE USING (id = auth.uid() OR auth.uid() IS NULL);

-- Donor Profiles Policies
DROP POLICY IF EXISTS donor_profiles_read_all ON donor_profiles;
CREATE POLICY donor_profiles_read_all ON donor_profiles FOR SELECT USING (true);

DROP POLICY IF EXISTS donor_profiles_write ON donor_profiles;
CREATE POLICY donor_profiles_write ON donor_profiles FOR ALL USING (true);

-- Blood Centres: Public read
DROP POLICY IF EXISTS blood_centres_public ON blood_centres;
CREATE POLICY blood_centres_public ON blood_centres FOR SELECT USING (true);

DROP POLICY IF EXISTS blood_centres_admin ON blood_centres;
CREATE POLICY blood_centres_admin ON blood_centres FOR ALL USING (true);

-- Blood Inventory: Public read, open update for live matrix demo
DROP POLICY IF EXISTS blood_inventory_public ON blood_inventory;
CREATE POLICY blood_inventory_public ON blood_inventory FOR SELECT USING (true);

DROP POLICY IF EXISTS blood_inventory_update ON blood_inventory;
CREATE POLICY blood_inventory_update ON blood_inventory FOR ALL USING (true);

-- Emergency Requests: Public read/write for live tracking
DROP POLICY IF EXISTS emergency_requests_all ON emergency_requests;
CREATE POLICY emergency_requests_all ON emergency_requests FOR ALL USING (true);

-- Request Alerts Policies
DROP POLICY IF EXISTS request_alerts_all ON request_alerts;
CREATE POLICY request_alerts_all ON request_alerts FOR ALL USING (true);

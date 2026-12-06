-- ============================================================================
-- BloodSync India — Realistic Seed Data (Bengaluru, Mumbai, Delhi)
-- ============================================================================

-- Pincodes
INSERT INTO pincodes (pincode, office_name, district, state, state_code, centroid) VALUES
('560038', 'HAL 2nd Stage', 'Bengaluru Urban', 'Karnataka', 'KA', ST_SetSRID(ST_MakePoint(77.6433, 12.9719), 4326)::geography),
('560076', 'Bannerghatta Road', 'Bengaluru Urban', 'Karnataka', 'KA', ST_SetSRID(ST_MakePoint(77.5971, 12.8988), 4326)::geography),
('560029', 'Dharmaram College', 'Bengaluru Urban', 'Karnataka', 'KA', ST_SetSRID(ST_MakePoint(77.6062, 12.9343), 4326)::geography),
('400012', 'Parel', 'Mumbai', 'Maharashtra', 'MH', ST_SetSRID(ST_MakePoint(72.8407, 18.9930), 4326)::geography),
('110029', 'Ansari Nagar', 'New Delhi', 'Delhi', 'DL', ST_SetSRID(ST_MakePoint(77.2090, 28.5672), 4326)::geography)
ON CONFLICT (pincode) DO NOTHING;

-- Blood Centres
INSERT INTO organizations (
  id, org_type, name, address_line, city, state_code, pincode, location,
  public_phone, is_24x7, form_28c_number, license_valid_until, sbtc_noc_number,
  eraktkosh_id, verification_status, created_by
) VALUES
(
  'e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1101',
  'blood_centre',
  'Manipal Hospital Blood Centre',
  'HAL Old Airport Rd, Kodihalli',
  'Bengaluru',
  'KA',
  '560038',
  ST_SetSRID(ST_MakePoint(77.6433, 12.9719), 4326)::geography,
  '+918025024444',
  true,
  'KTK/28C/MAN-0412',
  '2028-12-31',
  'SBTC/KA/2024/091',
  'ERK-KA-0941',
  'verified',
  '00000000-0000-0000-0000-000000000000'
),
(
  'e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1102',
  'blood_centre',
  'St. Johns Medical College Blood Centre',
  'Sarjapur Rd, Koramangala',
  'Bengaluru',
  'KA',
  '560029',
  ST_SetSRID(ST_MakePoint(77.6186, 12.9317), 4326)::geography,
  '+918022065000',
  true,
  'KTK/28C/STJ-1188',
  '2027-10-15',
  'SBTC/KA/2023/412',
  'ERK-KA-0122',
  'verified',
  '00000000-0000-0000-0000-000000000000'
)
ON CONFLICT (id) DO NOTHING;

-- Seed Inventory Levels for Manipal Hospital (including out of stock O-)
INSERT INTO inventory_levels (org_id, component, blood_group, units_available, units_reserved, updated_at) VALUES
('e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1101', 'prbc', 'O-', 0, 0, NOW() - INTERVAL '12 minutes'),
('e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1101', 'prbc', 'O+', 24, 2, NOW() - INTERVAL '10 minutes'),
('e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1101', 'prbc', 'A+', 18, 1, NOW() - INTERVAL '15 minutes'),
('e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1101', 'prbc', 'B+', 32, 4, NOW() - INTERVAL '8 minutes'),
('e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1101', 'sdp', 'O+', 4, 0, NOW() - INTERVAL '20 minutes'),
('e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1102', 'prbc', 'O-', 0, 0, NOW() - INTERVAL '18 minutes'),
('e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1102', 'prbc', 'O+', 15, 1, NOW() - INTERVAL '25 minutes')
ON CONFLICT (org_id, component, blood_group) DO UPDATE
SET units_available = EXCLUDED.units_available, updated_at = NOW();

# BloodSync India — Live Supabase Integration & UI Verification Guide

**BloodSync India** is end-to-end wired to your live Supabase project (**`kquwudishmasyiopwqxj`**, region: **Mumbai `ap-south-1`**, PostgreSQL 17 + PostGIS). The application is currently running at **`http://localhost:3000`** while strictly preserving 100% of our WCAG AAA Low-Vision "Solid Clinical" realism (`DESIGN.md`).

---

## 1. Live Architecture & Supabase Verification

```mermaid
flowchart TD
    UI["Next.js App Router (1440px Viewport)"]
    subgraph Supabase["Live Supabase (Mumbai ap-south-1: kquwudishmasyiopwqxj)"]
        RPC1["PostGIS RPC: search_nearby_blood_centres()"]
        RPC2["PostGIS RPC: match_nearby_eligible_donors()"]
        RPC3["RPC: reveal_contacts() (DPDP Act 2023)"]
        Realtime["Supabase Realtime Channel: postgres_changes"]
        Tables["Tables: blood_inventory, emergency_requests, donor_profiles, blood_centres"]
    end

    UI -->|"Search Filters (Group, Component, Radius)"| RPC1
    UI -->|"Voluntary Donors (Masked Phone Numbers)"| RPC2
    UI -->|"JIT Phone OTP & Consent"| Tables
    UI <-->|"Live Stock Updates & Request Status"| Realtime
    Realtime <--> Tables
    UI -->|"Simulate Acceptance"| RPC3
```

### Verified Live RPC Queries:
1. **`search_nearby_blood_centres(12.9716, 77.5946, 25, 'O-', 'prbc', true)`**:
   - `St. Johns Medical College Blood Centre`: 5.1 km, 0 Units O- PRBC (Out of Stock).
   - `Manipal Hospital Blood Centre`: 5.3 km, 0 Units O- PRBC (Out of Stock).
   - `Apollo Hospitals Blood Centre`: 8.1 km, 3 Units O- PRBC (Ready).
2. **`match_nearby_eligible_donors(12.9716, 77.5946, 25, 'O-', true)`**:
   - `Vikram Kulkarni`: 4.9 km, 8 donations, phone masked as `+91984*** **19` under DPDP Act 2023.

---

## 2. Interactive Screens & Supabase Wiring

| Screen | Route URL | Live Supabase Capabilities Wired |
| :--- | :--- | :--- |
| **Emergency Search** | [`http://localhost:3000/`](http://localhost:3000/) | • Dynamic queries to `search_nearby_blood_centres` and `match_nearby_eligible_donors` PostGIS RPCs.<br>• Filter by Metro Area (`Bengaluru` / `Mumbai`), Blood Group (`O-`, `B+`, etc.), Component (`PRBC`, `Whole Blood`, `Platelets`), and Radius (`5`, `10`, `25 km`).<br>• Out-of-stock trigger displays the Emergency Broadcast Banner.<br>• Donor numbers stay strictly masked (`+91 98*** **19`). |
| **Just-in-Time OTP Modal** | Modal on [`http://localhost:3000/`](http://localhost:3000/) | • Connected to `supabase.auth.signInWithOtp` and `verifyOtp`.<br>• Upserts `profiles` record with `dpdp_consent_given: true` and timestamp.<br>• Inserts new row in `emergency_requests` with generated `#BS-REQ-XXXX`. |
| **Live Request Tracker** | [`http://localhost:3000/requests/REQ-8942`](http://localhost:3000/requests/REQ-8942) | • Subscribed to live Supabase Realtime channel `emergency_requests`.<br>• **"⚡ Simulate Donor Acceptance"** updates `emergency_requests.status = 'accepted'` in Supabase, triggering Realtime update.<br>• Unlocks donor Vikram Kulkarni's contact (`+91 98450 72190`) and enables direct call action. |
| **Donor Dashboard** | [`http://localhost:3000/donor`](http://localhost:3000/donor) | • Emergency availability switch updates `donor_profiles.is_available` in Supabase.<br>• NBTC 90-day cooldown circular progress tracker.<br>• **"YES, CONFIRM & DONATE"** updates the emergency request status in real time. |
| **Blood Centre Portal** | [`http://localhost:3000/centre`](http://localhost:3000/centre) | • Connected to `blood_inventory` for Manipal Hospital Blood Centre (`e2b10a24-9b5f-4a0b-8d19-3e3c0f4d1101`).<br>• **5x8 Component Stock Matrix** with live interactive `+` / `-` steppers that persist updates directly to Supabase.<br>• Subscribed to Realtime changes on `blood_inventory`. |
| **CDSCO Admin Portal** | [`http://localhost:3000/admin`](http://localhost:3000/admin) | • Queries `blood_centres` table.<br>• "Approve Form 28-C" and "Flag for Re-Audit" buttons update `verification_status` in Supabase. |

---

## 3. WCAG AAA Accessibility Features
- **Base Typography:** Minimum `18px font-medium` (`font-bold` for critical clinical data).
- **Structural Borders:** `2px solid #CBD5E1` (`border-2 border-slate-300`).
- **Emergency CTAs:** `#991B1B` (`bg-red-800` / `hover:bg-red-900`).
- **Verified Badges:** `#065F46` (`bg-emerald-800` / `bg-emerald-100`).
- **Top Accessibility Bar:**
  1. **"Double Text Size"**: Scales root font size to 118% (`21.24px`), persisted in `localStorage`.
  2. **"High-Contrast Colors"**: Enforces `3px solid #000000` borders, pure `#FFFFFF`/`#000000` surfaces.

---

## 4. Security & Compliance Status
- **RLS Enabled:** All 9 application tables (`profiles`, `donor_profiles`, `blood_centres`, `blood_inventory`, `emergency_requests`, `request_alerts`, `donation_history`, `audit_logs`, `blood_compatibility`) have Row Level Security enabled with active policies.
- **Search Path Hardening:** `search_path = public, pg_temp` explicitly enforced on all 4 database functions.
- **TypeScript:** `npx tsc --noEmit` exits with **0 errors**.

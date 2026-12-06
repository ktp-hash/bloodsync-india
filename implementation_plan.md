# Implementation Plan — Institutional Login & New Blood Centre Registration (`/admin/login`)

## Goal Description
Update the Institutional Portal Login page ([admin/login/page.tsx](file:///c:/Users/Khuteja%20Tahreem/OneDrive/Desktop/BloodSync/src/app/admin/login/page.tsx)) to support both **Staff & Admin Sign In** and **New Blood Centre Registration** (placing newly onboarded centres in the `/admin` verification queue), remove the excessive top empty spacing, dynamically list all seeded institutional accounts (`System Admin` plus all seeded Blood Centres), and upgrade the bottom navigation to accessible `48px` buttons — while keeping `/donor`, `/donor/login`, and `/` completely untouched and preserving our `DESIGN.md` WCAG AAA low-vision system.

---

## User Review Required

> [!IMPORTANT]
> **Database Schema & `/admin` Queue Alignment (`pending` Status):**
> - Currently, `public.verification_status` in PostgreSQL only contains `'unverified' | 'under_review' | 'verified' | 'suspended' | 'license_expired'` (missing `'pending'`), and RLS on `public.blood_centres` restricts `INSERT` to `role = 'admin'`.
> - Additionally, [admin/page.tsx](file:///c:/Users/Khuteja%20Tahreem/OneDrive/Desktop/BloodSync/src/app/admin/page.tsx) currently filters the review queue by `'under_review' || 'unverified'`.
> - To satisfy *"inserts into `public.blood_centres` with `verification_status = 'pending'` and `admin_user_id = auth.uid()` so it immediately appears in the `/admin` verification queue"* without weakening RLS:
>   1. We will add `'pending'` to the `public.verification_status` enum via Supabase migration.
>   2. We will add a server-side `SECURITY DEFINER` RPC (`public.provision_new_blood_centre_account`) that locks `role = 'blood_centre'` (public `admin` registration is strictly disallowed) and inserts `verification_status = 'pending'` with `admin_user_id = auth.uid()`.
>   3. We will make a targeted filter update in [admin/page.tsx](file:///c:/Users/Khuteja%20Tahreem/OneDrive/Desktop/BloodSync/src/app/admin/page.tsx) so `'pending'` rows appear immediately inside the verification queue tab.

> [!NOTE]
> **Seeding Staff Accounts for All 4 Existing Blood Centres:**
> Currently in Supabase, only `Manipal Hospital Blood Centre` (`staff@manipalblood.in`) has a linked `blood_centre` auth account, while `Apollo Hospitals Blood Centre`, `St. Johns Medical College Blood Centre`, and `KEM Hospital Blood Centre` have `admin_user_id = NULL`. Our migration will create linked staff login accounts for those 3 seeded centres (`staff@apolloblood.in`, `staff@stjohnsblood.in`, `staff@kemblood.in`) so the dynamic directory displays **all** institutional accounts with working click-to-fill credentials.

---

## Proposed Changes

### 1. Database Migration & Type Generation (Supabase)

- **Add `'pending'` Enum Value:**
  ```sql
  ALTER TYPE public.verification_status ADD VALUE IF NOT EXISTS 'pending';
  ```
- **Link Seeded Staff Auth Accounts for All 4 Seeded Blood Centres:**
  - Ensure `Apollo Hospitals Blood Centre` (`staff@apolloblood.in`), `St. Johns Medical College Blood Centre` (`staff@stjohnsblood.in`), and `KEM Hospital Blood Centre` (`staff@kemblood.in`) each have `auth.users`, `auth.identities`, `public.profiles` (`role = 'blood_centre'`), and `blood_centres.admin_user_id` populated.
- **Create RPC `public.get_institutional_directory_for_login()`:**
  - `SECURITY DEFINER`, granted to `anon, authenticated`.
  - Returns `user_id, email, full_name, role, city, centre_name, verification_status` for all `profiles` with `role IN ('admin', 'blood_centre')` and non-null `email`, ordered with `System Admin` first followed by Blood Centres alphabetically.
- **Create RPC `public.provision_new_blood_centre_account(...)`:**
  - `SECURITY DEFINER`, granted to `anon, authenticated`.
  - Accepts Hospital/Centre Name, Official Email, Password, CDSCO Form 28-C License Number, Medical Officer Name, Desk Phone (`+91`), City, and Full Address.
  - Hardcodes `role = 'blood_centre'` (never allows `'admin'`) and `verification_status = 'pending'`, derives PostGIS `location` + default city `pincode`, creates `auth.users` / `auth.identities` / `profiles` / `blood_centres` (`admin_user_id = v_user_id`), and returns `{ user_id, centre_id, email }`.

#### [MODIFY] database.types.ts
Regenerate TypeScript definitions via Supabase `generate_typescript_types` so `'pending'` and the two new RPC signatures are strongly typed.

---

### 2. Institutional Login & Registration UI

#### [MODIFY] [login/page.tsx](file:///c:/Users/Khuteja%20Tahreem/OneDrive/Desktop/BloodSync/src/app/admin/login/page.tsx)
1. **Top-Aligned Layout:**
   - Replace `min-h-[80vh] flex items-center justify-center px-6 py-space-xl` with `pt-10 pb-16 px-6 bg-background` to remove the large empty gap above the login card.
2. **Two `54px` High-Contrast Tabs (`h-[54px]`):**
   - **Tab 1 — `Staff & Admin Sign In`:** Retains the existing Email + Password form with Show/Hide toggle (`role === 'admin'` redirects to `/admin`, `role === 'blood_centre'` redirects to `/centre`) and sets session cookies/`localStorage`.
   - **Tab 2 — `Register New Blood Centre`:** Accessible onboarding form (`h-[54px]` inputs, `2px solid` borders, `18px+` font size) with:
     - Hospital / Blood Centre Name
     - Official Email & Password (with Show/Hide toggle, min 8 characters)
     - CDSCO Form 28-C License Number
     - Medical Officer Name
     - Desk Phone (`+91`)
     - City (`Bengaluru`, `Mumbai`, `Delhi`, `Chennai`, `Hyderabad`, or custom entry)
     - Full Address
     - Clear clinical badge explaining that public registration creates `role = 'blood_centre'` staff accounts with `verification_status = 'pending'` awaiting Admin verification (zero public `admin` signup).
     - Submitting invokes `provision_new_blood_centre_account`, signs in via `supabase.auth.signInWithPassword`, refreshes the dynamic directory, sets cookies/`localStorage`, and routes to `/centre`.
3. **Dynamic All-Accounts Quick-Fill List (in Tab 1):**
   - Fetches live institutional accounts from `supabase.rpc('get_institutional_directory_for_login')`.
   - Displays `System Admin` (`admin@bloodsync.in`) plus all seeded & registered Blood Centre accounts in a responsive 2-column scrollable grid with click-to-fill support.
4. **Upgraded `48px` Bottom Navigation:**
   - Replaces the small text link with two full `48px` (`h-12`, `text-[18px] font-bold`, `border-2`) buttons:
     - **"← Back to Public Blood Search"** (`/`)
     - **"Voluntary Donor Login →"** (`/donor/login`)

---

### 3. Admin Verification Queue Compatibility

#### [MODIFY] [admin/page.tsx](file:///c:/Users/Khuteja%20Tahreem/OneDrive/Desktop/BloodSync/src/app/admin/page.tsx)
- Update the verification queue filter logic (lines 175–180 and 258–262) to include `c.verification_status === 'pending'` alongside `'under_review'` and `'unverified'` under the **Pending / Under Review** tab so newly registered Blood Centres appear immediately for Form 28-C approval.

---

## Verification Plan

### Automated Tests & Checks
1. **TypeScript Check:** `npx tsc --noEmit` (must exit `0` with 0 errors).
2. **Production Build Check:** `npm run build` (must exit `0` with all routes compiled cleanly).
3. **Live Registration & Queue Verification (Node + Supabase):**
   - Call `get_institutional_directory_for_login()` and verify `System Admin` + all 4 seeded Blood Centres are returned.
   - Smoke-check `/admin/login` and `/admin` routes on the local dev server (`HTTP 200`).

### Manual Verification
- Open `http://localhost:3000/admin/login` and confirm:
  - Card sits neatly near the top (`pt-10 pb-16`) without excessive empty gap.
  - Both `54px` tabs toggle cleanly between Sign In and New Blood Centre Registration.
  - Clicking each seeded account fills credentials properly and routes `admin` $\rightarrow$ `/admin` and `blood_centre` $\rightarrow$ `/centre`.
  - Registering a new Blood Centre creates a `'pending'` facility visible in `/admin`'s Pending / Under Review queue.
  - Both `48px` bottom buttons navigate cleanly to `/` and `/donor/login`.

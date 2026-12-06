---
name: bloodsync-standards
description: Enforces BloodSync India's WCAG AAA low-vision design system, 4-role architecture, Supabase RLS/DPDP security, and NBTC/CDSCO compliance on every task.
---

# BloodSync India — Engineering & Clinical Compliance Standards

Apply this skill whenever making code changes, UI updates, or Supabase migrations in the BloodSync India repository.

---

### 1. WCAG AAA "Solid Clinical" Design System (`DESIGN.md`)
- **Typography:** Minimum `18px` (`font-medium` / `font-bold` for clinical data). Never use tiny `<16px` links for critical actions.
- **Touch Targets:** All primary buttons, tabs, and form inputs must be `48px–54px` tall (`h-12` to `h-[54px]`).
- **Colors & Borders:** `2px solid #CBD5E1` structural borders, `#991B1B` crimson for emergency CTAs, `#065F46` emerald for verified badges.
- **Public UI Copy:** Zero backend jargon (no SQL, UUIDs, RPC names, or developer terminology) in public-facing screens.
- **No Dead Ends:** Every portal, modal, and login screen must have a clear `48px+` **"← Back to Blood Search"** button and a visible **"Sign Out"** button when authenticated.

---

### 2. Strict 4-Role Architecture & Data Separation
- **Blood Centre Reservations vs. Donor Alerts:**
  - Hospital reservations (`mode: 'centre'`) MUST set `accepted_centre_id = [centre_uuid]` and NEVER mention "Donor", "SMS", or "Broadcast".
  - Voluntary donor alerts (`mode: 'donor'`) MUST set `accepted_centre_id = NULL`. Donor dashboards (`/donor`) must ONLY show requests where `accepted_centre_id IS NULL`.
- **Dynamic Data Only:** Never hardcode demo users (like `Vikram Kulkarni`) or single hospital UUIDs; always load dynamically from Supabase via `auth.uid()`.
- **Route Protection:** Keep `/src/middleware.ts` strictly enforcing `role === 'admin'` on `/admin` and `role IN ('blood_centre', 'admin')` on `/centre`. Never allow public self-registration for `role = 'admin'`.

---

### 3. Security, RLS & Indian Health-Tech Compliance
- **DPDP Act 2023:** Keep donor `+91` phone numbers strictly masked until an authenticated donor explicitly accepts the request. Patients must NEVER be able to self-accept requests or unlock contacts.
- **NBTC Rules:** Enforce **90-day cooldown for male donors** and **120-day cooldown for female donors**.
- **CDSCO / Admin Oversight:** New Blood Centre signups must default to `verification_status = 'pending'`. All admin approvals/flags must write to `public.audit_logs`.
- **PostgreSQL Hardening:** Every `SECURITY DEFINER` RPC must explicitly include `SET search_path = public, pg_temp`.

---

### 4. Hard "Do Not" Rules & Verification Checklist
- **NEVER** attach placeholder or YouTube URLs to call buttons—always use clean `href="tel:+91..."` links paired with a **"Copy Phone Number"** button.
- **ALWAYS** run `npx tsc --noEmit` and `npm run build` after changes, and run Supabase security advisors after any database migration.

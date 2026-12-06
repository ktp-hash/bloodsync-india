# BloodSync — Product Requirements Document (v1.0)

*Prepared by: Principal Technical PM & Healthcare Solutions Architect · 24 November 2026 · Status: Engineering-ready baseline · Stack: Next.js (App Router) + Supabase + PostgreSQL/PostGIS on Vercel*

## 1. Executive Summary & Success Metrics

### 1.1 Problem Statement (India context)

When a patient needs blood urgently in India, families still rely on WhatsApp forwards, calls to unverified numbers, and walking between Blood Centres. Three failures recur: (1) **no live visibility** of component-level stock (PRBC, SDP, RDP, FFP) across licensed Blood Centres; (2) **donor discovery is slow and unsafe**, often ending in illegal paid or professional donors; (3) **fake or duplicate panic requests** erode donor trust and cause alert fatigue. Tier-2/3 cities face the worst gaps: fewer centres, patchy e-RaktKosh updates, and low-bandwidth mobile networks.

### 1.2 Product Vision

BloodSync connects **voluntary donors, requesters (patients/attendants), hospitals and licensed Blood Centres** in real time. Every institution is verified against Form 28-C / SBTC NOC / Schedule K records, every donor is gated by NBTC eligibility rules, and every phone number stays masked until both sides consent.

### 1.3 Target Personas (summary)

Patient attendant in an emergency (primary); voluntary donor (supply); Blood Centre technician/medical officer (inventory authority); hospital blood-desk coordinator; BloodSync verification admin. Details in Section 2.

### 1.4 Launch KPIs

| # | Metric | Target at launch (90 days post-GA) | Measurement |
| --- | --- | --- | --- |
| K1 | OTP SMS delivery time (send → DLR) | p95 < 5 s, p99 < 12 s | `sms_outbox.delivered_at - queued_at` |
| K2 | OTP login success (first attempt) | ≥ 92% | Auth funnel events |
| K3 | Time-to-first-donor-response | median < 10 min, p90 < 20 min | `request_responses.responded_at - blood_requests.created_at` |
| K4 | Emergency fulfilment rate within 24 h (requests with slip or verified hospital) | ≥ 60% in launch cities | `status = fulfilled` / total non-cancelled |
| K5 | Fake/abusive request rate | < 2% of requests | Admin flags + auto-expired unverified |
| K6 | Verified Blood Centres updating stock within last 24 h | ≥ 70% | `inventory_levels.updated_at` |
| K7 | Mobile LCP on throttled 4G (Slow 4G profile) | < 2.5 s; initial JS ≤ 150 KB gzip on request flow | Lighthouse CI + RUM |
| K8 | Requester 3-click flow completion | ≥ 85% submit within 60 s | Funnel analytics |
| K9 | Donor 90-day retention (re-opened availability) | ≥ 35% | Cohort query |
| K10 | Blended SMS cost per fulfilled request | ≤ ₹25 | Provider invoices / fulfilled count |
| K11 | Paid-donor policy violations reaching a live listing | 0 (auto-flag < 5 min) | Moderation logs |

### 1.5 Non-Goals (MVP)

BloodSync does **not** sell blood, collect payments, offer medical advice, determine final donor suitability (the Blood Centre medical officer does), or list paid/professional donors. No direct e-RaktKosh API sync in MVP (manual ID capture only).

### 1.6 Operating Assumptions (concrete decisions)

- Launch cities: Bengaluru, Hyderabad, Chennai, Pune, Delhi NCR, plus Tier-2 pilots Mysuru, Hubballi-Dharwad, Davanagere and Chitradurga district. Seeded from the India Post pincode dataset.
- Languages at MVP: English, Hindi, Kannada (i18n via `next-intl`; message keys designed for Telugu, Tamil, Marathi in V1.1).
- SMS gateway: MSG91 primary, Kaleyra fallback behind one adapter interface. Email: Resend. Push: Web Push (VAPID) on an installable PWA.
- Distances computed on `geography` (metres), shown in km.

## 2. User Personas & RBAC Matrix

### 2.1 Personas

| Persona | Role key(s) | Context & need | Design implication |
| --- | --- | --- | --- |
| **Ramesh, 42, attendant** at a district hospital, 4G with frequent drops | `requester` | Needs B+ PRBC within hours; no time to register | Phone OTP only; request in 3 taps; offline-tolerant form |
| **Ananya, 27, software engineer, repeat donor** | `donor` | Wants to help nearby, not be spammed | Radius, quiet hours, cooldown clarity, masked phone |
| **Dr. Meera, medical officer, licensed Blood Centre** | `centre_admin` | Needs fast stock updates between collections | Keyboard-friendly desktop grid, bulk update, expiry highlights |
| **Suresh, technician** | `centre_staff` | Updates counts on a phone at the counter | Large steppers (+/−), one-tap batch entry |
| **Hospital blood-desk coordinator** | `hospital_coordinator` | Posts requests for admitted patients; verifies slips | Verified-hospital fast lane, bulk requests |
| **Priya, BloodSync verifier** | `admin_verifier` | Checks Form 28-C, SBTC NOC, expiry | Document viewer with checklist and audit trail |
| **Platform owner** | `admin_super` | Abuse control, analytics, policy | Full audit access, role management |

A user may hold multiple roles (a donor can also be a requester). Roles are stored in `profiles.roles` and mirrored into the JWT `app_metadata.roles` by an Auth hook.

### 2.2 RBAC Matrix

Legend: **C** create, **R** read, **U** update, **D** delete, **own** only own records, **org** only own organisation, **masked** phone hidden, **—** no access.

| Resource / Action | Requester | Donor | Blood Centre / Hospital staff | Admin Verifier | Admin Super |
| --- | --- | --- | --- | --- | --- |
| Own profile | CRU own | CRU own | CRU own | CRU own | CRU own |
| Search verified centres and stock | R | R | R | R | R |
| Search donors (aggregate counts only) | R count by group and radius | — | R count | R | R |
| Individual donor identity/phone | — | own | masked, revealed only after the donor accepts that request | — (break-glass with audit) | — (break-glass with audit) |
| Donor eligibility and availability | — | CRU own | R accepted donors only | R | R |
| Create blood request | C own | C own | C (org-linked, verified-hospital fast lane) | C on behalf (audited) | C |
| View blood request | R own | R requests targeted at them (masked requester) | R requests targeted at org or posted by org | R all | R all |
| Upload requisition slip | C own | — | C org | R | R |
| Accept or decline request | — | U own response | U org response | — | — |
| Mark fulfilled | U own request | U own response (en route/arrived) | U org response (fulfilled) | U (override) | U |
| Inventory levels and batches | R | — | CRUD org | R | R, U (override) |
| Org profile and licence documents | R public fields | R public fields | CRU org | R all, U status | R all, U status |
| Verification state transitions | — | — | submit for review | U | U |
| Suspend user/org | — | — | — | U (org suspend) | U |
| Broadcast urgent shortage | — | — | C (rate-limited: 3 per 24 h per org) | R | R, U (revoke) |
| Audit logs | — | — | R own org events | R | R |
| Analytics dashboards | — | — | R org | R | R |
| Role assignment | — | — | org\_admin: assign org\_staff | — | CRUD |
| Delete account (DPDP erasure) | own | own | own (org data retained per legal duty) | — | execute on request |

## 3. Functional Requirements & User Stories

Priority tags: **P0** MVP, **P1** V1.1, **P2** V2.

### 3.1 Phone OTP Auth & Onboarding

**Requirements**

- Login identifier is an Indian mobile in E.164 `+91` followed by a ten-digit number starting 6–9. Client normalises input (strips `0`, `91`, spaces) and server validates with a regex check constraint.
- Supabase Auth Phone provider with the **Send SMS Auth Hook** pointed at the Edge Function `send-dlt-sms`. The hook receives the OTP and routes through the DLT OTP template (Section 4.3).
- OTP is 6 digits, expires in 300 s, 5 verify attempts per OTP, resend cooldown 30 s, max 5 OTP sends per phone per hour, 15 per IP per hour, 3 sends per device fingerprint per 10 minutes.
- Email + password is enabled only for `hospital_coordinator`, `centre_admin`, and admin roles (desktop portal). Admin roles require TOTP MFA (AAL2).
- First login runs a role-selection sheet (I need blood / I want to donate / I represent a Blood Centre or Hospital). Requesters can skip all profile fields except name.
- Session: 30-day refresh for mobile PWA; admin sessions 8 hours.
- DPDP consent is captured at first health-data entry, not at login (Section 7).

**User Stories**

| ID | Story | Acceptance Criteria (Given / When / Then) | Pri |
| --- | --- | --- | --- |
| AUTH-01 | As Ramesh, I log in with only my mobile number | **Given** I am on the login page with a valid +91 number, **When** I tap Get OTP, **Then** an OTP SMS is queued within 1 s, the OTP field is focused with SMS autofill (`autocomplete=one-time-code`), and the screen shows a 30 s resend timer. | P0 |
| AUTH-02 | As a user I enter a wrong OTP | **Given** I entered 3 wrong codes, **When** I submit a fourth wrong code, **Then** I see how many attempts remain; after 5 failures the OTP is invalidated and I must request a new one. | P0 |
| AUTH-03 | As the platform I block SMS pumping | **Given** a phone requested 5 OTPs in the last hour, **When** a 6th is requested, **Then** the API returns HTTP 429 with `retry_after`, no SMS is sent, and an `otp_abuse` audit event is written. | P0 |
| AUTH-04 | As a centre admin I sign in on desktop | **Given** my org is Verified or Under Review, **When** I sign in with email and password, **Then** I am prompted for TOTP if MFA is enrolled, and land on the org dashboard. | P0 |
| AUTH-05 | As an admin I must use MFA | **Given** I hold an admin role without MFA enrolled, **When** I sign in, **Then** I am forced through TOTP enrolment before any admin route loads. | P0 |
| AUTH-06 | As a user I change my mobile number | **Given** I am signed in, **When** I verify an OTP on the new number, **Then** `profiles.phone_e164` updates, the old number is released after 24 h, and an audit event is stored. | P1 |

### 3.2 Geospatial Search & ABO/Rh Compatibility Engine

**Requirements**

- Search inputs: blood group (8 values), component (Whole Blood, PRBC, SDP, RDP, FFP), radius (5, 10, 25, 50 km), optional **Include compatible groups** toggle (on by default), location source: browser geolocation → saved pincode → typed pincode (centroid fallback from `pincodes`).
- Backend RPC `search_blood_centres(lat, lng, radius_km, component, blood_group, include_compatible, limit)` uses `ST_DWithin(location, point, radius_m)` ordered by distance, returns only `verification_status = 'verified'` orgs with `units_available - units_reserved > 0` for any compatible group.
- Compatibility is computed in SQL by the function `compatible_donor_groups(recipient_group, component)` (matrices in Section 4.1). Results display **Exact match** first, then **Compatible**, each labelled.
- Each centre card shows: name, distance, **stock freshness** (Updated 12 min ago, amber after 24 h, grey and Stale after 72 h), units, **processing charge** per component, open-now/24x7, trust badge, one-tap Call and Directions (deep links `tel:` and `geo:`/Google Maps).
- Donor search is **never a browsable list**. Requesters see only anonymised counts (for example 7 eligible B+ donors within 10 km); individual donors are contacted only through the request broadcast.
- Pincode fallback: if geolocation is denied or accuracy > 5 km, the user types a 6-digit pincode; nearest centres by centroid.

| ID | Story | Acceptance Criteria | Pri |
| --- | --- | --- | --- |
| SRCH-01 | As Ramesh I find PRBC B+ within 10 km | **Given** I allow location, **When** I choose B+, PRBC, 10 km, **Then** verified centres within 10 km with stock for B+, B−, O+ or O− PRBC are listed nearest first with compatible groups flagged, within 1.5 s p95 server time. | P0 |
| SRCH-02 | As a user without GPS I search by pincode | **Given** geolocation is denied, **When** I enter 577501, **Then** the centroid is used and the list shows a note: Showing results near pincode 577501. | P0 |
| SRCH-03 | As a user I see stale stock warnings | **Given** a centre has not updated in 30 h, **When** it appears in results, **Then** the card shows an amber Updated 30 h ago label and a Call to confirm button. | P0 |
| SRCH-04 | As a user I see live stock changes | **Given** results are on screen, **When** a centre staff member updates units, **Then** the card updates within 3 s without reload via Realtime. | P0 |
| SRCH-05 | As a platform I prevent donor scraping | **Given** any non-admin session, **When** it queries donors, **Then** only aggregate counts rounded to the nearest unit with a minimum bucket of 3 are returned; counts below 3 show Fewer than 3. | P0 |

### 3.3 Emergency Request Lifecycle

**Status machine:** `pending` → `accepted` → `en_route` → `fulfilled`; terminal alternatives `cancelled` and `expired`; moderation side-state `flagged`.

| From | To | Trigger | Guard |
| --- | --- | --- | --- |
| (new) | `pending` | Requester submits | Rate limit passed; profile phone verified |
| `pending` | `accepted` | First donor or centre accepts | Responder verified and eligible; units remaining > 0 |
| `accepted` | `en_route` | Responder taps On my way | Responder is the accepted party |
| `en_route` | `fulfilled` | Requester or centre confirms | Confirmation recorded; donation optionally logged |
| any non-terminal | `cancelled` | Requester cancels | Reason required |
| `pending` or `accepted` | `expired` | Cron at `expires_at` | Default TTL: Critical 6 h, Urgent 24 h, Planned 72 h |
| `pending` | `flagged` | Admin or auto-rule | Slip rejected, duplicate, or paid-donor keyword |

**Requirements**

- **3-click flow**: (1) pick blood group and component on the home screen, (2) confirm hospital (autocomplete from verified hospitals, else typed with pincode) and units, (3) tap Send Request. Patient name, urgency, and slip are optional on the first pass and can be added after sending.
- **Requisition slip upload** (hospital blood requisition form): optional but incentivised. Image or PDF ≤ 5 MB, client-side compressed to ≤ 800 KB, stored in the private Storage bucket `requisition-slips`. Requests **with slip or from a verified hospital** get the Verified Request badge, a wider broadcast radius (up to 25 km), and priority SMS. Requests **without slip** broadcast only in-app and by push to donors within 5 km, and are limited to 2 SMS-eligible donors until a slip is attached or a centre confirms.
- **Fake request mitigation**: phone-OTP-verified requester only; max 3 open requests per phone and 5 per 24 h; one open request per patient and component (fuzzy match on patient name + hospital); trust score 0–100 (account age, slip, past fulfilled requests, reports); keyword and phone-number filter on free-text fields (blocks the strings paid, price, rate per unit, and any digit sequence ≥ 8 in notes); admin and centre staff can flag; three confirmed flags suspend the requester.
- **Paid-donor guardrail**: free-text is scanned on write; a hit sets `status = flagged`, hides the request from broadcasts, and creates a moderation task. The request form shows: Blood donation in India must be voluntary and unpaid. Paid donors are illegal.
- Requester timeline screen shows live status through Realtime, with the centre or donor first name and ETA once accepted.

| ID | Story | Acceptance Criteria | Pri |
| --- | --- | --- | --- |
| REQ-01 | As Ramesh I submit a request in 3 taps | **Given** I am logged in, **When** I choose B+, PRBC, hospital, 2 units and tap Send, **Then** the request is `pending`, targets are computed within 2 s, and I see Alerting nearby donors and centres with a live counter of notified parties. | P0 |
| REQ-02 | As a requester I attach a slip later | **Given** my request is pending without a slip, **When** I upload a valid JPEG, **Then** the slip is stored, a Verified Request badge appears after slip review or hospital confirmation, and the broadcast radius widens. | P0 |
| REQ-03 | As a platform I stop spam | **Given** a phone has 3 open requests, **When** it submits a fourth, **Then** the API returns 429 with the message Please close or fulfil an open request first. | P0 |
| REQ-04 | As a donor I accept | **Given** I received an alert and am eligible, **When** I tap I can donate, **Then** the request becomes `accepted`, my phone is revealed to the requester, and the requester's phone is revealed to me (mutual acceptance). | P0 |
| REQ-05 | As a centre I fulfil | **Given** my centre has the stock, **When** I tap Reserve and Confirm, **Then** `units_reserved` increases, the request becomes `accepted`, and the requester sees the centre address and pickup instructions. | P0 |
| REQ-06 | As a requester I cancel | **Given** an open request, **When** I cancel with a reason, **Then** all targets are notified Request closed, reserved units are released, and the request becomes `cancelled`. | P0 |
| REQ-07 | System expiry | **Given** `expires_at` has passed, **When** the cron runs, **Then** status becomes `expired`, requester is notified, and a Re-post button appears. | P0 |

### 3.4 Donor Management & NBTC Cooldown Engine

**Requirements**

- Registration collects: name, `+91` phone (already from login), blood group (self-declared), date of birth (age 18–65 enforced), sex (for cooldown), weight (≥ 45 kg), city, pincode, optional precise location, health self-declaration, and explicit consent for blood-group and health data (Section 7).
- **Live availability toggle**: Available now, with auto-off after 12 hours (configurable 2, 6, 12, 24 h) so stale donors never receive alerts. Only donors whose `eligibility_status = eligible` can toggle on.
- **Cooldown timers**: after a logged whole-blood donation, `next_eligible_at = donated_at + 90 days` (male) or `+ 120 days` (female). The donor home screen shows a countdown ring and the date; the toggle is disabled during cooldown.
- **Temporary deferral toggles**: fever or illness, antibiotics, tattoo or piercing, vaccination, recent surgery, travel to malaria zone, pregnancy or lactation; each sets `deferral_until` from the deferral table (Section 4.2).
- **Donation logging**: a donor self-logs a donation (status `self_reported`) or a centre confirms it (status `centre_verified`). Only centre-verified donations count towards badges; both start the cooldown.
- Alerts respect: availability on, not in cooldown, ABO/Rh compatible, within the donor's `notify_radius_km` (default 10), outside quiet hours 22:00–06:00 IST unless request urgency is Critical, and fewer than 3 alerts in the last 24 h.
- Donors never see raw requester phone numbers before they accept; requesters never see donor names or numbers before the donor accepts.

| ID | Story | Acceptance Criteria | Pri |
| --- | --- | --- | --- |
| DON-01 | As Ananya I register as donor | **Given** I am 27, 58 kg, **When** I complete the form and consent, **Then** `eligibility_status = eligible` and the availability toggle is enabled. | P0 |
| DON-02 | As a 17-year-old I am blocked | **Given** my DOB gives age 17, **When** I submit, **Then** registration is refused with You can register from age 18 and no health data is stored. | P0 |
| DON-03 | Cooldown after donation (female) | **Given** I log a donation on 1 Dec, **When** I view the app, **Then** `next_eligible_at` = 30 Mar (120 days), toggle is disabled with a countdown, and no alerts are sent. | P0 |
| DON-04 | Temporary deferral | **Given** I toggle Got a tattoo recently, **When** saved, **Then** status is `temp_deferred` with a date from the deferral table and I am auto-restored by the daily cron. | P0 |
| DON-05 | Auto-off availability | **Given** I turned availability on 12 h ago, **When** the window lapses, **Then** I am set to unavailable and receive a gentle push: Still around? Turn availability on again. | P0 |
| DON-06 | Donation history | **Given** I have past donations, **When** I open History, **Then** I see date, centre, component, verification state, and total lives potentially helped (3 per donation, shown as an estimate). | P1 |

### 3.5 Blood Centre Inventory Management

**Requirements**

- Components: `whole_blood`, `prbc`, `sdp`, `rdp`, `ffp`; groups: A+, A−, B+, B−, AB+, AB−, O+, O−. Grid of 5 × 8 cells.
- Two entry modes: **Quick counts** (stepper per cell, saves with debounce 800 ms) and **Batch mode** (each unit batch with collection date and expiry date, for expiry tracking). Quick counts create or adjust a synthetic batch.
- **Default shelf-life rules** (editable per centre, shown to the user): whole blood 35 days (CPDA-1), PRBC 35 days (CPDA-1) or 42 days (additive solution), RDP and SDP 5 days, FFP 1 year frozen at −30 °C or below. Batches within 48 h of expiry (platelets within 24 h) are highlighted red and auto-excluded from results at expiry via cron.
- **Processing charge transparency**: each centre lists per-component charges in ₹ with a source note (State/NBTC schedule or centre-specific, with a reference document). Seed values per component follow NBTC advisory ceilings and are admin-editable by state. The UI states: Charges are cost recovery for processing, not the price of blood.
- Reservation: when a request is accepted by a centre, units are placed in `units_reserved`; reservation expires after 4 h unless the requester confirms pickup.
- Staff attribution: each inventory write stores `updated_by`; an `inventory_events` ledger keeps before/after values.
- **Urgent shortage broadcast**: a centre admin can broadcast Urgent need: O− PRBC to donors in the radius; limits and templates per Section 4.3.

| ID | Story | Acceptance Criteria | Pri |
| --- | --- | --- | --- |
| INV-01 | As Suresh I update a count in one tap | **Given** the grid is open, **When** I tap + on O+ PRBC, **Then** units\_available increments, the cell flashes, and searchers see the change within 3 s. | P0 |
| INV-02 | Batch with expiry | **Given** I add 3 units of SDP collected today, **When** saved, **Then** `expires_at` = collection + 5 days and the batch appears in the expiry list. | P0 |
| INV-03 | Expiry auto-removal | **Given** a batch has passed `expires_at`, **When** the hourly cron runs, **Then** its status becomes `expired`, units are removed from available stock, and the event is logged. | P0 |
| INV-04 | Unverified centre cannot publish | **Given** an org is `under_review`, **When** staff edit stock, **Then** data is saved but not visible to searchers until Verified. | P0 |
| INV-05 | Charges visible | **Given** a centre lists PRBC at ₹1,550, **When** a requester views it, **Then** the card shows the charge and the cost-recovery note. | P0 |
| INV-06 | Urgent broadcast limits | **Given** my centre sent 3 broadcasts in 24 h, **When** I try a fourth, **Then** it is blocked with the remaining wait time. | P0 |

### 3.6 TRAI DLT SMS & Multi-Channel Notification Engine

**Requirements**

- All SMS goes through one Edge Function, `send-dlt-sms`, which accepts a **template key** and typed variables, never free text. Variables are validated against each template's registered limits (≤ 30 characters each; truncation with ellipsis on word boundary; names reduced to first name).
- Routing priority per notification type: **Push first (free, instant)** for already-subscribed donors, then SMS after 60 s if the donor has not opened the push and urgency is Urgent or Critical; Critical sends SMS and push simultaneously.
- Channels: SMS (DLT), Web Push (VAPID), in-app Realtime toast, Email (Resend) for licence expiry and admin notices. WhatsApp Business is V2.
- Outbox pattern: every message is a row in `sms_outbox` or `notifications`; delivery receipts (DLR) arrive via a webhook Edge Function and update status.
- Per-user preferences: channel toggles, quiet hours, language; OTP and request-acceptance confirmations are non-optional.
- Full DLT data model, payload, and template registry are in Sections 4.3 and 5.

| ID | Story | Acceptance Criteria | Pri |
| --- | --- | --- | --- |
| NOT-01 | Emergency alert reaches nearby donors | **Given** a request with 40 eligible donors in radius, **When** it is created, **Then** at most 25 donors are alerted in the first wave ordered by distance, with wave 2 after 5 minutes if no acceptance. | P0 |
| NOT-02 | Push before SMS | **Given** a donor has push enabled, **When** an Urgent alert is created, **Then** push is sent immediately and SMS only if unopened after 60 s. | P0 |
| NOT-03 | Variable overflow | **Given** a hospital name of 48 characters, **When** the SMS is composed, **Then** the variable is truncated to 30 characters without breaking the DLT template match. | P0 |
| NOT-04 | DLR tracking | **Given** an SMS was sent, **When** the provider webhook posts DLR, **Then** `delivered_at` or `failed_reason` is stored and failures retry through the fallback provider once. | P0 |

### 3.7 Admin & CDSCO/SBTC Verification Portal

**Requirements**

- Queue of orgs by state: Unverified → Under Review → Verified → Suspended / License Expired.
- Checklist per org type:
  - **Full Blood Centre**: Form 28-C number and PDF, issue date, `license_valid_until`, SBTC NOC (mandatory for trust or voluntary-run centres, optional with reason for private and hospital-attached centres), e-RaktKosh ID, medical officer name and registration number, address proof, authorised signatory ID.
  - **Hospital Blood Storage Centre**: Schedule K (Item 5B) approval document and number, parent Blood Centre link (must itself be Verified), hospital registration or clinical establishment registration.
  - **Hospital (requester-only, no inventory)**: registration certificate and authorised coordinator phone verification.
- Admin actions: approve, request more info (with templated reasons), reject, suspend, reinstate. Every action writes `verification_events` and `audit_logs`.
- **Verified** orgs display the CDSCO/SBTC Verified badge (text: *Licence verified by BloodSync on \[date\]; valid until \[date\]*). BloodSync states clearly that verification is a document check, not a regulatory endorsement.
- Daily cron `check-license-expiry`: alerts at 30, 14, 7 and 1 days before `license_valid_until` (email to org admins, SMS DLT template, in-app banner, admin task); on expiry day sets `verification_status = 'license_expired'`, hides inventory from search, and rejects new requests routed to the org.
- Moderation console: flagged requests, reports against donors, paid-donor keyword hits, duplicate accounts; actions: dismiss, warn, suspend, ban.
- Analytics: active requests map, fulfilment funnel, median response times, stock freshness by city, SMS spend and DLR rate.
- Break-glass access to a donor's contact needs a typed reason, is rate-limited, and is written to `audit_logs` with admin ID.

| ID | Story | Acceptance Criteria | Pri |
| --- | --- | --- | --- |
| ADM-01 | Verify a Full Blood Centre | **Given** an org with Form 28-C, SBTC NOC, e-RaktKosh ID and expiry in 14 months, **When** the verifier checks all items and approves, **Then** state is `verified`, the badge shows, and inventory becomes searchable. | P0 |
| ADM-02 | Reject with reason | **Given** the 28-C is illegible, **When** I choose Request more info with reason, **Then** the org is notified by email and SMS and state returns to `unverified`. | P0 |
| ADM-03 | Expiry warning | **Given** an org expires in 30 days, **When** the cron runs, **Then** an email, SMS, and admin task are created exactly once for that milestone. | P0 |
| ADM-04 | Auto-suspend on expiry | **Given** expiry date is today, **When** the cron runs after 00:05 IST, **Then** status is `license_expired`, inventory is hidden, and open requests targeted at the org are re-routed. | P0 |
| ADM-05 | Paid-donor flag | **Given** a request note contains rate per unit, **When** saved, **Then** it is flagged within 5 minutes and appears at the top of the moderation queue. | P0 |

## 4. Domain-Specific Logic

### 4.1 ABO/Rh Blood & Component Compatibility Matrix

The matching engine never gives clinical advice. It ranks inventory and donors so a requester can show the hospital doctor sensible options; the treating doctor and the Blood Centre cross-match decide.

**A. Whole Blood** (ABO-identical, Rh-compatible; rarely issued in India as components dominate, but listed by many centres)

| Recipient | Whole Blood donor groups, in preference order |
| --- | --- |
| O− | O− |
| O+ | O+, O− |
| A− | A− |
| A+ | A+, A− |
| B− | B− |
| B+ | B+, B− |
| AB− | AB− |
| AB+ | AB+, AB− |

**B. Packed Red Blood Cells (PRBC)** (red cell compatibility: donor red cells must not carry antigens the recipient lacks)

| Recipient | PRBC donor groups, in preference order |
| --- | --- |
| O− | O− |
| O+ | O+, O− |
| A− | A−, O− |
| A+ | A+, A−, O+, O− |
| B− | B−, O− |
| B+ | B+, B−, O+, O− |
| AB− | AB−, A−, B−, O− |
| AB+ | AB+, AB−, A+, A−, B+, B−, O+, O− |

**C. Platelets (SDP and RDP)** (ABO-identical preferred; ABO-compatible accepted; Rh matters because platelet concentrates carry residual red cells)

| Recipient | First preference | Acceptable | Rule |
| --- | --- | --- | --- |
| O− | O− | A−, B−, AB− | Rh-negative only |
| O+ | O+ | O−, A+, B+, AB+, A−, B−, AB− | Any Rh |
| A− | A− | O−, B−, AB− | Rh-negative only |
| A+ | A+ | A−, O+, O−, B+, AB+, B−, AB− | Any Rh |
| B− | B− | O−, A−, AB− | Rh-negative only |
| B+ | B+ | B−, O+, O−, A+, AB+, A−, AB− | Any Rh |
| AB− | AB− | A−, B−, O− | Rh-negative only |
| AB+ | AB+ | AB−, A+, B+, O+, A−, B−, O− | Any Rh |

UI note on every Rh-negative platelet request: Rh-positive platelets given to an Rh-negative patient need anti-D cover within 72 h; ask the treating doctor. The Rh-negative-only rule above applies as the default filter for female patients under 50 and children; the requester can switch the filter off.

**D. Fresh Frozen Plasma (FFP)** (reversed ABO logic: donor plasma must not contain antibodies against recipient red cells; Rh is irrelevant)

| Recipient | FFP donor groups, in preference order |
| --- | --- |
| O (+ or −) | O, A, B, AB |
| A (+ or −) | A, AB |
| B (+ or −) | B, AB |
| AB (+ or −) | AB |

**Engine rules**

1. Implemented as table `blood_compatibility(component, recipient_group, donor_group, rank smallint)` seeded from the tables above; function `compatible_donor_groups(recipient_group, component, include_compatible boolean)` returns `donor_group, rank`.
2. Results sort by `rank` then distance. Rank 1 is labelled **Exact match**; rank ≥ 2 **Compatible**.
3. **O− conservation**: when the recipient is Rh-positive, O− is listed last and carries the label Universal donor group; kept for Rh-negative and emergency use.
4. For **donor** targeting the logic is inverted: a request for recipient group X targets donors whose group appears in `compatible_donor_groups(X, 'prbc')`, except for platelet or plasma requests (apheresis donors only for SDP; component per table C or D).
5. Whole Blood donor matching uses the whole-blood table; SDP requests target donors flagged `apheresis_capable = true` and verified at a centre.

### 4.2 NBTC Donor Eligibility & Cooldown State Machine

BloodSync stores **self-declared** eligibility to filter alerts. The Blood Centre medical officer performs the final screening (haemoglobin, blood pressure, history). This is stated on every donor screen. All thresholds below live in the `eligibility_rules` table (admin-editable, versioned) so the medical advisory board can change them without a deploy; launch needs written sign-off from a clinical advisor on the seeded values.

**Seed rules**

| Rule | Seed value |
| --- | --- |
| Age | 18 to 65 years inclusive on donation date |
| Minimum weight | 45 kg |
| Haemoglobin (checked by centre, not self-declared) | ≥ 12.5 g/dL |
| Whole-blood cooldown, male | 90 days |
| Whole-blood cooldown, female | 120 days |
| Apheresis (SDP) minimum gap, SDP to SDP | 14 days, max 24 per rolling 12 months |
| Whole blood → apheresis | 14 days |
| Apheresis → whole blood | 14 days |
| Alert quiet hours | 22:00 to 06:00 IST (bypassed only for Critical) |

The apheresis intervals above are deliberately conservative defaults; centre medical officers may apply the shorter intervals permitted by national guidance during screening.

**States**

| State | Meaning | Can receive alerts |
| --- | --- | --- |
| `incomplete` | Registered but health declaration or consent missing | No |
| `eligible` | Passes age, weight, no active cooldown or deferral | Yes if availability toggle on |
| `cooldown` | Within sex-based interval after last donation | No |
| `temp_deferred` | Active temporary deferral until `deferral_until` | No |
| `perm_deferred` | Permanent medical deferral (self-declared, e.g. HIV, hepatitis B/C, certain cardiac or cancer histories) | No; data retained only as a flag |
| `age_out` | Under 18 or over 65 | No |
| `suspended` | Admin action for abuse or paid-donor behaviour | No |

**Transitions**

| From | To | Trigger |
| --- | --- | --- |
| `incomplete` | `eligible` | Declaration complete, age and weight pass, consent stored |
| `eligible` | `cooldown` | Donation logged (self-report or centre); `next_eligible_at` = donated\_at + 90/120 days (apheresis: + gap) |
| `cooldown` | `eligible` | Daily cron: `now() >= next_eligible_at` and no deferral |
| `eligible` | `temp_deferred` | Donor sets a deferral reason |
| `temp_deferred` | `eligible` | Daily cron: `deferral_until` passed; donor re-confirms declaration in one tap |
| any | `perm_deferred` | Donor selects permanent condition or centre marks it |
| any | `age_out` | DOB check on login and daily cron |
| any | `suspended` / back | Admin |

**Temporary deferral table (seeded, configurable)**

| Reason key | Deferral | Notes |
| --- | --- | --- |
| `fever_illness` | 14 days after full recovery |  |
| `antibiotics` | 7 days after the last dose |  |
| `tattoo_piercing` | 12 months | Conservative; reduce only after advisor sign-off |
| `vaccination_nonlive` | 48 hours |  |
| `vaccination_live` | 28 days |  |
| `major_surgery` | 12 months |  |
| `minor_surgery_dental` | 6 months / 24 hours dental cleaning |  |
| `malaria_history_or_travel` | 3 months |  |
| `pregnancy_lactation` | 12 months after delivery | Female donors only |
| `recent_alcohol` | 24 hours |  |

**Eligibility evaluation** (SQL function `evaluate_donor_eligibility(donor_id)` runs in trigger on `donors` and `donations` and in the daily cron):

```sql
-- priority order: suspended > perm_deferred > age_out > temp_deferred > cooldown > incomplete > eligible
next_eligible_at := greatest(
  last_whole_blood_at + (case sex when 'male' then interval '90 days' else interval '120 days' end),
  last_apheresis_at + interval '14 days');
```

### 4.3 TRAI DLT SMS Template Registry & Payload

**DLT registration identities** (obtained from the operator DLT portal, e.g. Jio, Airtel, Vi, BSNL; the gateway such as MSG91 maps them):

| Field | Spec | BloodSync value |
| --- | --- | --- |
| `PE_ID` | Principal Entity ID, 19 digits | Issued at entity registration; env `DLT_PE_ID` |
| Header / Sender ID | 6 alphabetic characters | `BLDSNC` (transactional header, registered against `PE_ID`) |
| `template_id` | Content Template ID, 19 digits, one per template | Issued per template; stored in `dlt_templates.template_id` |
| Category | Service Implicit (Transactional route) | All templates below; no promotional content permitted in these |
| Whitelisted URL domain | Registered in DLT | `bloodsync.in` (short links `bloodsync.in/r/<code>`) |

**Variable rules**: each `{#var#}` maps to a named slot; max 30 characters per variable value after substitution (the OTP slot is 6). The Edge Function truncates on a word boundary, strips emoji and non-GSM characters unless the template is registered as Unicode, reduces names to first name, and rejects any variable containing a URL except the whitelisted domain.

**Template Registry (ready to register)**

| Key | Purpose | Route | Template text (as submitted) | Variable map |
| --- | --- | --- | --- | --- |
| `OTP_LOGIN` | Login and verification OTP | Service Implicit | `{#var#} is your BloodSync OTP. Valid for 5 minutes. Do not share this code with anyone. - BLDSNC` | v1 `otp` (6 digits) |
| `EMERGENCY_ALERT` | Alert to nearby donors | Service Implicit | `BloodSync URGENT: {#var#} {#var#} needed at {#var#}, {#var#} ({#var#} km away). Respond: {#var#} - BLDSNC` | v1 `blood_group` (≤ 3), v2 `component` (≤ 12), v3 `hospital` (≤ 30), v4 `city` (≤ 30), v5 `distance_km` (≤ 5), v6 `short_link` (≤ 30) |
| `REQUEST_ACCEPTED` | To requester when a donor or centre accepts | Service Implicit | `BloodSync: {#var#} has accepted your request {#var#} for {#var#} blood. View contact details: {#var#} - BLDSNC` | v1 `responder_first_name_or_centre` (≤ 30), v2 `request_code` (≤ 10), v3 `blood_group` (≤ 3), v4 `short_link` (≤ 30) |
| `DONOR_ACCEPT_CONFIRM` | To donor after accepting | Service Implicit | `BloodSync: Thank you {#var#}. Please contact the requester for request {#var#} at {#var#} soon. Details: {#var#} - BLDSNC` | v1 `donor_first_name` (≤ 30), v2 `request_code` (≤ 10), v3 `hospital` (≤ 30), v4 `short_link` (≤ 30) |
| `LICENSE_EXPIRY` | To Blood Centre admins | Service Implicit | `BloodSync: Form 28-C licence of {#var#} expires on {#var#}. Renew and upload the new licence at {#var#} to remain listed as Verified. - BLDSNC` | v1 `org_name` (≤ 30), v2 `expiry_date` (DD-MMM-YYYY, 11), v3 `short_link` (≤ 30) |
| `CENTRE_SHORTAGE` | Urgent shortage broadcast by a Blood Centre | Service Implicit | `BloodSync URGENT: {#var#} needs {#var#} donors near {#var#}. If you can donate, open {#var#} - BLDSNC` | v1 `org_name` (≤ 30), v2 `blood_group` (≤ 3), v3 `city` (≤ 30), v4 `short_link` (≤ 30) |

Compliance notes: (1) Messages go only to users who registered and consented in-app to alerts (recorded in `consents`), which is what keeps them in the Service Implicit class; fund-raising, donation camps and marketing are Promotional and need separate consent templates and the promotional route (V2). (2) Operators may require wording edits at approval; the registry stores the approved final text and a content hash, and the function refuses to send if the rendered message does not match the registered pattern. (3) A legal review of the Service Implicit classification of donor alerts is a launch gate.

**Internal call contract for `send-dlt-sms`** (service role only; invoked by other Edge Functions and the Supabase Auth Send SMS hook):

```json
{
  "template_key": "EMERGENCY_ALERT",
  "to_e164": "+919876543210",
  "variables": {
    "blood_group": "B+",
    "component": "PRBC",
    "hospital": "District Hospital Chitradurga",
    "city": "Chitradurga",
    "distance_km": "3.2",
    "short_link": "bloodsync.in/r/K7Q2M"
  },
  "idempotency_key": "req_8f21:donor_c3d9:alert",
  "request_id": "8f21c1c4-...",
  "priority": "critical"
}
```

The function loads the template row, validates variables, renders the text, writes `sms_outbox` (status `queued`), then calls the provider adapter. Provider payload (MSG91 Flow style; the adapter maps `template_id` to the gateway's flow reference stored in `dlt_templates.provider_template_ref`):

```json
{
  "template_id": "<provider_template_ref>",
  "short_url": "0",
  "recipients": [
    { "mobiles": "919876543210", "var1": "B+", "var2": "PRBC", "var3": "District Hospital Chitradurga", "var4": "Chitradurga", "var5": "3.2", "var6": "bloodsync.in/r/K7Q2M" }
  ]
}
```

The DLT identifiers sent with the message are `PE_ID`, header `BLDSNC` and the DLT `template_id`, configured on the gateway and recorded in `sms_outbox.dlt_template_id` for audit. For Supabase Auth, the hook receives `{ user: { phone }, sms: { otp } }` and responds `{}` with HTTP 200 on success, or `{ "error": { "http_code": 429, "message": "..." } }` on rate-limit.

## 5. System Architecture & Database Schema (PostgreSQL + Supabase)

### 5.1 Architecture Overview

| Layer | Choice | Responsibility |
| --- | --- | --- |
| Client | Next.js App Router PWA, React Server Components for static shells, client components only for forms, maps-free lists and Realtime widgets; Tailwind + shadcn/ui; `next-intl` | Mobile-first UI, installable, Web Push service worker |
| API | Next.js Route Handlers for BFF concerns (rate-limit, geo-IP hints); **Supabase PostgREST + RPC** for data; **Edge Functions (Deno)** for side effects | Business rules live in Postgres functions (`security definer`, `set search_path = ''`) so every client path obeys them |
| Auth | Supabase Auth: Phone OTP (Send SMS hook → `send-dlt-sms`), Email+Password for institutions, TOTP MFA for admins; Custom Access Token hook adds `roles` and `org_ids` to the JWT | Identity and RBAC claims |
| Data | PostgreSQL 15+ with PostGIS, `pg_cron`, `pg_net`, `pg_trgm` | System of record, geospatial queries, scheduled jobs |
| Realtime | Supabase Realtime (Postgres Changes + Broadcast) | Live stock, request status, donor responses |
| Storage | Private buckets with signed URLs (60 s) | Licence PDFs, requisition slips |
| Messaging | MSG91 primary / Kaleyra fallback (SMS), Resend (email), Web Push (VAPID) | Multi-channel delivery with DLR webhooks |
| Hosting | Vercel (Mumbai `bom1` region for functions), Supabase project in Mumbai (`ap-south-1`) for data residency | Low latency within India |
| CI/CD | GitHub Actions: lint, typecheck, Supabase migration dry-run, pgTAP RLS tests, Playwright smoke tests, Lighthouse CI budgets; Vercel preview per PR | Quality gates |

**Request flow (emergency)**: client RPC `create_blood_request` → row insert (RLS checked) → database webhook (`pg_net`) invokes Edge Function `match-nearby-donors` → it selects targets, writes `request_targets`, enqueues push and `send-dlt-sms` calls → donors respond via RPC `respond_to_request` → Realtime pushes status to the requester.

### 5.2 Schema — Part 1: Extensions, Types, Identity, Donors

Conventions: UUID primary keys (`gen_random_uuid()`), `timestamptz` everywhere (display in IST), snake\_case, soft-delete via `deleted_at` only on `profiles`, all geography columns are `GEOGRAPHY(Point, 4326)` with GiST indexes, distances in metres internally.

```sql
create extension if not exists postgis;
create extension if not exists pgcrypto;
create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists pg_trgm;

create type app_role as enum ('requester','donor','centre_staff','centre_admin','hospital_coordinator','admin_verifier','admin_super');
create type blood_group as enum ('A+','A-','B+','B-','AB+','AB-','O+','O-');
create type blood_component as enum ('whole_blood','prbc','sdp','rdp','ffp');
create type org_type as enum ('blood_centre','hospital_storage','hospital');
create type verification_status as enum ('unverified','under_review','verified','suspended','license_expired');
create type urgency_level as enum ('critical','urgent','planned');
create type request_status as enum ('pending','accepted','en_route','fulfilled','cancelled','expired','flagged');
create type response_status as enum ('notified','accepted','declined','en_route','arrived','fulfilled','withdrawn');
create type donor_status as enum ('incomplete','eligible','cooldown','temp_deferred','perm_deferred','age_out','suspended');

create table pincodes (
  pincode      char(6) primary key check (pincode ~ '^[1-9][0-9]{5}$'),
  office_name  text not null,
  district     text not null,
  state        text not null,
  state_code   char(2) not null,
  centroid     geography(Point,4326) not null
);
create index pincodes_geo_idx on pincodes using gist (centroid);
create index pincodes_district_trgm on pincodes using gin (district gin_trgm_ops);

create table profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  phone_e164    text unique check (phone_e164 ~ '^[+]91[6-9][0-9]{9}$'),
  email         text unique,
  full_name     text not null default '',
  roles         app_role[] not null default '{requester}',
  language      text not null default 'en' check (language in ('en','hi','kn')),
  trust_score   smallint not null default 50 check (trust_score between 0 and 100),
  status        text not null default 'active' check (status in ('active','suspended','deleted')),
  push_enabled  boolean not null default true,
  sms_enabled   boolean not null default true,
  quiet_start   time not null default '22:00',
  quiet_end     time not null default '06:00',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index profiles_roles_idx on profiles using gin (roles);

create table consents (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references profiles(id) on delete cascade,
  purpose      text not null check (purpose in ('health_data_donor','blood_group_display','sms_alerts','push_alerts','location_precise','terms_privacy')),
  policy_version text not null,
  granted_at   timestamptz not null default now(),
  withdrawn_at timestamptz,
  ip_hash      text,
  user_agent   text
);
create index consents_user_purpose_idx on consents (user_id, purpose, granted_at desc);

create table donors (
  user_id          uuid primary key references profiles(id) on delete cascade,
  blood_group      blood_group not null,
  sex              text not null check (sex in ('male','female','other')),
  date_of_birth    date not null check (date_of_birth <= (current_date - interval '18 years')),
  weight_kg        numeric(4,1) not null check (weight_kg >= 45),
  pincode          char(6) not null references pincodes(pincode),
  city             text not null,
  location         geography(Point,4326) not null,
  notify_radius_km smallint not null default 10 check (notify_radius_km in (5,10,25,50)),
  apheresis_capable boolean not null default false,
  is_available     boolean not null default false,
  availability_expires_at timestamptz,
  eligibility_status donor_status not null default 'incomplete',
  deferral_reason  text,
  deferral_until   date,
  last_whole_blood_at date,
  last_apheresis_at   date,
  next_eligible_at    date,
  verified_donation_count int not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
-- location stored rounded to 3 decimals (about 110 m); never returned to other users
create index donors_geo_idx on donors using gist (location);
create index donors_live_idx on donors (blood_group)
  where is_available and eligibility_status = 'eligible';

create table donor_deferrals (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid not null references donors(user_id) on delete cascade,
  reason_key text not null,
  starts_on date not null default current_date,
  until_on date not null,
  created_at timestamptz not null default now()
);
create index donor_deferrals_active_idx on donor_deferrals (donor_id, until_on desc);

create table eligibility_rules (
  rule_key text primary key,
  value_int int,
  value_text text,
  version int not null default 1,
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);

create table blood_compatibility (
  component blood_component not null,
  recipient_group blood_group not null,
  donor_group blood_group not null,
  rank smallint not null,
  primary key (component, recipient_group, donor_group)
);
```

### 5.3 Schema — Part 2: Organisations, Verification, Inventory

```sql
create table organizations (
  id                 uuid primary key default gen_random_uuid(),
  org_type           org_type not null,
  name               text not null,
  address_line       text not null,
  city               text not null,
  state_code         char(2) not null,
  pincode            char(6) not null references pincodes(pincode),
  location           geography(Point,4326) not null,
  public_phone       text not null check (public_phone ~ '^[+]91[0-9]{8,11}$'),
  public_email       text,
  is_24x7            boolean not null default false,
  opening_hours      jsonb,
  -- regulatory identity
  form_28c_number    text,
  form_28c_issued_on date,
  license_valid_until date,
  sbtc_noc_number    text,
  sbtc_noc_exempt_reason text,
  eraktkosh_id       text,
  schedule_k_approval_number text,
  parent_org_id      uuid references organizations(id),
  medical_officer_name text,
  medical_officer_reg_no text,
  verification_status verification_status not null default 'unverified',
  verified_at        timestamptz,
  verified_by        uuid references profiles(id),
  last_expiry_alert_days smallint,
  created_by         uuid not null references profiles(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint blood_centre_requires_28c check (
    org_type <> 'blood_centre' or verification_status in ('unverified','under_review')
    or (form_28c_number is not null and license_valid_until is not null and eraktkosh_id is not null
        and (sbtc_noc_number is not null or sbtc_noc_exempt_reason is not null))),
  constraint hospital_storage_requires_k check (
    org_type <> 'hospital_storage' or verification_status in ('unverified','under_review')
    or (schedule_k_approval_number is not null and parent_org_id is not null and license_valid_until is not null))
);
create unique index organizations_28c_uq on organizations (form_28c_number) where form_28c_number is not null;
create unique index organizations_erk_uq on organizations (eraktkosh_id) where eraktkosh_id is not null;
create index organizations_geo_idx on organizations using gist (location);
create index organizations_verified_idx on organizations (state_code, org_type) where verification_status = 'verified';
create index organizations_expiry_idx on organizations (license_valid_until) where verification_status = 'verified';

create table org_members (
  org_id  uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  member_role text not null check (member_role in ('centre_admin','centre_staff','hospital_coordinator')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_members_user_idx on org_members (user_id);

create table org_documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  doc_type text not null check (doc_type in ('form_28c','sbtc_noc','schedule_k_approval','clinical_establishment_reg','address_proof','signatory_id','other')),
  storage_path text not null,           -- bucket org-licences, path org_id/uuid.pdf
  file_sha256 text not null,
  valid_until date,
  review_status text not null default 'pending' check (review_status in ('pending','accepted','rejected')),
  review_note text,
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  uploaded_by uuid not null references profiles(id),
  uploaded_at timestamptz not null default now()
);
create index org_documents_org_idx on org_documents (org_id, doc_type, uploaded_at desc);

create table verification_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  from_status verification_status,
  to_status verification_status not null,
  actor_id uuid references profiles(id),   -- null for system cron
  reason text,
  created_at timestamptz not null default now()
);
create index verification_events_org_idx on verification_events (org_id, created_at desc);

create table component_charges (
  org_id uuid not null references organizations(id) on delete cascade,
  component blood_component not null,
  charge_inr numeric(8,2) not null check (charge_inr >= 0),
  source_note text not null,              -- e.g. State notification reference or NBTC advisory
  effective_from date not null default current_date,
  primary key (org_id, component, effective_from)
);

create table inventory_batches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  component blood_component not null,
  blood_group blood_group not null,
  units int not null check (units >= 0),
  collected_on date not null,
  expires_at timestamptz not null,
  status text not null default 'available' check (status in ('available','reserved','issued','expired','discarded')),
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now()
);
create index inv_batches_org_idx on inventory_batches (org_id, component, blood_group) where status = 'available';
create index inv_batches_expiry_idx on inventory_batches (expires_at) where status = 'available';

create table inventory_levels (          -- trigger-maintained; the Realtime source for stock
  org_id uuid not null references organizations(id) on delete cascade,
  component blood_component not null,
  blood_group blood_group not null,
  units_available int not null default 0 check (units_available >= 0),
  units_reserved  int not null default 0 check (units_reserved >= 0),
  earliest_expiry timestamptz,
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now(),
  primary key (org_id, component, blood_group)
);
create index inv_levels_search_idx on inventory_levels (component, blood_group) where units_available > units_reserved;

create table inventory_events (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  component blood_component not null,
  blood_group blood_group not null,
  delta int not null,
  reason text not null check (reason in ('manual_adjust','batch_add','issue','reserve','release','expiry','discard','correction')),
  request_id uuid,
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index inv_events_org_idx on inventory_events (org_id, created_at desc);
```

**Seeded `component_charges` reference values** (INR, from the NBTC cost-recovery advisory; admin-editable per state notification, and each centre must confirm its own values before it is shown as Verified): Whole Blood 1,450; PRBC 1,550; RDP 400; SDP 11,000; FFP 400. The UI never presents these as the price of blood.

### 5.4 Schema — Part 3: Requests, Notifications, DLT, Audit

```sql
create table blood_requests (
  id              uuid primary key default gen_random_uuid(),
  request_code    text not null unique default upper(substr(encode(gen_random_bytes(5),'hex'),1,6)),
  requester_id    uuid not null references profiles(id),
  patient_name    text,
  patient_blood_group blood_group not null,
  component       blood_component not null,
  units_needed    smallint not null check (units_needed between 1 and 10),
  units_fulfilled smallint not null default 0,
  urgency         urgency_level not null default 'urgent',
  hospital_org_id uuid references organizations(id),
  hospital_name   text not null,
  hospital_pincode char(6) not null references pincodes(pincode),
  hospital_location geography(Point,4326) not null,
  needed_by       timestamptz,
  notes           text check (char_length(notes) <= 280),
  requisition_slip_path text,
  slip_status     text not null default 'none' check (slip_status in ('none','uploaded','accepted','rejected')),
  is_verified_request boolean not null default false,   -- slip accepted or verified hospital
  broadcast_radius_km smallint not null default 5 check (broadcast_radius_km in (5,10,25,50)),
  wave            smallint not null default 0,
  status          request_status not null default 'pending',
  flag_reason     text,
  cancel_reason   text,
  expires_at      timestamptz not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  fulfilled_at    timestamptz
);
create index blood_requests_geo_idx on blood_requests using gist (hospital_location);
create index blood_requests_open_idx on blood_requests (status, expires_at) where status in ('pending','accepted','en_route');
create index blood_requests_requester_idx on blood_requests (requester_id, created_at desc);
create unique index blood_requests_dedupe_uq on blood_requests
  (requester_id, patient_blood_group, component, lower(hospital_name))
  where status in ('pending','accepted','en_route');

create table request_targets (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null references blood_requests(id) on delete cascade,
  target_type   text not null check (target_type in ('donor','org')),
  donor_id      uuid references donors(user_id) on delete cascade,
  org_id        uuid references organizations(id) on delete cascade,
  wave          smallint not null default 1,
  distance_m    int not null,
  channels      text[] not null default '{}',
  notified_at   timestamptz not null default now(),
  push_opened_at timestamptz,
  status        response_status not null default 'notified',
  check ((target_type = 'donor' and donor_id is not null and org_id is null)
      or (target_type = 'org'   and org_id   is not null and donor_id is null)),
  unique (request_id, donor_id),
  unique (request_id, org_id)
);
create index request_targets_donor_idx on request_targets (donor_id, notified_at desc);
create index request_targets_org_idx on request_targets (org_id, notified_at desc);

create table request_responses (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null references blood_requests(id) on delete cascade,
  responder_type text not null check (responder_type in ('donor','org')),
  donor_id      uuid references donors(user_id),
  org_id        uuid references organizations(id),
  status        response_status not null,
  units_offered smallint not null default 1,
  eta_minutes   smallint check (eta_minutes between 1 and 720),
  contact_revealed_at timestamptz,
  responded_at  timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (request_id, donor_id),
  unique (request_id, org_id)
);
create index request_responses_req_idx on request_responses (request_id, status);

create table donations (
  id           uuid primary key default gen_random_uuid(),
  donor_id     uuid not null references donors(user_id) on delete cascade,
  org_id       uuid references organizations(id),
  request_id   uuid references blood_requests(id),
  component    blood_component not null default 'whole_blood',
  donated_on   date not null check (donated_on <= current_date),
  verification text not null default 'self_reported' check (verification in ('self_reported','centre_verified')),
  verified_by  uuid references profiles(id),
  created_at   timestamptz not null default now()
);
create index donations_donor_idx on donations (donor_id, donated_on desc);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  payload jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on notifications (user_id, created_at desc);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_secret text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

-- TRAI DLT model
create table dlt_entities (
  id uuid primary key default gen_random_uuid(),
  pe_id char(19) not null unique check (pe_id ~ '^[0-9]{19}$'),
  legal_name text not null,
  operator text not null,
  created_at timestamptz not null default now()
);
create table dlt_headers (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references dlt_entities(id),
  header char(6) not null check (header ~ '^[A-Za-z]{6}$'),
  header_type text not null check (header_type in ('transactional','service_implicit','promotional')),
  status text not null default 'approved' check (status in ('submitted','approved','rejected','retired')),
  unique (entity_id, header)
);
create table dlt_templates (
  id uuid primary key default gen_random_uuid(),
  template_key text not null unique,
  entity_id uuid not null references dlt_entities(id),
  header_id uuid not null references dlt_headers(id),
  template_id char(19) not null unique check (template_id ~ '^[0-9]{19}$'),
  category text not null check (category in ('service_implicit','transactional')),
  body_text text not null,
  content_hash text not null,
  variables jsonb not null,   -- [{slot:1,name:'blood_group',max_len:3}, ...]
  is_unicode boolean not null default false,
  provider text not null default 'msg91',
  provider_template_ref text not null,
  status text not null default 'draft' check (status in ('draft','submitted','approved','rejected','retired')),
  approved_at timestamptz
);

create table sms_outbox (
  id uuid primary key default gen_random_uuid(),
  template_key text not null references dlt_templates(template_key),
  dlt_template_id char(19) not null,
  to_e164 text not null check (to_e164 ~ '^[+]91[6-9][0-9]{9}$'),
  user_id uuid references profiles(id) on delete set null,
  request_id uuid references blood_requests(id) on delete set null,
  variables jsonb not null,
  rendered_text text not null,
  priority text not null default 'normal' check (priority in ('normal','urgent','critical')),
  provider text not null,
  provider_message_id text,
  status text not null default 'queued' check (status in ('queued','sent','delivered','failed','blocked')),
  failed_reason text,
  attempts smallint not null default 0,
  idempotency_key text not null unique,
  cost_paise int,
  queued_at timestamptz not null default now(),
  sent_at timestamptz,
  delivered_at timestamptz
);
create index sms_outbox_status_idx on sms_outbox (status, queued_at);
create index sms_outbox_user_idx on sms_outbox (user_id, queued_at desc);

create table audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_role text,
  action text not null,       -- e.g. org.verify, contact.reveal, otp.abuse, donor.breakglass
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}',
  ip_hash text,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on audit_logs (entity_type, entity_id, created_at desc);
create index audit_logs_actor_idx on audit_logs (actor_id, created_at desc);
-- append-only: trigger raises on UPDATE or DELETE; REVOKE UPDATE, DELETE from all API roles

create table abuse_reports (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('user','centre','auto')),
  reporter_id uuid references profiles(id),
  target_type text not null check (target_type in ('request','donor','org','user')),
  target_id uuid not null,
  reason text not null check (reason in ('fake_request','paid_donor','spam','harassment','duplicate','other')),
  detail text,
  status text not null default 'open' check (status in ('open','dismissed','actioned')),
  handled_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index abuse_reports_open_idx on abuse_reports (status, created_at) where status = 'open';

create table rate_limit_events (
  id bigint generated always as identity primary key,
  bucket text not null,       -- otp_phone, otp_ip, request_create, shortage_broadcast
  subject text not null,      -- phone hash, ip hash, user id or org id
  created_at timestamptz not null default now()
);
create index rate_limit_idx on rate_limit_events (bucket, subject, created_at desc);
```

**Entity relationships (summary)**: `auth.users` 1–1 `profiles`; `profiles` 1–0..1 `donors`; `profiles` M–N `organizations` via `org_members`; `organizations` 1–N `org_documents`, `verification_events`, `inventory_batches`, `component_charges`; `organizations` 1–N `inventory_levels` (one row per component and group); `profiles` 1–N `blood_requests`; `blood_requests` 1–N `request_targets` and `request_responses`; `donors` 1–N `donations`; `dlt_entities` 1–N `dlt_headers` and `dlt_templates`; `dlt_templates` 1–N `sms_outbox`.

### 5.5 Row-Level Security Policies

All tables have `alter table ... enable row level security;` and **no** default-allow. `anon` may read only the public stock views and `pincodes`.

```sql
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid()
                 and p.roles && array['admin_verifier','admin_super']::public.app_role[] and p.status = 'active') $$;
create function public.is_org_member(p_org uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_members m where m.org_id = p_org and m.user_id = auth.uid()) $$;
```

| Table | Policy summary |
| --- | --- |
| `profiles` | SELECT/UPDATE own row (`id = auth.uid()`); a trigger rejects client changes to `roles`, `trust_score`, `status`; admins SELECT all. **No policy lets any user read another user's row**, so phone numbers cannot leak through PostgREST. |
| `donors` | SELECT/INSERT/UPDATE own row; admins SELECT; no access for other roles. Exact `location` never leaves the server except through `security definer` functions that return distances only. |
| `consents`, `donations` (donor side), `notifications`, `push_subscriptions` | Own rows only; `donations.verification` can be set to `centre_verified` only via RPC by an org member. |
| `organizations` | Public (`anon`, `authenticated`) SELECT where `verification_status = 'verified'` through view `organizations_public`; members SELECT their org; INSERT by authenticated users (creates `unverified` org and membership); UPDATE by `centre_admin` of the org for non-regulatory columns only; `verification_status`, `verified_by`, `verified_at` change only through RPC `admin_set_verification`. |
| `org_members` | SELECT own memberships; org `centre_admin` manages members of own org. |
| `org_documents` | Org members INSERT/SELECT their org; admins SELECT and update `review_*`. |
| `inventory_batches`, `inventory_events` | Org members CRUD their org (reads and writes allowed while `under_review` or `verified`); admins SELECT. |
| `inventory_levels` | Public SELECT where org is verified; writes only by trigger and RPC. |
| `blood_requests` | INSERT only via RPC `create_blood_request`; SELECT: requester own; target donors and target-org members while the request is open; admins all; UPDATE only via RPCs. Targeted donors see request fields except requester identity and slip. |
| `request_targets` | SELECT own donor row or own org; admins. |
| `request_responses` | Donor/org SELECT own; requester reads through view `request_responses_requester_view` exposing status, ETA, and a label (donor first name, or centre name); never phone. |
| `sms_outbox`, `audit_logs`, `rate_limit_events`, `dlt_*` | Service role only (admins read `audit_logs` and `sms_outbox` metadata through a masked view). |
| `abuse_reports` | INSERT by authenticated users; SELECT/UPDATE by admins. |

**Donor phone masking until mutual acceptance (the core privacy mechanism)**

1. Phone numbers exist only in `profiles.phone_e164` and the org public phone; neither is exposed to other users by RLS.
2. Targeted donors see the request, not the requester's identity. Requesters see only anonymised counts and, after a response, a first name.
3. The only way to see a counterparty's phone is the `security definer` function below, which checks that **an accepted response exists between exactly these two parties**, stamps `contact_revealed_at`, and writes an audit row. A donor who declines, or never answers, is never revealed.
4. Reveal is symmetric: when a donor accepts, the requester's phone is revealed to that donor (so the donor can verify and coordinate), and the donor's phone to the requester; a requester who cancels loses further reveal.

```sql
create function public.reveal_contacts(p_request uuid)
returns table (party text, display_name text, phone_e164 text)
language plpgsql security definer set search_path = '' as $$
begin
  -- Requester asks: return accepted donors (first name + phone) and accepted org public phone
  if exists (select 1 from public.blood_requests r where r.id = p_request and r.requester_id = auth.uid()
             and r.status in ('accepted','en_route','fulfilled')) then
    insert into public.audit_logs(actor_id, action, entity_type, entity_id)
      values (auth.uid(), 'contact.reveal.requester', 'request', p_request::text);
    update public.request_responses set contact_revealed_at = coalesce(contact_revealed_at, now())
      where request_id = p_request and status in ('accepted','en_route','arrived','fulfilled');
    return query
      select 'donor', split_part(p.full_name, ' ', 1), p.phone_e164
        from public.request_responses rr join public.profiles p on p.id = rr.donor_id
       where rr.request_id = p_request and rr.status in ('accepted','en_route','arrived','fulfilled')
      union all
      select 'centre', o.name, o.public_phone
        from public.request_responses rr join public.organizations o on o.id = rr.org_id
       where rr.request_id = p_request and rr.status in ('accepted','en_route','arrived','fulfilled');
    return;
  end if;

  -- Accepted donor or accepted org member asks: return requester first name + phone
  if exists (select 1 from public.request_responses rr
             where rr.request_id = p_request and rr.status in ('accepted','en_route','arrived','fulfilled')
               and (rr.donor_id = auth.uid() or (rr.org_id is not null and public.is_org_member(rr.org_id)))) then
    insert into public.audit_logs(actor_id, action, entity_type, entity_id)
      values (auth.uid(), 'contact.reveal.responder', 'request', p_request::text);
    return query
      select 'requester', split_part(p.full_name, ' ', 1), p.phone_e164
        from public.blood_requests r join public.profiles p on p.id = r.requester_id
       where r.id = p_request;
    return;
  end if;

  raise exception 'not_authorized' using errcode = '42501';
end $$;
```

**Storage policies**: bucket `requisition-slips` (private): INSERT/SELECT own folder `{auth.uid()}/`; SELECT additionally for admins and for members of the hospital org on the request; **targeted donors have no access**. Bucket `org-licences` (private): org members of folder `{org_id}/`, admins. Signed URLs expire in 60 seconds. Files are virus-scanned by an Edge Function before the row is marked `uploaded`.

### 5.6 RPC (Postgres Function) Catalogue

All are `security definer`, `set search_path = ''`, validate `auth.uid()`, and write `audit_logs` where noted.

| Function | Caller | Behaviour |
| --- | --- | --- |
| `resolve_pincode(p_pincode)` | anon, authenticated | Returns `lat, lng, district` from `pincodes.centroid`. |
| `compatible_donor_groups(p_recipient, p_component, p_include_compatible)` | all | Reads `blood_compatibility`; returns `donor_group, rank`. |
| `search_blood_centres(...)` | anon, authenticated | Geo search below; `security invoker` so RLS applies. |
| `count_donors_nearby(p_lat, p_lng, p_radius_km, p_group)` | authenticated | Returns a bucketed count (minimum bucket 3), never rows. |
| `create_blood_request(...)` | authenticated | Checks `check_rate_limit('request_create', uid, 5, '24 hours')` and max 3 open; keyword scan on notes; sets expiry by urgency (critical 6 h, urgent 24 h, planned 72 h); sets `is_verified_request` when `hospital_org_id` is a verified org with a `hospital_coordinator` caller; returns request id. A trigger then calls `match-nearby-donors`. |
| `attach_requisition_slip(p_request, p_path)` | requester | Marks `slip_status = 'uploaded'`; queues scan and admin or hospital review. |
| `respond_to_request(p_request, p_status, p_eta, p_units)` | donor, org member | `SELECT ... FOR UPDATE` on the request; verifies the caller is a target and (for donors) `eligibility_status = 'eligible'`; upserts the response; on first acceptance sets request `accepted`; stops accepting when accepted units ≥ `units_needed`; for org accepts, increments `units_reserved` (release after 4 h). |
| `update_response_status(p_request, p_status)` | donor, org member | `en_route`, `arrived`, `fulfilled`, `withdrawn`; fulfilment by a donor requires requester or centre confirmation. |
| `confirm_fulfilment(p_request, p_units)` | requester or org member | Sets `units_fulfilled`; status `fulfilled` when covered; creates a `donations` row for donor responses (`self_reported` or `centre_verified`). |
| `cancel_request(p_request, p_reason)` | requester | Cancels; releases reservations; notifies targets. |
| `reveal_contacts(p_request)` | parties only | Defined in 5.5. |
| `set_availability(p_on, p_hours)` | donor | Requires `eligible`; sets `availability_expires_at`. |
| `log_donation(p_component, p_date)` / `verify_donation(p_donation)` | donor / org member | Updates `last_*_at` and recomputes `next_eligible_at` via `evaluate_donor_eligibility`. |
| `upsert_inventory(p_org, p_component, p_group, p_delta or p_batch)` | org member | Writes batch and event; trigger recomputes `inventory_levels`. |
| `broadcast_shortage(p_org, p_group, p_component)` | `centre_admin` | Rate-limited 3 per 24 h per org; invokes `match-nearby-donors` with `mode = 'shortage'`. |
| `admin_set_verification(p_org, p_to, p_reason)` | admins | Validates the transition graph, requires all checklist documents `accepted` for `verified`, writes `verification_events` and `audit_logs`. |
| `check_rate_limit(p_bucket, p_subject, p_max, p_window)` | internal | Counts `rate_limit_events`; inserts one row; raises `rate_limited`. |
| `erase_my_account()` | authenticated | DPDP erasure (Section 7.3). |

**Geo search function**

```sql
create function public.search_blood_centres(
  p_lat double precision, p_lng double precision, p_radius_km int,
  p_component public.blood_component, p_group public.blood_group,
  p_include_compatible boolean default true, p_limit int default 20)
returns table (org_id uuid, name text, distance_km numeric, blood_group public.blood_group,
               units_free int, match_rank smallint, stock_updated_at timestamptz, is_24x7 boolean, public_phone text)
language sql stable security invoker set search_path = '' as $$
  with origin as (select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g),
  groups as (select donor_group, rank from public.compatible_donor_groups(p_group, p_component, p_include_compatible))
  select o.id, o.name, round((st_distance(o.location, origin.g) / 1000)::numeric, 1),
         il.blood_group, il.units_available - il.units_reserved, gr.rank, il.updated_at, o.is_24x7, o.public_phone
  from public.organizations o cross join origin
  join public.inventory_levels il on il.org_id = o.id and il.component = p_component
  join groups gr on gr.donor_group = il.blood_group
  where o.verification_status = 'verified'
    and st_dwithin(o.location, origin.g, p_radius_km * 1000)
    and il.units_available > il.units_reserved
  order by gr.rank, st_distance(o.location, origin.g)
  limit p_limit $$;
```

Performance target: p95 < 150 ms database time at 5,000 organisations and 500,000 donors, using the GiST and partial indexes above; verified by `EXPLAIN (ANALYZE)` in CI on a seeded dataset.

### 5.7 Supabase Realtime Channels

Postgres Changes respect RLS. For private, targeted fan-out, triggers call `realtime.broadcast_changes` on private topics, with RLS on `realtime.messages` allowing subscription only to the caller's own topics.

| Channel / topic | Mechanism | Subscribers | Payload (minimal, no PII) |
| --- | --- | --- | --- |
| `public:inventory_levels` filtered `org_id=in.(visible ids)` | Postgres Changes (anon allowed, verified orgs only) | Search results page | `org_id, component, blood_group, units_available, units_reserved, updated_at` |
| `request:{request_id}` | Private broadcast from trigger on `blood_requests` and `request_responses` | Requester timeline | `status, units_fulfilled, responder_label, eta_minutes, responder_count` |
| `donor:{user_id}` | Private broadcast | Donor app | `type: alert, request_id, blood_group, component, hospital, distance_km, urgency, expires_at` |
| `org:{org_id}` | Private broadcast | Centre dashboard | `type: incoming_request or shortage_ack, request_id, summary` |
| `admin:moderation` | Private broadcast | Admin console | `type: flagged_request or abuse_report, id, reason` |

Clients subscribe only while the relevant screen is open, reconnect with exponential backoff (1, 2, 4, 8, max 30 s), and fall back to 15-second polling when the WebSocket is unavailable (common on restrictive hospital Wi-Fi).

### 5.8 Edge Functions

| Function | Trigger / auth | Logic and contract |
| --- | --- | --- |
| `send-dlt-sms` | Supabase Auth Send SMS hook (signed hook secret) and internal service calls (service role) | Contract in 4.3. Steps: verify caller; `check_rate_limit` per phone and IP for OTP; load template; validate and truncate variables; render and compare against registered pattern; insert `sms_outbox` with `idempotency_key` (duplicate returns the stored result); call provider adapter with 3 s timeout; on failure or timeout retry once through the fallback provider; return per hook contract. Never logs OTP values or full phone numbers (last 4 digits only). |
| `sms-dlr-webhook` | Provider HTTPS callback, HMAC or IP allow-list | Updates `status`, `delivered_at`, `failed_reason`, `cost_paise`; on DND or template-mismatch failures raises an admin alert. |
| `match-nearby-donors` | DB webhook on `blood_requests` insert and on wave timer (cron) and from `broadcast_shortage`; service role | See algorithm below. |
| `send-push` | Internal | Web Push with VAPID; removes subscriptions on HTTP 404 or 410. |
| `check-license-expiry` | pg\_cron daily 00:05 IST | Selects verified orgs with `license_valid_until - current_date` in (30, 14, 7, 1) and `last_expiry_alert_days` not equal to that value; sends email (Resend), `LICENSE_EXPIRY` SMS to `centre_admin` phones, in-app banner, and an admin task; sets `last_expiry_alert_days`. For `license_valid_until < current_date`: calls `admin_set_verification(..., 'license_expired', 'auto: licence lapsed')`, which hides stock from search and re-routes open request targets. Idempotent per milestone. |
| `scan-upload` | Storage webhook | Magic-byte check (JPEG, PNG, PDF only), size and page limits, ClamAV or provider scan, image re-encode with EXIF stripped; updates `slip_status` or document status. |
| `moderate-text` | DB trigger on request notes and org text | Keyword and regex scan for paid-donor language (price, rate, payment, per unit, UPI and similar in English, Hindi and Kannada transliteration), phone numbers and URLs in free text; writes `abuse_reports` with `source = 'auto'` and flags the request. |
| `erasure-worker` | Daily cron | Processes DPDP erasure requests (Section 7.3). |
| `eligibility-refresh` | pg\_cron daily 00:10 IST | Calls `evaluate_donor_eligibility` for donors whose cooldown or deferral ended; turns off lapsed availability; sends the Ready to donate again push. |

**`match-nearby-donors` algorithm**

1. Load request; resolve `compatible_donor_groups(patient_group, component, true)`.
2. Donor candidates: `is_available`, `eligibility_status = 'eligible'`, `availability_expires_at > now()`, group in the compatible set, `ST_DWithin(location, hospital_location, least(wave_radius, notify_radius_km) * 1000)`, not the requester, fewer than 3 alerts in 24 h, outside quiet hours unless `urgency = 'critical'`, `apheresis_capable` for SDP.
3. Rank by compatibility rank, then distance, and take **25 per wave**.
4. Radius by wave: unverified request stays 5 km and SMS is limited to 2 donors; verified request uses 5 km (wave 1), 10 km (wave 2, after 5 minutes without acceptance), 25 km (wave 3, after 10 minutes).
5. Organisation candidates: verified `blood_centre` and `hospital_storage` orgs within radius with matching free stock, or `is_24x7` with matching component listed.
6. Insert `request_targets`; send Realtime broadcast and push to all; SMS immediately for `critical`, or after 60 s without `push_opened_at` for `urgent`; `planned` uses push and in-app only.
7. Stop all waves on status `accepted` with units covered, `cancelled`, `expired`, or `flagged`.

### 5.9 Scheduled Jobs (pg\_cron, UTC; IST = UTC + 5:30)

| Job | Schedule (UTC) | IST | Action |
| --- | --- | --- | --- |
| `expire-requests` | every minute | every minute | Set `expired` where `expires_at < now()` and status open; release reservations; notify |
| `dispatch-next-wave` | every minute | every minute | Calls `match-nearby-donors` for open requests whose next wave time has passed |
| `release-reservations` | every 5 min | every 5 min | Release org reservations older than 4 h without confirmation |
| `availability-autooff` | every 5 min | every 5 min | Clear lapsed `availability_expires_at` |
| `expire-inventory` | hourly | hourly | Mark batches expired and rebuild affected `inventory_levels` |
| `check-license-expiry` | 35 18 \* \* \* | 00:05 | Edge Function above |
| `eligibility-refresh` | 40 18 \* \* \* | 00:10 | Cooldown and deferral release |
| `purge-operational-data` | 0 21 \* \* \* | 02:30 | Delete `rate_limit_events` older than 7 days; redact `sms_outbox.rendered_text` older than 90 days; delete expired slips 90 days after request closure |

## 6. UI/UX & Design Guidelines

### 6.1 Design Principles and Tokens

- **Calm under stress**: one primary action per screen, plain language (no medical jargon without a one-line gloss), no modals during the request flow, no carousels, no autoplay.
- **High contrast**: near-black text `#111111` on white `#FFFFFF`; primary emergency red `#B00020`; success green `#0B6B3A`; caution amber `#8A5A00` on `#FFF4D6`; dark theme supported. All text pairs target at least 4.5:1 (7:1 for body copy on the emergency screens); enforced by axe-core and a contrast check in CI.
- **Typography**: system font stack with Noto Sans Devanagari and Noto Sans Kannada loaded as subsetted `woff2` only when the locale needs them (`font-display: swap`); base size 16 px, inputs 18 px to stop iOS zoom; blood group is always shown in a 48 px bold badge.
- **Touch targets** at least 48 × 48 px; primary buttons full-width, anchored in the bottom thumb zone with safe-area padding.
- **Components**: shadcn/ui primitives (Button, Input, Select, Sheet, Tabs, Toast, Badge, Table) themed to the tokens; no heavy chart or map libraries in the MVP bundle.

### 6.2 Key Screens (structural description)

| Screen | Structure (top to bottom) |
| --- | --- |
| **Home / Emergency** | Sticky top bar (logo, language switch EN / हि / ಕನ್, login). Hero card: **Need blood now** (red, full width). Row of 8 blood-group chips (tap to prefill). Secondary buttons: Find a Blood Centre, I want to donate. Footer strip: Blood donation must be voluntary and unpaid. |
| **Request — Step 1 (click 1)** | Title: What do you need? Blood-group grid (8 large chips), component segmented control (default PRBC with a one-line gloss for each), units stepper (default 1). Bottom CTA: Next. |
| **Request — Step 2 (click 2)** | Hospital autocomplete (verified hospitals first, with distance), or typed name plus 6-digit pincode; urgency radio (Critical, Within 24 h, Planned); optional patient name; optional Add requisition slip (camera or gallery). Bottom CTA: Review. Login by OTP appears inline here if not signed in, so work is not lost. |
| **Request — Step 3 (click 3)** | Read-only summary and the anti-paid-donor notice; bottom CTA **Send Request**. |
| **Request status** | Status pill (Pending, Accepted, On the way, Fulfilled), live counter (Alerted 25 donors and 3 centres), timeline, responder card (first name or centre, ETA, **Call** button once revealed), Add slip, Cancel. Realtime updates with `aria-live=polite`. |
| **Search results** | Filter bar (group, component, radius 5/10/25 km, include compatible toggle); list of centre cards (name, distance, per-group stock chips, freshness label, charge, Call, Directions); empty state offers Alert donors (starts a request) and Widen radius. |
| **Donor home** | Large availability toggle with auto-off timer; eligibility card (Eligible, or Cooldown ring with days left); recent alerts; History tab; Settings (radius, quiet hours, language, consent withdrawal, delete account). |
| **Donor alert detail** | Blood group badge, hospital, distance, urgency, time left; buttons **I can donate** (primary) and **Can't now**; ETA picker after accepting; contact revealed only after accept. |
| **Centre dashboard** | Tabs: Inventory, Requests, Broadcasts, Profile and Licence. Inventory is a 5 × 8 grid (components by groups) with steppers; red cells for stock expiring within 48 h; Batch mode drawer; sticky Last synced indicator. |
| **Admin console** | Left nav (Verification queue, Moderation, Emergencies live list, Users, Analytics, Audit). Verification detail: document viewer beside checklist and decision bar (Approve, Request info, Reject, Suspend). |

### 6.3 The 3-Click Emergency Request Flow

| Click | Action | Data captured | Time budget |
| --- | --- | --- | --- |
| 1 | Tap **Need blood now** → choose blood group chip (component defaults to PRBC, units to 1) → Next | `patient_blood_group`, `component`, `units_needed` | ≤ 8 s |
| 2 | Confirm hospital and urgency (OTP sheet appears here for new users and autofills) → Review | `hospital_*`, `urgency`, session | ≤ 25 s including OTP |
| 3 | Tap **Send Request** | Insert via `create_blood_request` | ≤ 2 s server |

Steps 1 and 2 retain state in `sessionStorage` and the URL so a dropped connection or accidental back-tap loses nothing. Submission is queued in IndexedDB through the service worker (Background Sync) if offline and sent when the network returns, with an on-screen banner: Saved. Will send when you are back online.

### 6.4 Mobile-First and Low-Bandwidth Optimisations

| Area | Specification |
| --- | --- |
| Budgets | Request flow: initial JS ≤ 150 KB gzip, total transfer ≤ 300 KB, LCP < 2.5 s on Slow 4G and a mid-range Android; Lighthouse CI fails PRs that regress. |
| Rendering | React Server Components and static prerendering for Home, policy pages and city landing pages; client JS only on forms and Realtime lists; route-level code splitting; no map SDK (Directions via deep link). |
| Data | Search responses ≤ 10 KB (selected columns, limit 20); edge cache 30 s for anonymous stock search; SWR with optimistic updates; minimal Realtime payloads. |
| Assets | Inline SVG icons; WebP or AVIF images; requisition slip compressed on device to ≤ 800 KB before upload (resize to 1600 px long edge, quality 0.7); respects `Save-Data`. |
| Resilience | PWA with offline shell, cached last search and last request status, Background Sync for queued submissions, 15-second polling fallback for Realtime, SMS links `bloodsync.in/r/<code>` open the exact request and show status without mandatory login. |
| Skeletons and errors | Skeleton placeholders under 100 ms; every error state offers a phone fallback (Call the centre, or Call our helpline); no spinner longer than 8 s without a retry and a call option. |

### 6.5 Accessibility (WCAG 2.2 AA)

- Contrast and non-colour cues: stock and status never rely on colour alone (icon plus text label).
- Keyboard and screen reader: logical focus order, visible 3 px focus ring, semantic landmarks, labelled inputs, blood groups announced as for example B positive, live regions for status changes, no keyboard traps in sheets.
- Targets and motion: 48 px targets, respects `prefers-reduced-motion`, no flashing content.
- Language: `lang` attribute follows locale, Indic scripts tested on Android Chrome and Samsung Internet, plain-language reading level around Grade 6.
- OTP and forms: `inputmode=numeric`, `autocomplete=one-time-code`, error messages tied to fields with `aria-describedby`; OTP never in the URL.
- Verification: axe-core in CI, manual TalkBack pass per release, accessibility statement page.

## 7. Security, Privacy & Indian Compliance

### 7.1 Regulatory Map

| Instrument | Obligation for BloodSync | Where addressed |
| --- | --- | --- |
| Drugs and Cosmetics Act and Rules (Part X-B, Schedule F Part XII-B, Schedule K Item 5B) | List only licensed Blood Centres and approved Hospital Blood Storage Centres; no paid or professional donors; no sale of blood | 3.3, 3.7, 5.3 |
| NBTC guidelines | Donor eligibility, intervals, voluntary donation principle | 4.2 |
| TRAI TCCCPR 2018 (DLT) | Registered entity, header, templates; consent and category correctness | 4.3 |
| Digital Personal Data Protection Act, 2023 and the Rules made under it | Notice, consent, purpose limitation, rights, security, breach reporting | 7.2, 7.3 |
| IT Act 2000, Intermediary Rules, CERT-In Directions (2022) | Reasonable security practices; grievance handling; report cyber incidents to CERT-In within 6 hours; retain system logs 180 days within India | 7.4, 7.6 |

The DPDP Rules commence in phases. The product is built to the full Act now, and counsel confirms current commencement dates and any Significant Data Fiduciary designation before launch.

### 7.2 DPDP Act, 2023 Controls

| Requirement | Implementation |
| --- | --- |
| Notice and **explicit, granular consent** for blood group and health data | Consent sheet at donor registration with separate unticked toggles: (1) store my blood group and health declaration to find matches, (2) show my blood group to requesters only after I accept, (3) send me emergency alerts by SMS and push, (4) use my approximate location. Each choice is stored in `consents` with policy version and timestamp; the notice is available in English, Hindi and Kannada. |
| Purpose limitation and minimisation | Requesters give name and phone only; patient data limited to name (optional), group, component, hospital; no diagnosis or reports stored; donor location rounded to about 110 m; slip images purged 90 days after request closure. |
| Withdrawal of consent | One tap in Settings; withdrawing health-data consent sets the donor to `incomplete` and removes them from matching immediately. |
| Children | Under-18 users are blocked at registration (DOB check); no parental-consent flow is offered. A minor patient is recorded only as blood group and hospital, entered by the adult requester. |
| Grievance redressal | Named Grievance Officer with email and in-app form; acknowledgement within 24 h, resolution within 15 days as a product SLA. |
| Breach management | Runbook: contain, assess, notify the Data Protection Board and affected users as required, notify CERT-In within 6 hours; breach register maintained. |
| Data localisation by design | Supabase region Mumbai; Vercel functions in `bom1`; logs and backups kept in India. |

### 7.3 Right to Erasure and Data Rights

- **Access and correction**: Settings > My data shows profile, donor record, consents and donation history; JSON export on request, delivered within 7 days.
- **Erasure (`erase_my_account()`)**: marks `profiles.status = 'deleted'`, immediately removes donor location and availability, revokes sessions and push subscriptions, and queues `erasure-worker`. Within 30 days the worker deletes `donors`, `donor_deferrals`, `consents` (keeping a hash-only withdrawal receipt), `notifications`, `push_subscriptions`; anonymises `profiles` (name and phone nulled, `deleted_at` set); drops personal links in `donations`, `blood_requests` and `request_responses` so aggregate statistics survive; hashes `sms_outbox.to_e164`. `audit_logs` are retained as legally required with the actor ID pseudonymised.
- **Organisations**: licence documents and verification history are retained for the period regulation or audit requires, disclosed in the organisation terms.
- **Nomination**: a donor may name a nominee who can request erasure on death or incapacity (simple form, manual process in MVP).

### 7.4 Application Security

| Area | Control |
| --- | --- |
| Transport and storage | TLS 1.2+, HSTS, encryption at rest, private buckets with 60 s signed URLs, SHA-256 integrity hash per document, secrets in Vercel and Supabase vaults, none in client bundles |
| AuthN and sessions | OTP rules from 3.1; 1 h access tokens with rotating refresh tokens; admin MFA; session list with revoke |
| AuthZ | RLS default-deny; service role only inside Edge Functions; pgTAP tests per policy in CI, and a test fails if any table lacks RLS |
| Input and output | Zod validation on all route handlers and RPC arguments; CSP with nonces, `frame-ancestors none`, `X-Content-Type-Options`, strict Referrer-Policy; uploads limited to JPEG, PNG, PDF with magic-byte check and EXIF stripping |
| Dependencies and CI | Dependabot, `npm audit` and Semgrep in CI, secret scanning, penetration test before GA and then quarterly |
| Observability | Sentry with PII scrubbing; structured logs without phone numbers or OTPs; uptime checks; alerts on DLR rate < 90%, OTP p95 > 8 s, 5xx > 1% |

### 7.5 Rate Limiting and Abuse Prevention

| Surface | Limit | Response |
| --- | --- | --- |
| OTP send per phone | 5 per hour, 30 s resend gap | 429 with `retry_after`; phone stored hashed |
| OTP send per IP | 15 per hour; per /24 subnet 60 per hour | 429; Cloudflare Turnstile challenge after 8 |
| OTP verify | 5 attempts per code; 10 failures per phone per day | 30-minute lock |
| SMS pumping defence | Allow only `+91` mobiles with first digit 6–9; hourly spend cap per provider with auto-pause and admin alert; alert if send-to-verify ratio falls below 40% over 15 minutes | Non-OTP traffic falls back to push-only during a pause |
| Request creation | 5 per 24 h, 3 open per phone, 1 open per patient, group, component and hospital | 429; trust score doubles or halves limits |
| Emergency SMS broadcast | 25 per wave, 75 per request; 3 alerts per donor per 24 h; 2 SMS for an unverified request | Silent skip |
| Centre shortage broadcast | 3 per 24 h per org; 1 per blood group per 6 h | Blocked with wait time |
| Search API | 60 per minute per IP plus edge cache | 429 |
| Donor-count RPC | Minimum bucket 3; 20 queries per hour per user | Anti-deanonymisation |
| Uploads | 5 slips per request, 10 per day per user | 429 |

**Fake and paid-donor mitigation**: verified-phone-only requests; trust score; slip and verified-hospital fast lane; duplicate detection; text moderation (5.8); one-tap Report on every alert; three confirmed flags suspend a requester; repeat offenders have their phone hash blocked; donors see an in-app note that donating is voluntary and payment is illegal, and any user offering or demanding payment is suspended and logged.

### 7.6 Audit Logging

Append-only `audit_logs` records admin and org-staff logins, every role or verification change, admin document views, contact reveals, break-glass access (typed reason required), admin inventory overrides, consent changes, erasure requests, rate-limit trips and moderation actions. Logs are retained 3 years (180 days hot, the remainder archived), exportable by super-admins, and tamper-evident through a nightly hash chain stored in a separate table.

## 8. Phased Roadmap (MVP vs V2)

### 8.1 Prioritisation

| Priority | Scope | Items |
| --- | --- | --- |
| **P0 — MVP (launch)** | Core emergency loop | Phone OTP auth with DLT SMS; roles and RBAC; pincode + PostGIS search; ABO/Rh engine; verified-centre inventory with batches and expiry; emergency request lifecycle with slip upload and anti-fake rules; donor registration, availability, NBTC cooldown engine; waves, push, SMS, Realtime; org onboarding and admin verification portal with 30-day licence alerts; contact masking via `reveal_contacts`; DPDP consent and erasure; rate limits and audit logs; EN / HI / KN; PWA |
| **P1 — V1.1 (weeks 13–24)** | Reach and retention | Telugu, Tamil, Marathi; donor badges and verified history; centre analytics; hospital bulk-request tools; change-of-number flow; apheresis donor registry; CSV inventory import; email digests |
| **P2 — V2** | Ecosystem | Direct **e-RaktKosh** API sync (stock and licence validation); **WhatsApp Business API** alerts (templated, consented); **Blood Donation Camp organiser module** (camp pages, slots, certificates, promotional DLT route with separate consent); recurring thalassemia and dialysis patient programmes; native app wrappers; ABDM health-ID linkage with consent; public dashboard for SBTCs |

### 8.2 MVP Delivery Plan (6 sprints of 2 weeks)

| Sprint | Goal | Key deliverables (done = pgTAP RLS tests and a Playwright path pass) |
| --- | --- | --- |
| S0 (parallel prep) | Compliance and accounts | DLT entity, header `BLDSNC` and templates submitted; MSG91 and Kaleyra accounts; Supabase (Mumbai) and Vercel projects; clinical advisor sign-off on seed rules; legal review of DLT classification; pincode dataset loaded |
| S1 | Foundation and auth | Repo, CI/CD, design tokens, i18n; Part 1 migrations; Phone OTP with `send-dlt-sms`; rate limiting; profiles, consents, role selection |
| S2 | Institutions | Org onboarding, document upload and scan, verification portal, `verification_events`, `check-license-expiry`; admin MFA |
| S3 | Stock and search | Inventory grid, batches, expiry cron, `inventory_levels` triggers, `search_blood_centres`, Realtime stock, charges display |
| S4 | Requests and matching | `create_blood_request`, slip upload, `match-nearby-donors` waves, push and SMS, `respond_to_request`, `reveal_contacts`, request timeline |
| S5 | Donor engine and safety | Donor registration, eligibility state machine, cooldown UI, donation logging and verification, moderation console, DPDP erasure and export |
| S6 | Hardening and pilot | Load test (500 concurrent requests, 50,000 simulated donors), accessibility and low-bandwidth audit, pentest fixes, runbooks, pilot go-live in 2 cities with 20 onboarded Blood Centres |

### 8.3 Launch Gates

1. DLT templates approved and OTP p95 < 5 s measured over 1,000 live sends.
2. At least 15 verified Blood Centres per launch city with stock updated in the last 24 h.
3. Clinical advisor sign-off on eligibility and deferral seed values; legal sign-off on DLT classification, DPDP notice and terms.
4. Zero open critical or high pentest findings; RLS test suite green.
5. Helpline and moderation staffing covering 24 × 7 during the pilot.
6. On-screen disclaimers live: BloodSync is a coordination platform, does not guarantee availability, gives no medical advice, and verification is a document check.

### 8.4 Key Risks and Mitigations

| Risk | Likelihood / impact | Mitigation |
| --- | --- | --- |
| Stale or inaccurate stock data | High / High | Freshness labels, Call to confirm CTA, staff nudges after 24 h, V2 e-RaktKosh sync |
| SMS cost spikes or pumping | Medium / High | Push-first, wave caps, hourly spend caps, Turnstile, auto-pause |
| Donor fatigue | Medium / Medium | 3 alerts per 24 h, radius control, quiet hours, availability auto-off |
| Fake requests erode trust | Medium / High | Slip fast lane, trust score, 5-minute moderation SLA, reports |
| Operator template rejection delays launch | Medium / High | Submit two wording variants per template in S0; registry stores approved text |
| Centres slow to onboard | Medium / High | Field team, assisted onboarding, minimal-tap stock UI, free for all Blood Centres |

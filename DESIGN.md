# BloodSync India — Design System & Visual Specification (`DESIGN.md`)
**Version:** 1.0.0 (Solid Clinical Realism · WCAG AAA Low-Vision Accessible)  
**Target Viewport:** Desktop `1440px` (Fluid responsiveness down to mobile `360px`)  
**Design Reference:** Extracted directly from Google Stitch Project `projects/2441312168277780228` ("BloodSync India Donor Flow")

---

## 1. Aesthetic Philosophy: "Solid Clinical Realism"

BloodSync is an emergency healthcare application operating in high-stress, life-critical scenarios across Indian hospitals, blood centres, and voluntary donor networks.

### Strict Visual Prohibitions:
1. **Zero Glassmorphism / Zero Backdrop-Blur:** No translucent cards or glassy overlays that degrade readability under direct sunlight or poor displays.
2. **Zero Faint Gray Text:** Low-contrast text (`#94A3B8`, `slate-400`, `slate-500`) is strictly banned for all primary, secondary, and metadata labels.
3. **Zero Heavy Drop Shadows:** Depth is established via layered structural borders (`2px solid #CBD5E1`) and flat, high-contrast surface planes (`#FAF9FF` canvas, `#FFFFFF` cards).
4. **Ergonomic Touch Targets:** Minimum button and interactive control heights are strictly `48px` to `54px` (`h-12` / `h-[54px]`) with minimum `16px` horizontal padding.

---

## 2. Color Palette & WCAG AAA Contrast Tokens

| Token Role | Hex Code | Tailwind Token | CSS Variable / Usage |
| :--- | :--- | :--- | :--- |
| **Canvas / Background** | `#FAF9FF` | `bg-background` | Flat background layer |
| **Surface Card (Lowest)** | `#FFFFFF` | `bg-surface-container-lowest` | Primary card surface, modals, inputs |
| **Surface Secondary (Low)** | `#F1F3FF` | `bg-surface-container-low` | Filter wells, secondary panels, metadata boxes |
| **Surface Muted (Container)** | `#EBEDFB` | `bg-surface-container` | Active wells, highlighted rows |
| **Surface Accent (High)** | `#E5E8F5` | `bg-surface-container-high` | Hover states on cards and secondary buttons |
| **Primary Text** | `#090D16` / `#181B25` | `text-on-surface` | Headings, labels, body text (Contrast ratio > 14:1) |
| **Secondary / Subtext** | `#1E293B` / `#59413E` | `text-on-surface-variant` | Timestamps, helper text, addresses (Contrast > 8:1) |
| **Structural Border** | `#CBD5E1` / `#E1BFBB` | `border-outline-variant` | Mandatory `2px solid` borders on cards & inputs |
| **Emergency Crimson (Primary)** | `#991B1B` | `bg-primary-container` | Emergency broadcast CTAs, critical badges, urgent icons |
| **Emergency Crimson Hover** | `#760009` | `bg-primary` | Hover state for emergency action buttons |
| **Emergency Soft Alert** | `#FFDAD6` / `#FFB4AC` | `bg-error-container` | Emergency alert banners, critical warning bars |
| **Verified Emerald (Secondary)**| `#065F46` / `#1B6B51` | `bg-secondary` | Trust badges, verification marks, active success states |
| **Verified Emerald Container** | `#A6F2D1` | `bg-secondary-container` | CDSCO/SBTC verified badges, confirmed status chips |
| **Caution / Waiting Amber** | `#92400E` / `#612500` | `bg-tertiary` | Out-of-stock notices, timer containers, awaiting response |
| **Caution Amber Container** | `#FFB693` / `#FFDBCB` | `bg-tertiary-fixed` | Out-of-stock warnings, awaiting acceptance banner |

---

## 3. Typography System & Low-Vision Hierarchy

BloodSync mandates **Public Sans** for authoritative clinical headlines and **Atkinson Hyperlegible Next** (or system hyperlegible sans) for all body text, forms, and metadata to ensure distinct character recognition for low-vision users.

| Typography Token | Font Family | Size | Line Height | Weight | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `headline-lg` | Public Sans | `38px` | `44px` | 800 (ExtraBold) | Hero page titles, modal titles |
| `headline-md` | Public Sans | `32px` | `38px` | 800 (ExtraBold) | Section headers, brand logo |
| `headline-sm` | Public Sans | `24px` | `32px` | 700 (Bold) | Card titles, blood centre names |
| `title-lg` | Public Sans | `20px` | `28px` | 700 (Bold) | Filter group headings, status badges |
| `title-md` | Atkinson Hyperlegible | `18px` | `26px` | 700 (Bold) | Action button text, blood group buttons |
| `body-lg` | Atkinson Hyperlegible | `18px` | `28px` | 500 (Medium) | Base body text, addresses, notifications |
| `body-md` | Atkinson Hyperlegible | `16px` | `24px` | 500 (Medium) | Helper paragraphs, descriptions |
| `label-lg` | Atkinson Hyperlegible | `16px` | `22px` | 600 (SemiBold)| Form field labels, navigation links |
| `label-md` | Atkinson Hyperlegible | `15px` | `20px` | 600 (SemiBold)| Badges, timestamps, CDSCO verification |

### Numerical Ergonomics:
All numbers, distances, unit counts, countdown clocks, OTP inputs, and phone numbers must have CSS `font-variant-numeric: tabular-nums;` (`tabular-nums`) to prevent layout shifts.

---

## 4. Accessibility Controls (Persistent Header Bar)

A persistent top accessibility control strip sits directly beneath the main navigation:
1. **"Double Text Size" Toggle (`role="switch"`):**
   - When active, applies class `.text-scale-double` scaling root `html` font-size by `118%` (e.g. `16px` $\rightarrow$ `19px`, `18px` $\rightarrow$ `21.2px`).
   - Persisted in `localStorage.getItem('bloodsync_text_scale')`.
2. **"High-Contrast Colors" Toggle (`role="switch"`):**
   - When active, applies class `.theme-high-contrast` which enhances borders to `3px solid #000000`, forces surfaces to `#FFFFFF`, and renders text in pitch black `#000000` with vivid alert containers.
   - Persisted in `localStorage.getItem('bloodsync_high_contrast')`.

---

## 5. Screen Layout & Component Geometric Specifications

### Screen 1: Public Search & Blood Centre Check (`/`)
- **Layout:** 12-column desktop split (`max-w-7xl mx-auto px-6 py-8`).
- **Sidebar (`col-span-4`):**
  - Blood Group Grid: 4x2 button matrix (`52px` height, `2px` borders).
  - Component Dropdown: `52px` height, large chevron.
  - Search Radius: 5 km, 10 km, 25 km options.
  - Information Callout: Solid `#F1F3FF` card with clinical authority note.
- **Results Panel (`col-span-8`):**
  - Blood Centre Cards: Bordered `#FFFFFF` cards, CDSCO/SBTC verified emerald chip, live updated timestamp.
  - Out of Stock Amber Warning: `0 Units Available` banner (`#FFB693` background, `#612500` text).
  - Emergency Broadcast Banner: Soft crimson card (`#FFDAD6`) with giant `54px` `#991B1B` action button `"ALERT NEARBY DONORS"`.

### Screen 2: Just-in-Time `+91` OTP Modal (`<OtpVerificationModal />`)
- **Backdrop:** `#2C303A` at 85% opacity with high-contrast centered card (`max-w-2xl`).
- **Header:** `JUST-IN-TIME VERIFICATION` badge, bold uppercase title, close button (`48px`).
- **Inputs:**
  - Phone Number: `56px` height, Indian flag prefix, pre-populated with verified formatting.
  - 6-Digit OTP: 6 individual boxes, `54px` height, large bold font (`24px`), auto-focus next on entry, auto-focus previous on backspace.
  - Resend Countdown: `30s` live countdown before revealing "Resend OTP" button.
  - DPDP Act Confirmation Checkbox: Mandatory medical emergency self-declaration (`24px` check target).
  - Submit Button: `54px` Crimson button `"VERIFY & BROADCAST EMERGENCY ALERT"`.

### Screen 3: Automated SMS Dispatch & Live Tracker (`/requests/[id]`)
- **Left Panel (`col-span-5`):**
  - Confirmed DLT SMS Broadcast banner: Emerald `#A6F2D1` card with checkmark icon and count.
  - Exact TRAI SMS Bubble Preview: DLT Registration ID, character-truncated message body with highlighted short link.
  - Request Summary: Hospital name, blood group, units, location map preview.
- **Right Panel (`col-span-7`):**
  - Dispatch Status Banner: Amber pulse icon, `AWAITING DONOR ACCEPTANCE`, live countdown timer `01:45`.
  - 4-Stage Clinical Stepper:
    1. Checked Blood Centres (Completed)
    2. Mobile OTP Verified (Completed)
    3. Automated SMS Broadcasted (Completed)
    4. Awaiting Donor Confirmation (Active)

### Screen 4: Donor Incoming Alert & One-Tap Confirmation (`/respond/[alertId]`)
- **Donor Alert View (`col-span-6`):**
  - Red alert header `🚨 CRITICAL BLOOD REQUEST NEAR YOU`.
  - Hospital name, patient distance, direct call link (`tel:`).
  - Two primary action buttons:
    - Primary: `54px` Emerald button `"YES, CONFIRM & DONATE (Share My Number) ✓"`.
    - Secondary: `48px` Slate button `"CANNOT DONATE NOW"`.
- **Requester's Confirmed Sync View (`col-span-6`):**
  - Unlocked donor name, distance, last donation date, travel mode.
  - Radial progress indicator (80% $\rightarrow$ 100%).
  - Direct call action: `"📞 CALL DONOR: +91 ..."`
  - Status advance button: `"DONOR CONFIRMED & EN ROUTE ✓"`.

### Institutional & Admin Bento Portal (`/centre/dashboard` & `/admin`)
- **12-Column Bento Grid:**
  - 4 KPI stat cards (Available Units, Reserved Units, Active Requests, Batches Expiring in <48h).
  - 5x8 Blood Component Stock Matrix (Whole Blood, PRBC, SDP, RDP, FFP across 8 blood groups) with high-contrast `+`/`-` steppers.
  - Incoming emergency requests queue with one-tap "Reserve & Confirm".
  - Admin license verification panel for CDSCO Form 28-C / Schedule K review with PDF preview and status transitions.

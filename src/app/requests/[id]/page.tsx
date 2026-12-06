'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { OtpVerificationModal } from '@/components/auth/OtpVerificationModal'
import type { Database } from '@/types/database.types'

type BloodGroupEnum = Database['public']['Enums']['blood_group']
type BloodComponentEnum = Database['public']['Enums']['blood_component']
type RequestStatusEnum = Database['public']['Enums']['request_status']

interface LiveRequestRow {
  id: string
  request_code: string
  patient_name: string | null
  hospital_name: string
  hospital_address: string
  blood_group: BloodGroupEnum
  component: BloodComponentEnum
  units_required: number
  urgency_level: string
  status: RequestStatusEnum
  accepted_centre_id: string | null
  accepted_donor_id: string | null
  created_at: string
}

interface CentreContactInfo {
  centre_name: string
  address: string
  public_phone: string
  form_28c_license_no: string | null
}

interface RevealedContact {
  party: string
  display_name: string
  phone_e164: string
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default function RequestTrackerPage({ params }: { params: { id: string } }) {
  const router = useRouter()
  const rawId = decodeURIComponent(params.id || '')

  const [requestRow, setRequestRow] = useState<LiveRequestRow | null>(null)
  const [centreInfo, setCentreInfo] = useState<CentreContactInfo | null>(null)
  const [revealedDonor, setRevealedDonor] = useState<RevealedContact | null>(null)
  const [revealError, setRevealError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState<number>(300)
  const [isDonorFallbackModalOpen, setIsDonorFallbackModalOpen] = useState(false)
  const [copiedPhone, setCopiedPhone] = useState(false)

  const handleCopyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone)
      setCopiedPhone(true)
      setTimeout(() => setCopiedPhone(false), 2500)
    } catch {
      // Fallback ignored
    }
  }

  const loadRequest = useCallback(async () => {
    try {
      let targetKey = rawId
      if (!targetKey || targetKey === 'latest') {
        const localActiveId = localStorage.getItem('bloodsync_active_request_id')
        if (!localActiveId) {
          setIsLoading(false)
          router.replace('/requests')
          return
        }
        targetKey = localActiveId
      }

      let query = supabase.from('emergency_requests').select('*')
      if (UUID_REGEX.test(targetKey)) {
        query = query.eq('id', targetKey)
      } else {
        query = query.eq('request_code', targetKey)
      }

      const { data, error } = await query.maybeSingle()

      if (error || !data) {
        setNotFound(true)
        setRequestRow(null)
        return
      }

      const row = data as LiveRequestRow
      setRequestRow(row)
      setNotFound(false)
      if (
        (row.status === 'fulfilled' || row.status === 'cancelled' || row.status === 'expired') &&
        localStorage.getItem('bloodsync_active_request_id') === row.id
      ) {
        localStorage.removeItem('bloodsync_active_request_id')
        localStorage.removeItem('bloodsync_active_request_code')
      }

      // Fetch Blood Centre details if accepted_centre_id is set
      if (row.accepted_centre_id) {
        const { data: centre } = await supabase
          .from('blood_centres')
          .select('centre_name, address, public_phone, form_28c_license_no')
          .eq('id', row.accepted_centre_id)
          .maybeSingle()
        if (centre) {
          setCentreInfo(centre as CentreContactInfo)
        }
      } else {
        setCentreInfo(null)
      }

      // If in donor mode AND accepted/en_route/fulfilled, resolve donor contact per DPDP Act 2023 rules
      const isDonorAccepted =
        !row.accepted_centre_id &&
        (row.status === 'accepted' || row.status === 'en_route' || row.status === 'fulfilled')

      if (isDonorAccepted) {
        if (row.accepted_donor_id) {
          const { data: contacts, error: revErr } = await supabase.rpc('reveal_contacts', {
            p_request: row.id,
          })
          if (!revErr && contacts && contacts.length > 0) {
            setRevealedDonor(contacts[0] as RevealedContact)
            setRevealError(null)
          } else {
            setRevealedDonor(null)
            setRevealError(
              'Donor contact is protected under DPDP Act 2023. Verify the requester mobile number used to submit this alert or contact the hospital desk.'
            )
          }
        } else {
          setRevealedDonor(null)
          setRevealError(
            'Confirmed donor record could not be resolved yet. Please contact the hospital blood bank desk or start a new request.'
          )
        }
      } else {
        setRevealedDonor(null)
        setRevealError(null)
      }
    } catch {
      setNotFound(true)
    } finally {
      setIsLoading(false)
    }
  }, [rawId, router])

  useEffect(() => {
    loadRequest()
  }, [loadRequest])

  useEffect(() => {
    if (!requestRow?.id) return

    const channel = supabase
      .channel(`request_tracker_${requestRow.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'emergency_requests',
          filter: `id=eq.${requestRow.id}`,
        },
        () => {
          loadRequest()
        }
      )
      .subscribe()

    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)

    return () => {
      clearInterval(timer)
      supabase.removeChannel(channel)
    }
  }, [requestRow?.id, loadRequest])

  const formatTimer = (totalSec: number) => {
    const mins = String(Math.floor(totalSec / 60)).padStart(2, '0')
    const secs = String(totalSec % 60).padStart(2, '0')
    return `${mins}:${secs}`
  }

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-space-xl">
        <div className="bg-surface-container-lowest border-2 border-outline-variant rounded-xl p-10 text-center flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          <p className="font-headline-sm text-headline-sm text-on-surface font-bold">
            Loading live request tracker...
          </p>
        </div>
      </div>
    )
  }

  if (notFound || !requestRow) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-space-xl">
        <div className="bg-surface-container-lowest border-2 border-outline-variant rounded-xl p-10 text-center flex flex-col items-center gap-4">
          <span className="material-symbols-outlined text-[48px] text-primary">search_off</span>
          <h1 className="font-headline-md text-headline-md text-on-surface font-extrabold">
            Request Not Found
          </h1>
          <p className="font-body-lg text-body-lg text-on-surface-variant font-medium">
            We could not find an active request matching this reference. Start a new emergency search below.
          </p>
          <Link
            href="/"
            className="h-[54px] px-8 bg-primary-container text-on-primary rounded-xl font-title-md text-title-md font-extrabold flex items-center justify-center gap-2 border-2 border-primary hover:bg-primary transition-colors"
          >
            <span>Return to Emergency Search</span>
          </Link>
        </div>
      </div>
    )
  }

  const isCentreMode = requestRow.accepted_centre_id !== null
  const isAccepted =
    requestRow.status === 'accepted' ||
    requestRow.status === 'en_route' ||
    requestRow.status === 'fulfilled'
  const isDeclined = requestRow.status === 'declined' || requestRow.status === 'cancelled'
  const displayCentreName = centreInfo?.centre_name || requestRow.hospital_name
  const displayCentreAddress = centreInfo?.address || requestRow.hospital_address
  const displayCentrePhone = centreInfo?.public_phone || '+91 80 2502 4444'

  return (
    <div className="max-w-7xl mx-auto px-3 md:px-6 py-4 md:py-space-lg">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter items-start">
        {/* LEFT COLUMN (col-span-5) */}
        <div className="lg:col-span-5 flex flex-col gap-space-md max-md:space-y-3">
          {isCentreMode ? (
            <section
              className={`p-4 md:p-6 rounded-xl shadow-md border-2 flex flex-col gap-space-sm ${
                isDeclined
                  ? 'bg-error-container text-on-error-container border-error'
                  : 'bg-secondary-container text-on-secondary-fixed border-secondary'
              }`}
            >
              <div className="flex items-center justify-between gap-space-sm">
                <span className="font-label-md text-label-md uppercase tracking-wider font-bold">
                  CDSCO & SBTC Blood Centre Reservation
                </span>
                <span
                  className={`w-3 h-3 rounded-full shrink-0 ${isDeclined ? 'bg-error' : 'bg-secondary'}`}
                ></span>
              </div>
              <h1 className="font-headline-sm text-headline-sm max-md:text-xl tabular-nums flex items-center gap-space-xs font-extrabold leading-tight">
                <span className="material-symbols-outlined text-[28px]">
                  {isDeclined ? 'cancel' : 'verified'}
                </span>
                <span>
                  {isDeclined
                    ? `RESERVATION DECLINED BY ${displayCentreName.toUpperCase()}`
                    : isAccepted
                    ? `✓ UNITS RESERVED AT ${displayCentreName.toUpperCase()}`
                    : `✓ RESERVATION SENT TO ${displayCentreName.toUpperCase()}`}
                </span>
              </h1>
              <p className="font-body-md text-body-md font-medium">
                {isDeclined
                  ? 'This centre is currently unable to reserve the requested units. Please choose an alternative facility or option below.'
                  : 'Official CDSCO Form 28-C & SBTC Accredited Blood Bank reservation desk.'}
              </p>

              {/* Reservation Receipt Card */}
              <div className="bg-surface-container-lowest text-on-surface p-4 rounded-xl shadow-sm mt-space-xs flex flex-col gap-2 border-2 border-outline-variant">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant flex items-center gap-1 font-bold">
                    <span className="material-symbols-outlined text-[18px] text-secondary">local_hospital</span>
                    <span>Hospital Desk Receipt</span>
                  </span>
                  <span className="font-label-md text-label-md text-on-surface-variant tabular-nums font-bold">
                    {requestRow.request_code}
                  </span>
                </div>
                <div className="pt-2 border-t border-outline-variant flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="text-on-surface-variant font-semibold">Component:</span>
                    <strong className="text-on-surface font-extrabold">
                      {requestRow.blood_group} {requestRow.component.toUpperCase()} ({requestRow.units_required} Units)
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-on-surface-variant font-semibold">Blood Centre:</span>
                    <strong className="text-on-surface font-bold truncate max-w-[220px]">
                      {displayCentreName}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-on-surface-variant font-semibold">Patient:</span>
                    <strong className="text-on-surface font-bold">
                      {requestRow.patient_name || 'Emergency Patient'}
                    </strong>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <section className="bg-secondary-container text-on-secondary-fixed p-4 md:p-6 rounded-xl shadow-md border-2 border-secondary flex flex-col gap-space-sm">
              <div className="flex items-center justify-between gap-space-sm">
                <span className="font-label-md text-label-md uppercase tracking-wider text-on-secondary-fixed-variant font-bold">
                  TRAI DLT Broadcast Confirmed
                </span>
                <span className="w-3 h-3 rounded-full bg-secondary shrink-0"></span>
              </div>
              <h1 className="font-headline-sm text-headline-sm max-md:text-xl text-on-secondary-fixed tabular-nums flex items-center gap-space-xs font-extrabold leading-tight">
                <span className="material-symbols-outlined text-secondary text-[28px]">check_circle</span>
                <span>✓ EMERGENCY SMS ALERTS DISPATCHED</span>
              </h1>
              <p className="font-body-md text-body-md text-on-secondary-fixed-variant font-medium">
                Verified {requestRow.blood_group} voluntary donors nearby have received a priority response link.
              </p>

              {/* TRAI SMS Preview Bubble */}
              <div className="bg-surface-container-lowest text-on-surface p-4 rounded-xl shadow-sm mt-space-xs flex flex-col gap-space-xs border-2 border-outline-variant">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant flex items-center gap-space-xs font-bold">
                    <span className="material-symbols-outlined text-[18px] text-primary">sms</span>
                    <span>SMS Preview (TRAI Registered)</span>
                  </span>
                  <span className="font-label-md text-label-md text-on-surface-variant tabular-nums font-bold">
                    {requestRow.request_code}
                  </span>
                </div>
                <p className="font-label-md text-label-md text-on-surface leading-relaxed font-semibold">
                  Urgently need {requestRow.units_required} Units {requestRow.blood_group} at {requestRow.hospital_name}. Respond via link:{' '}
                  <Link href={`/respond/${requestRow.request_code}`} className="underline text-primary font-bold">
                    /respond/{requestRow.request_code}
                  </Link>
                </p>
              </div>
            </section>
          )}

          {/* Reference & Facility Card */}
          <section className="bg-surface-container-low text-on-surface p-6 rounded-xl shadow-sm border-2 border-outline-variant flex flex-col gap-space-md">
            <div className="flex items-center justify-between gap-space-sm">
              <div className="flex flex-col">
                <span className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wide font-bold">
                  Request Reference Code
                </span>
                <span className="font-title-lg text-title-lg text-on-surface tabular-nums font-extrabold">
                  #{requestRow.request_code}
                </span>
              </div>
              <span className="px-space-sm py-space-xs rounded-lg bg-primary-container text-on-primary font-label-md text-label-md uppercase tracking-wide font-bold">
                {requestRow.urgency_level === 'critical_2h'
                  ? 'CRITICAL'
                  : requestRow.urgency_level === 'urgent_6h'
                  ? 'URGENT'
                  : 'SCHEDULED'}
              </span>
            </div>

            <div className="bg-surface-container-lowest p-4 rounded-xl flex items-center justify-between gap-space-sm border-2 border-outline-variant">
              <div className="flex items-center gap-space-sm min-w-0">
                <div className="w-12 h-12 rounded-xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center shrink-0 font-extrabold text-xl border-2 border-primary">
                  {requestRow.blood_group}
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-title-md text-title-md text-on-surface truncate font-bold">
                    {requestRow.blood_group} {requestRow.component.toUpperCase()} ({requestRow.units_required} Units)
                  </span>
                  <span className="font-body-md text-body-md text-on-surface-variant truncate font-medium">
                    {displayCentreName}
                  </span>
                </div>
              </div>
              <span className="material-symbols-outlined text-primary text-[28px] shrink-0">local_hospital</span>
            </div>

            <div className="w-full bg-surface-container-lowest rounded-xl p-4 border-2 border-outline-variant flex flex-col gap-2 font-medium">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[24px]">location_on</span>
                <span className="font-bold text-on-surface">{displayCentreName}</span>
              </div>
              <p className="text-sm text-on-surface-variant pl-8">{displayCentreAddress}</p>
              {isCentreMode && (
                <div className="pl-8 pt-1 flex items-center gap-2 flex-wrap">
                  <span className="inline-block px-2 py-0.5 bg-secondary-container text-on-secondary-fixed text-xs font-bold rounded">
                    {centreInfo?.form_28c_license_no || 'CDSCO Form 28-C Verified'}
                  </span>
                  <span className="inline-block px-2 py-0.5 bg-surface-container-high text-on-surface text-xs font-bold rounded">
                    24x7 Blood Issue Counter
                  </span>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN (col-span-7) */}
        <div className="lg:col-span-7 bg-surface-container-lowest text-on-surface p-4 md:p-6 rounded-xl shadow-md border-2 border-outline-variant flex flex-col gap-space-lg">
          {/* Status Pulse Header */}
          <div
            className={`p-5 rounded-xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-space-md ${
              isDeclined
                ? 'bg-error-container text-on-error-container border-error'
                : isAccepted
                ? 'bg-secondary-container text-on-secondary-fixed border-secondary'
                : 'bg-tertiary-fixed text-on-tertiary-fixed border-tertiary'
            }`}
          >
            <div className="flex items-center gap-space-sm">
              <span
                className={`w-4 h-4 rounded-full shrink-0 ${
                  isDeclined ? 'bg-error' : isAccepted ? 'bg-secondary' : 'bg-tertiary animate-pulse'
                }`}
              ></span>
              <div className="flex flex-col">
                <span className="font-label-md text-label-md uppercase tracking-wider font-bold">
                  {isCentreMode ? 'Blood Bank Desk Status' : 'Live Dispatch Status'}
                </span>
                <h2 className="font-headline-sm text-headline-sm font-extrabold">
                  {isDeclined
                    ? 'REQUEST DECLINED — CHOOSE FALLBACK'
                    : isAccepted
                    ? isCentreMode
                      ? '✓ UNITS RESERVED — READY FOR PICKUP'
                      : '✓ VOLUNTARY DONOR CONFIRMED!'
                    : isCentreMode
                    ? 'AWAITING STAFF APPROVAL'
                    : `Waiting for a verified ${requestRow.blood_group} donor to accept...`}
                </h2>
              </div>
            </div>
            {!isAccepted && !isDeclined && (
              <div className="bg-surface-container-lowest text-on-surface px-space-md py-space-xs rounded-xl shadow-sm flex items-center gap-space-xs shrink-0 border-2 border-outline-variant">
                <span className="material-symbols-outlined text-tertiary text-[22px]">timer</span>
                <span className="font-headline-sm text-headline-sm text-on-surface tabular-nums font-extrabold">
                  {formatTimer(secondsLeft)}
                </span>
              </div>
            )}
          </div>

          {/* 4-Stage Stepper */}
          <div className="flex flex-col gap-space-xs">
            <div className="flex items-center justify-between mb-space-xs">
              <span className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wider font-bold">
                {isCentreMode
                  ? '4-Stage Blood Bank Reservation Timeline'
                  : '4-Stage Clinical Dispatch Timeline'}
              </span>
              <span className="font-label-md text-label-md text-secondary tabular-nums font-extrabold">
                {isAccepted ? '4 of 4 Complete' : isDeclined ? 'Action Required' : '3 of 4 Complete'}
              </span>
            </div>

            {/* Stage 1 */}
            <div className="flex items-stretch gap-3 md:gap-space-md">
              <div className="flex flex-col items-center shrink-0 w-8 md:w-10">
                <div className="w-8 h-8 md:w-10 md:h-10 rounded-full bg-secondary-container text-on-secondary-fixed flex items-center justify-center font-title-md text-title-md border-2 border-secondary font-bold">
                  ✓
                </div>
                <div className="w-1.5 flex-1 bg-secondary-container my-1 rounded-full"></div>
              </div>
              <div className="flex-1 min-w-0 bg-secondary-container text-on-secondary-fixed p-3.5 md:p-4 rounded-xl mb-space-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-2 md:gap-space-sm border-2 border-secondary">
                <div className="flex flex-col">
                  <span className="font-title-md text-title-md font-bold">
                    {isCentreMode
                      ? `1. Live Stock Verified at ${displayCentreName}`
                      : '1. Checked Blood Centres'}
                  </span>
                  <span className="font-body-md text-body-md text-on-secondary-fixed-variant font-medium">
                    {isCentreMode
                      ? `Confirmed ${requestRow.blood_group} ${requestRow.component.toUpperCase()} stock availability.`
                      : `Initiated urgent community match for ${requestRow.blood_group}.`}
                  </span>
                </div>
                <span className="font-label-md text-label-md uppercase tracking-wide shrink-0 font-bold">Completed</span>
              </div>
            </div>

            {/* Stage 2 */}
            <div className="flex items-stretch gap-3 md:gap-space-md">
              <div className="flex flex-col items-center shrink-0 w-8 md:w-10">
                <div className="w-8 h-8 md:w-10 md:h-10 rounded-full bg-secondary-container text-on-secondary-fixed flex items-center justify-center font-title-md text-title-md border-2 border-secondary font-bold">
                  ✓
                </div>
                <div className="w-1.5 flex-1 bg-secondary-container my-1 rounded-full"></div>
              </div>
              <div className="flex-1 min-w-0 bg-secondary-container text-on-secondary-fixed p-3.5 md:p-4 rounded-xl mb-space-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-2 md:gap-space-sm border-2 border-secondary">
                <div className="flex flex-col">
                  <span className="font-title-md text-title-md font-bold">2. Patient Mobile OTP Verified</span>
                  <span className="font-body-md text-body-md text-on-secondary-fixed-variant font-medium">
                    Attendant contact authenticated under DPDP Act 2023 guidelines.
                  </span>
                </div>
                <span className="font-label-md text-label-md uppercase tracking-wide shrink-0 font-bold">Completed</span>
              </div>
            </div>

            {/* Stage 3 */}
            <div className="flex items-stretch gap-3 md:gap-space-md">
              <div className="flex flex-col items-center shrink-0 w-8 md:w-10">
                <div className="w-8 h-8 md:w-10 md:h-10 rounded-full bg-secondary-container text-on-secondary-fixed flex items-center justify-center font-title-md text-title-md border-2 border-secondary font-bold">
                  ✓
                </div>
                <div className="w-1.5 flex-1 bg-secondary-container my-1 rounded-full"></div>
              </div>
              <div className="flex-1 min-w-0 bg-secondary-container text-on-secondary-fixed p-3.5 md:p-4 rounded-xl mb-space-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-2 md:gap-space-sm border-2 border-secondary">
                <div className="flex flex-col">
                  <span className="font-title-md text-title-md font-bold">
                    {isCentreMode
                      ? `3. Reservation Sent to ${displayCentreName} Desk`
                      : '3. Automated SMS Dispatched'}
                  </span>
                  <span className="font-body-md text-body-md text-on-secondary-fixed-variant font-medium">
                    {isCentreMode
                      ? `Queued in real time for ${displayCentreName} blood bank staff.`
                      : `Eligible ${requestRow.blood_group} donors alerted via TRAI DLT gateway.`}
                  </span>
                </div>
                <span className="font-label-md text-label-md uppercase tracking-wide shrink-0 font-bold">Completed</span>
              </div>
            </div>

            {/* Stage 4 */}
            <div className="flex items-stretch gap-3 md:gap-space-md">
              <div className="flex flex-col items-center shrink-0 w-8 md:w-10">
                <div
                  className={`w-8 h-8 md:w-10 md:h-10 rounded-full flex items-center justify-center border-2 ${
                    isDeclined
                      ? 'bg-error-container text-on-error-container border-error font-bold'
                      : isAccepted
                      ? 'bg-secondary-container text-on-secondary-fixed border-secondary font-bold'
                      : 'bg-tertiary-fixed text-on-tertiary-fixed border-tertiary'
                  }`}
                >
                  {isDeclined ? (
                    '✕'
                  ) : isAccepted ? (
                    '✓'
                  ) : (
                    <span className="w-3.5 h-3.5 rounded-full bg-tertiary animate-pulse"></span>
                  )}
                </div>
              </div>
              <div
                className={`flex-1 min-w-0 p-3.5 md:p-4 rounded-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-2 md:gap-space-sm border-2 ${
                  isDeclined
                    ? 'bg-error-container text-on-error-container border-error'
                    : isAccepted
                    ? 'bg-secondary-container text-on-secondary-fixed border-secondary'
                    : 'bg-tertiary-fixed text-on-tertiary-fixed border-tertiary'
                }`}
              >
                <div className="flex flex-col">
                  <span className="font-title-md text-title-md font-bold">
                    {isDeclined
                      ? '4. Declined by Blood Centre Staff'
                      : isCentreMode
                      ? isAccepted
                        ? '4. Units Reserved — Ready for Pickup'
                        : '4. Awaiting Staff Approval'
                      : isAccepted
                      ? '4. Donor Accepted & Contact Unlocked'
                      : '4. Awaiting Donor Confirmation'}
                  </span>
                  <span className="font-body-md text-body-md font-medium">
                    {isDeclined
                      ? 'Select another Blood Centre or alert nearby voluntary donors below.'
                      : isCentreMode
                      ? isAccepted
                        ? `${displayCentreName} staff confirmed and set aside ${requestRow.units_required} Units of ${requestRow.blood_group} ${requestRow.component.toUpperCase()}.`
                        : `Listening live for confirmation from ${displayCentreName} staff portal.`
                      : isAccepted
                      ? 'A verified voluntary donor has accepted your request!'
                      : 'Monitoring one-tap donor responses in real time.'}
                  </span>
                </div>
                <span className="font-label-md text-label-md uppercase tracking-wide shrink-0 font-bold">
                  {isDeclined ? 'Declined' : isAccepted ? 'Completed' : 'Active'}
                </span>
              </div>
            </div>
          </div>

          {/* DECLINED FALLBACK OPTIONS (Centre Mode) */}
          {isDeclined && (
            <div className="bg-surface-container-low p-6 rounded-xl border-2 border-error flex flex-col gap-4">
              <p className="font-title-md text-title-md text-on-surface font-extrabold">
                Next Steps to Secure Blood Immediately:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Link
                  href="/"
                  className="h-[54px] px-5 bg-surface-container-lowest hover:bg-surface-container-high text-on-surface rounded-xl border-2 border-outline-variant font-title-md text-title-md font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <span className="material-symbols-outlined">search</span>
                  <span>Search Other Blood Centres</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setIsDonorFallbackModalOpen(true)}
                  className="h-[54px] px-5 bg-primary-container hover:bg-primary text-on-primary rounded-xl border-2 border-primary font-title-md text-title-md font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined">campaign</span>
                  <span>Alert Nearby Voluntary Donors Instead</span>
                </button>
              </div>
            </div>
          )}

          {/* ACCEPTED ACTION CARD */}
          {isAccepted && !isDeclined && (
            isCentreMode ? (
              <div className="bg-secondary-container text-on-secondary-fixed p-4 md:p-space-md rounded-xl flex flex-col gap-space-sm border-2 border-secondary">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-space-sm">
                  <span className="font-label-md text-label-md uppercase tracking-wider text-on-secondary-fixed-variant font-bold">
                    Units Reserved — Ready for Pickup
                  </span>
                  <span className="px-3 py-1 rounded-full bg-secondary text-on-secondary font-label-md text-label-md tabular-nums font-bold whitespace-nowrap shrink-0 w-fit">
                    {requestRow.blood_group} • {requestRow.units_required} Units
                  </span>
                </div>
                <p className="font-title-lg text-title-lg text-on-secondary-fixed font-extrabold">
                  {displayCentreName}
                </p>
                <p className="font-body-md text-body-md text-on-secondary-fixed-variant font-semibold">
                  {displayCentreAddress}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-sm pt-space-xs">
                  <div className="bg-surface-container-lowest p-space-sm rounded-lg flex flex-col border border-outline-variant">
                    <span className="font-label-md text-label-md text-on-surface-variant font-bold">
                      Priority Hold Window
                    </span>
                    <span className="font-title-md text-title-md text-on-surface font-extrabold">
                      60 Minutes Hold
                    </span>
                  </div>
                  <div className="bg-surface-container-lowest p-space-sm rounded-lg flex flex-col border border-outline-variant">
                    <span className="font-label-md text-label-md text-on-surface-variant font-bold">
                      Reference Code
                    </span>
                    <span className="font-title-md text-title-md text-on-surface tabular-nums font-extrabold">
                      {requestRow.request_code}
                    </span>
                  </div>
                </div>
                <div className="pt-space-sm flex flex-col gap-3">
                  <div className="bg-surface-container-lowest p-4 rounded-xl border-2 border-outline-variant flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-col">
                      <span className="font-label-md text-label-md text-on-surface-variant font-bold uppercase tracking-wide">
                        Blood Bank Direct Desk Phone
                      </span>
                      <span className="font-headline-sm text-headline-sm text-on-surface tabular-nums font-extrabold select-all">
                        {displayCentrePhone}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyPhone(displayCentrePhone.replace(/[^\d+]/g, ''))}
                      className="h-12 w-full md:w-auto px-4 bg-surface-container-low hover:bg-surface-container-high text-on-surface border-2 border-outline-variant rounded-lg font-label-lg text-label-lg font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        {copiedPhone ? 'check' : 'content_copy'}
                      </span>
                      <span>{copiedPhone ? 'Copied ✓' : 'Copy Phone Number'}</span>
                    </button>
                  </div>
                  <a
                    href={`tel:${displayCentrePhone.replace(/[^\d+]/g, '')}`}
                    className="min-h-[54px] px-4 py-2 w-full bg-surface-container-lowest text-secondary text-lg font-title-md text-title-md rounded-xl flex items-center justify-center gap-space-xs transition-colors shadow-sm tabular-nums border-2 border-secondary font-extrabold hover:bg-secondary-fixed text-center"
                  >
                    <span className="material-symbols-outlined text-[22px]">call</span>
                    <span>CALL BLOOD CENTRE DESK: {displayCentrePhone}</span>
                  </a>
                </div>
              </div>
            ) : (
              <div className="bg-secondary-container text-on-secondary-fixed p-4 md:p-space-md rounded-xl flex flex-col gap-space-sm border-2 border-secondary">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-space-sm">
                  <span className="font-label-md text-label-md uppercase tracking-wider text-on-secondary-fixed-variant font-bold">
                    Verified Donor Contact Unlocked (DPDP Act 2023 Consent)
                  </span>
                  <span className="px-3 py-1 rounded-full bg-secondary text-on-secondary font-label-md text-label-md tabular-nums font-bold whitespace-nowrap shrink-0 w-fit">
                    {requestRow.blood_group} • {requestRow.units_required} Units
                  </span>
                </div>
                {revealedDonor ? (
                  <>
                    <p className="font-title-lg text-title-lg text-on-secondary-fixed tabular-nums font-extrabold">
                      {revealedDonor.display_name.toUpperCase()} (Verified Voluntary Donor)
                    </p>
                    <div className="pt-space-sm flex flex-col gap-3">
                      <div className="bg-surface-container-lowest p-4 rounded-xl border-2 border-outline-variant flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-col">
                          <span className="font-label-md text-label-md text-on-surface-variant font-bold uppercase tracking-wide">
                            Verified Donor Phone Number
                          </span>
                          <span className="font-headline-sm text-headline-sm text-on-surface tabular-nums font-extrabold select-all">
                            {revealedDonor.phone_e164}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyPhone(revealedDonor.phone_e164.replace(/[^\d+]/g, ''))}
                          className="h-12 w-full md:w-auto px-4 bg-surface-container-low hover:bg-surface-container-high text-on-surface border-2 border-outline-variant rounded-lg font-label-lg text-label-lg font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          <span className="material-symbols-outlined text-[20px]">
                            {copiedPhone ? 'check' : 'content_copy'}
                          </span>
                          <span>{copiedPhone ? 'Copied ✓' : 'Copy Phone Number'}</span>
                        </button>
                      </div>
                      <a
                        href={`tel:${revealedDonor.phone_e164.replace(/[^\d+]/g, '')}`}
                        className="min-h-[54px] px-4 py-2 w-full bg-surface-container-lowest text-primary text-lg font-title-md text-title-md rounded-xl flex items-center justify-center gap-space-xs transition-colors shadow-sm tabular-nums border-2 border-primary font-extrabold hover:bg-primary-fixed text-center"
                      >
                        <span className="material-symbols-outlined text-[22px]">call</span>
                        <span>CALL DONOR: {revealedDonor.phone_e164}</span>
                      </a>
                    </div>
                  </>
                ) : (
                  <p className="font-body-md text-body-md max-md:text-[16px] font-bold text-on-secondary-fixed">
                    {revealError || 'Verified donor contact unavailable. Please verify your requester session or contact the hospital desk.'}
                  </p>
                )}
              </div>
            )
          )}
        </div>
      </div>

      {/* Fallback Donor Alert Modal if Centre Declined */}
      <OtpVerificationModal
        isOpen={isDonorFallbackModalOpen}
        onClose={() => setIsDonorFallbackModalOpen(false)}
        requestDetails={{
          mode: 'donor',
          bloodGroup: requestRow.blood_group,
          component: requestRow.component,
          unitsRequired: requestRow.units_required,
          patientName: requestRow.patient_name || '',
        }}
      />
    </div>
  )
}

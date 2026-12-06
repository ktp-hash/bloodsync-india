'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import type { Database } from '@/types/database.types'

type BloodGroupEnum = Database['public']['Enums']['blood_group']
type BloodComponentEnum = Database['public']['Enums']['blood_component']

interface DonorProfileData {
  user_id: string
  blood_group: BloodGroupEnum
  gender: string | null
  is_available: boolean
  temporary_deferral: boolean
  deferral_reason: string | null
  last_donation_date: string | null
  next_eligible_date: string | null
  total_donations: number
}

interface VoluntaryAlert {
  id: string
  request_code: string
  patient_name: string | null
  hospital_name: string
  hospital_address: string
  blood_group: BloodGroupEnum
  component: BloodComponentEnum
  units_required: number
  urgency_level: string
  status: string
}

export default function DonorPage() {
  const router = useRouter()
  const [authUserId, setAuthUserId] = useState<string | null>(null)
  const [donorName, setDonorName] = useState<string>('')
  const [donorCity, setDonorCity] = useState<string>('Bengaluru')
  const [donorPhone, setDonorPhone] = useState<string>('')
  const [donorProfile, setDonorProfile] = useState<DonorProfileData | null>(null)

  const [pendingAlerts, setPendingAlerts] = useState<VoluntaryAlert[]>([])
  const [confirmedRequest, setConfirmedRequest] = useState<VoluntaryAlert | null>(null)
  const [skippedAlertIds, setSkippedAlertIds] = useState<string[]>([])
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [isUpdatingAvailability, setIsUpdatingAvailability] = useState(false)
  const [confirmingAlertId, setConfirmingAlertId] = useState<string | null>(null)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [isLoading, setIsLoading] = useState(true)

  const fetchDonorState = useCallback(async () => {
    try {
      const authResult = await Promise.race([
        supabase.auth.getUser(),
        new Promise<{ data: { user: null } }>((resolve) =>
          setTimeout(() => resolve({ data: { user: null } }), 3000)
        ),
      ])
      const user = authResult?.data?.user || null

      if (!user) {
        setAuthUserId(null)
        setDonorProfile(null)
        router.replace('/donor/login')
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name, city, phone_e164, role')
        .eq('id', user.id)
        .maybeSingle()

      const { data: dp } = await supabase
        .from('donor_profiles')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle()

      if (!dp) {
        setAuthUserId(null)
        setDonorProfile(null)
        router.replace('/donor/login')
        return
      }

      const typedDp = dp as DonorProfileData
      setAuthUserId(user.id)
      setDonorName(profile?.full_name || 'Verified Donor')
      setDonorCity(profile?.city || 'Bengaluru')
      setDonorPhone(profile?.phone_e164 || '')
      setDonorProfile(typedDp)

      // Strictly query incoming VOLUNTARY DONOR alerts (accepted_centre_id IS NULL and status = 'pending')
      let reqQuery = supabase
        .from('emergency_requests')
        .select(
          'id, request_code, patient_name, hospital_name, hospital_address, blood_group, component, units_required, urgency_level, status'
        )
        .is('accepted_centre_id', null)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(20)

      // Match donor blood group OR universal O- donor matching
      if (typedDp.blood_group !== 'O-') {
        reqQuery = reqQuery.eq('blood_group', typedDp.blood_group)
      }

      const { data: reqData } = await reqQuery
      setPendingAlerts((reqData || []) as VoluntaryAlert[])
    } catch {
      // Keep current state
    } finally {
      setIsLoading(false)
    }
  }, [router])

  useEffect(() => {
    const safetyTimer = setTimeout(() => {
      setIsLoading(false)
    }, 3000)

    fetchDonorState().finally(() => {
      clearTimeout(safetyTimer)
    })

    const channel = supabase
      .channel('donor_voluntary_feed')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'emergency_requests',
        },
        () => {
          fetchDonorState()
        }
      )
      .subscribe()

    return () => {
      clearTimeout(safetyTimer)
      supabase.removeChannel(channel)
    }
  }, [fetchDonorState])

  const handleSignOut = async () => {
    setIsSigningOut(true)
    await supabase.auth.signOut()
    router.push('/')
  }

  // Enforce NBTC Cooldown Rules (90 days male / 120 days female)
  const requiredCooldownDays = donorProfile?.gender === 'female' ? 120 : 90
  let daysSinceDonation = 999
  if (donorProfile?.last_donation_date) {
    const lastDate = new Date(donorProfile.last_donation_date)
    const diffMs = Date.now() - lastDate.getTime()
    daysSinceDonation = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)))
  }
  const cooldownDaysRemaining = donorProfile?.last_donation_date
    ? Math.max(0, requiredCooldownDays - daysSinceDonation)
    : 0
  const isInCooldown = cooldownDaysRemaining > 0 || donorProfile?.temporary_deferral === true
  const cooldownProgressPct = donorProfile?.last_donation_date
    ? Math.min(100, Math.round((daysSinceDonation / requiredCooldownDays) * 100))
    : 100

  const handleToggleAvailability = async () => {
    if (!authUserId || !donorProfile || isInCooldown) return
    const nextState = !donorProfile.is_available
    setDonorProfile({ ...donorProfile, is_available: nextState })
    setActionError(null)
    setActionSuccess(null)
    setIsUpdatingAvailability(true)

    try {
      const { error } = await supabase
        .from('donor_profiles')
        .update({ is_available: nextState })
        .eq('user_id', authUserId)

      if (error) {
        setActionError(error.message)
        setDonorProfile(donorProfile)
      } else {
        setActionSuccess(
          nextState
            ? '✓ Emergency Availability turned ON — you will now receive live patient alerts.'
            : 'Availability paused — live patient alerts are hidden until you turn availability back ON.'
        )
      }
    } finally {
      setIsUpdatingAvailability(false)
    }
  }

  const handleToggleDeferral = async (reasonKey: string) => {
    if (!authUserId || !donorProfile) return
    const isClearing = donorProfile.temporary_deferral && donorProfile.deferral_reason === reasonKey
    const nextDeferral = !isClearing
    const nextReason = nextDeferral ? reasonKey : null
    const nextAvailable = nextDeferral ? false : donorProfile.is_available

    setDonorProfile({
      ...donorProfile,
      temporary_deferral: nextDeferral,
      deferral_reason: nextReason,
      is_available: nextAvailable,
    })

    await supabase
      .from('donor_profiles')
      .update({
        temporary_deferral: nextDeferral,
        deferral_reason: nextReason,
        is_available: nextAvailable,
      })
      .eq('user_id', authUserId)
  }

  const handleConfirmDonation = async (alert: VoluntaryAlert) => {
    if (!authUserId || isInCooldown || !donorProfile?.is_available) return
    setActionError(null)
    setActionSuccess(null)
    setConfirmingAlertId(alert.id)

    try {
      const { error } = await supabase
        .from('emergency_requests')
        .update({
          status: 'accepted',
          accepted_donor_id: authUserId,
        })
        .eq('id', alert.id)

      if (error) {
        setActionError(error.message)
        return
      }

      setConfirmedRequest(alert)
      await fetchDonorState()
    } finally {
      setConfirmingAlertId(null)
    }
  }

  const deferralOptions = [
    { key: 'fever_illness', label: 'Fever or Viral Illness (14 days)' },
    { key: 'antibiotics', label: 'Completed Antibiotics (7 days)' },
    { key: 'tattoo_piercing', label: 'Recent Tattoo or Piercing (12 months)' },
    { key: 'vaccination', label: 'Vaccination (48h - 28 days)' },
    { key: 'dental_minor', label: 'Dental Procedure (24h - 6 months)' },
  ]

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-3 md:px-6 py-8 md:py-space-xl">
        <div className="p-6 md:p-10 text-center bg-surface-container-lowest border-2 border-outline-variant rounded-xl font-headline-sm font-bold flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          <span>Checking donor session...</span>
          <Link
            href="/donor/login"
            className="h-12 px-5 bg-white hover:bg-surface-container-low text-primary border-2 border-primary rounded-xl text-[17px] font-bold flex items-center justify-center"
          >
            Go to Donor Login →
          </Link>
        </div>
      </div>
    )
  }

  if (!authUserId || !donorProfile) {
    return (
      <div className="max-w-3xl mx-auto px-3 md:px-6 py-8 md:py-space-xl">
        <div className="p-6 md:p-10 text-center bg-surface-container-lowest border-2 border-outline-variant rounded-xl flex flex-col items-center gap-4">
          <h1 className="font-headline-sm max-md:text-xl text-on-surface font-extrabold">
            Voluntary Donor Sign-In Required
          </h1>
          <p className="font-body-lg max-md:text-[17px] text-on-surface-variant font-medium">
            Sign in with your +91 mobile OTP to open your Voluntary Donor Portal.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
            <Link
              href="/donor/login"
              className="h-12 px-6 bg-primary-container hover:bg-primary text-on-primary border-2 border-primary rounded-xl text-[18px] font-bold flex items-center justify-center"
            >
              Go to Donor Login →
            </Link>
            <Link
              href="/"
              className="h-12 px-6 bg-white hover:bg-surface-container-low text-on-surface border-2 border-[#CBD5E1] rounded-xl text-[18px] font-bold flex items-center justify-center"
            >
              ← Back to Blood Search
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const visibleAlerts = pendingAlerts.filter((a) => !skippedAlertIds.includes(a.id))

  return (
    <div className="max-w-7xl mx-auto px-3 md:px-6 py-4 md:py-space-lg flex flex-col gap-5 md:gap-space-lg">
      {/* Top Exit & Sign Out Navigation */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 md:gap-3">
        <Link
          href="/"
          className="h-12 w-full md:w-auto px-5 bg-surface-container-lowest hover:bg-surface-container-low text-on-surface border-2 border-outline-variant rounded-xl font-title-md text-title-md font-bold flex items-center justify-center gap-2 transition-colors"
        >
          <span>← Back to Blood Search</span>
        </Link>
        <button
          type="button"
          disabled={isSigningOut}
          onClick={handleSignOut}
          className="h-12 w-full md:w-auto px-5 bg-surface-container-low hover:bg-surface-container-high text-on-surface border-2 border-outline-variant rounded-xl font-label-lg text-label-lg font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
        >
          {isSigningOut ? (
            <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></span>
          ) : (
            <span className="material-symbols-outlined text-[20px]">logout</span>
          )}
          <span>{isSigningOut ? 'Signing Out...' : 'Sign Out'}</span>
        </button>
      </div>

      {/* Dynamic Profile Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md border-b-2 border-outline-variant pb-space-md">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-3 py-1 bg-secondary-container text-on-secondary-fixed text-xs font-bold rounded-lg border border-secondary">
              NBTC Verified Donor
            </span>
            <span className="px-3 py-1 bg-primary-fixed text-on-primary-fixed text-xs font-extrabold rounded-lg border border-primary">
              Blood Group: {donorProfile.blood_group}
            </span>
            {donorPhone && (
              <span className="text-on-surface-variant text-sm font-semibold tabular-nums">
                {donorPhone}
              </span>
            )}
          </div>
          <h1 className="font-headline-md text-headline-md font-extrabold text-on-surface mt-2">
            {donorName} ({donorProfile.blood_group})
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant font-medium">
            {donorCity} • Total Donations: {donorProfile.total_donations} •{' '}
            {donorProfile.gender === 'female' ? '120-Day Female NBTC Rule' : '90-Day Male NBTC Rule'}
          </p>
        </div>

        {/* Live Availability Toggle */}
        <div className="flex items-center justify-between md:justify-start gap-4 bg-surface-container-lowest p-4 rounded-xl border-2 border-outline-variant shadow-sm w-full md:w-auto">
          <div className="flex flex-col text-left md:text-right">
            <span className="font-title-md text-title-md font-bold text-on-surface">Emergency Availability</span>
            <span className={`text-xs font-bold ${isInCooldown ? 'text-primary' : donorProfile.is_available ? 'text-secondary' : 'text-on-surface-variant'}`}>
              {isInCooldown
                ? 'Locked (Cooldown / Deferral Active)'
                : donorProfile.is_available
                ? '● Active on Network'
                : 'PAUSED'}
            </span>
          </div>
          <button
            type="button"
            disabled={isInCooldown || isUpdatingAvailability}
            role="switch"
            aria-checked={donorProfile.is_available && !isInCooldown}
            aria-label="Toggle Emergency Availability"
            onClick={handleToggleAvailability}
            className={`w-16 h-9 rounded-full transition-colors relative border-2 ${
              isInCooldown || isUpdatingAvailability
                ? 'bg-surface-container-high border-outline-variant opacity-60 cursor-not-allowed'
                : donorProfile.is_available
                ? 'bg-secondary border-secondary cursor-pointer'
                : 'bg-surface-container-high border-outline-variant cursor-pointer'
            }`}
          >
            <div
              className={`w-6 h-6 rounded-full bg-white transition-transform absolute top-1 ${
                donorProfile.is_available && !isInCooldown ? 'right-1' : 'left-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Cooldown / Availability Warning Banners */}
      {isInCooldown && (
        <div className="p-4 bg-tertiary-fixed border-2 border-tertiary text-on-tertiary-fixed rounded-xl font-bold flex items-center gap-3">
          <span className="material-symbols-outlined text-[26px]">health_and_safety</span>
          <span>
            {cooldownDaysRemaining > 0
              ? `NBTC Cooldown Active: ${cooldownDaysRemaining} days remaining in your ${requiredCooldownDays}-day mandatory recovery period. Availability and request acceptance are automatically disabled.`
              : 'Temporary Medical Deferral Active: Clear your self-screening pause below when you are well again.'}
          </span>
        </div>
      )}

      {!isInCooldown && !donorProfile.is_available && (
        <div className="p-5 bg-tertiary-fixed border-2 border-tertiary text-on-tertiary-fixed rounded-xl font-bold flex items-center gap-3">
          <span className="material-symbols-outlined text-[26px]">pause_circle</span>
          <span>
            Your availability is PAUSED. Turn ON Emergency Availability above to receive live patient alerts.
          </span>
        </div>
      )}

      {actionSuccess && (
        <div className="p-4 bg-secondary-container text-on-secondary-fixed border-2 border-secondary rounded-xl font-bold flex items-center justify-between gap-3">
          <span>{actionSuccess}</span>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            className="text-sm font-extrabold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionError && (
        <div role="alert" className="p-4 bg-error-container text-on-error-container border-2 border-error rounded-xl font-bold">
          {actionError}
        </div>
      )}

      {confirmedRequest && (
        <div className="bg-secondary-container text-on-secondary-fixed p-space-md rounded-xl flex items-center gap-space-sm border-2 border-secondary">
          <span className="material-symbols-outlined text-secondary text-[28px]">check_circle</span>
          <span className="font-body-lg text-body-lg font-bold">
            Confirmed for {confirmedRequest.hospital_name} ({confirmedRequest.request_code})! Your verified number ({donorPhone}) has been unlocked for this attendant.
          </span>
        </div>
      )}

      {/* Live Incoming Patient Requests Queue */}
      <div className="flex flex-col w-full gap-space-md">
        <div className="flex flex-col gap-space-xs">
          <span className="px-space-sm py-1 rounded-full bg-error-container text-on-error-container font-label-md text-label-md uppercase tracking-wider font-bold w-fit">
            Live Incoming Patient Requests ({donorProfile.blood_group === 'O-' ? 'Universal O- Match' : `${donorProfile.blood_group} Match`})
          </span>
          <h2 className="font-headline-sm text-headline-sm text-on-surface font-extrabold">
            Voluntary Donor Requests Queue ({donorProfile.is_available && !isInCooldown ? visibleAlerts.length : 0})
          </h2>
        </div>

        {!donorProfile.is_available || isInCooldown ? (
          <div className="p-8 bg-surface-container-lowest border-2 border-outline-variant rounded-xl text-center font-body-lg text-on-surface-variant font-bold">
            Live alerts are paused while your Emergency Availability is OFF or in cooldown.
          </div>
        ) : visibleAlerts.length === 0 ? (
          <div className="p-8 bg-surface-container-lowest border-2 border-outline-variant rounded-xl text-center font-body-lg text-on-surface-variant font-bold">
            No pending patient requests matching {donorProfile.blood_group} right now. You will see new alerts here automatically.
          </div>
        ) : (
          visibleAlerts.map((alert) => (
            <section
              key={alert.id}
              className="w-full bg-surface-container-lowest rounded-xl shadow-md p-4 md:p-space-lg flex flex-col gap-space-md border-2 border-outline-variant"
            >
              <div className="flex flex-wrap items-center justify-between gap-space-sm">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 bg-primary-container text-on-primary rounded-lg font-label-md text-label-md font-extrabold">
                    {alert.urgency_level === 'critical_2h'
                      ? 'CRITICAL (< 2h)'
                      : alert.urgency_level === 'urgent_6h'
                      ? 'URGENT (< 6h)'
                      : 'SCHEDULED'}
                  </span>
                  <span className="font-label-lg text-label-lg text-on-surface font-extrabold">
                    {alert.request_code}
                  </span>
                </div>
                <span className="px-space-sm py-1 rounded-lg bg-primary-fixed text-on-primary-fixed border border-primary font-label-lg text-label-lg font-extrabold">
                  {alert.blood_group} • {alert.component.toUpperCase()} • {alert.units_required} Unit{alert.units_required > 1 ? 's' : ''}
                </span>
              </div>

              <div className="bg-surface-container-low p-space-md rounded-xl flex flex-col gap-1 border-2 border-outline-variant">
                <span className="font-title-lg text-title-lg text-on-surface font-extrabold">
                  Patient: {alert.patient_name || 'Emergency Patient'}
                </span>
                <span className="font-body-lg text-body-lg text-on-surface font-bold">
                  Hospital: {alert.hospital_name}
                </span>
                <span className="font-body-md text-body-md text-on-surface-variant font-medium">
                  Location: {alert.hospital_address}
                </span>
              </div>

              <div className="flex flex-col md:flex-row gap-3">
                <button
                  type="button"
                  disabled={confirmingAlertId === alert.id}
                  onClick={() => handleConfirmDonation(alert)}
                  className="h-[54px] w-full md:w-auto md:flex-1 px-4 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl flex items-center justify-center gap-2 font-title-md text-title-md border-2 border-emerald-900 font-extrabold cursor-pointer transition-colors shadow-sm disabled:opacity-60 text-center"
                >
                  {confirmingAlertId === alert.id && (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                  )}
                  <span>
                    {confirmingAlertId === alert.id
                      ? 'CONFIRMING DONATION...'
                      : 'YES, CONFIRM & DONATE (Share My Number) ✓'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSkippedAlertIds((prev) => [...prev, alert.id])}
                  className="h-[54px] px-6 bg-surface-container-lowest text-on-surface hover:bg-surface-container-low rounded-xl border-2 border-slate-400 font-title-md text-title-md font-bold cursor-pointer transition-colors"
                >
                  SKIP / NOT AVAILABLE
                </button>
              </div>
            </section>
          ))
        )}

        {/* 12-Column Bento Grid: NBTC Cooldown Tracker & Deferral Self-Reporting */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter mt-space-md">
          {/* NBTC Cooldown Tracker (col-span-6) */}
          <section className="md:col-span-6 bg-surface-container-lowest p-4 md:p-space-lg rounded-xl border-2 border-outline-variant flex flex-col gap-space-md shadow-sm">
            <div className="flex items-center justify-between border-b-2 border-outline-variant pb-space-sm">
              <span className="font-label-md text-label-md text-on-surface-variant uppercase font-bold">
                NBTC Protocol Tracker
              </span>
              <span
                className={`px-space-sm py-0.5 rounded-full font-label-md text-label-md font-bold ${
                  isInCooldown
                    ? 'bg-tertiary-fixed text-on-tertiary-fixed border border-tertiary'
                    : 'bg-secondary-container text-on-secondary-fixed border border-secondary'
                }`}
              >
                {isInCooldown ? 'IN COOLDOWN' : 'ELIGIBLE'}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <h3 className="font-headline-sm text-headline-sm text-on-surface font-extrabold">
                Donation Eligibility Status
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant font-medium">
                NBTC mandates {requiredCooldownDays} days recovery for{' '}
                {donorProfile.gender === 'female' ? 'female' : 'male'} whole blood donors.
              </p>
            </div>

            <div className="bg-surface-container-low p-space-md rounded-xl flex flex-col gap-space-sm border-2 border-outline-variant">
              <div className="flex items-center justify-between">
                <span className="font-label-md text-label-md text-on-surface-variant font-bold">Last Donation Date</span>
                <span className="font-title-md text-title-md text-on-surface font-extrabold tabular-nums">
                  {donorProfile.last_donation_date || 'Never donated before'}
                </span>
              </div>
              <div className="w-full bg-surface-container-high h-4 rounded-full overflow-hidden border border-outline-variant">
                <div
                  className={`h-full rounded-full ${isInCooldown ? 'bg-tertiary' : 'bg-secondary'}`}
                  style={{ width: `${cooldownProgressPct}%` }}
                ></div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className={`font-bold ${isInCooldown ? 'text-tertiary' : 'text-secondary'}`}>
                  {donorProfile.last_donation_date
                    ? `${daysSinceDonation} Days Since Donation`
                    : 'Eligible Immediately'}
                </span>
                <span className="font-bold text-on-surface">
                  Cooldown Rule: {requiredCooldownDays} Days
                </span>
              </div>
            </div>
          </section>

          {/* Self-Reporting Deferral (col-span-6) */}
          <section className="md:col-span-6 bg-surface-container-lowest p-4 md:p-space-lg rounded-xl border-2 border-outline-variant flex flex-col gap-space-md shadow-sm">
            <div className="flex items-center justify-between border-b-2 border-outline-variant pb-space-sm">
              <span className="font-label-md text-label-md text-on-surface-variant uppercase font-bold">
                Medical Self-Screening
              </span>
              <span className="font-label-md text-label-md text-primary font-bold">Voluntary Deferral</span>
            </div>

            <div className="flex flex-col gap-1">
              <h3 className="font-headline-sm text-headline-sm text-on-surface font-extrabold">
                Report Temporary Deferral
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant font-medium">
                Had a dental procedure, tattoo, or fever recently? Toggle to pause emergency alerts automatically.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {deferralOptions.map((opt) => {
                const isSelected =
                  donorProfile.temporary_deferral && donorProfile.deferral_reason === opt.key
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleToggleDeferral(opt.key)}
                    className={`min-h-[48px] p-3 rounded-lg border-2 text-left text-sm font-bold transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-tertiary bg-tertiary-fixed text-on-tertiary-fixed'
                        : 'border-outline-variant bg-surface-container-low text-on-surface hover:bg-surface-container-high'
                    }`}
                  >
                    {isSelected ? `✓ Paused: ${opt.label}` : opt.label}
                  </button>
                )
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

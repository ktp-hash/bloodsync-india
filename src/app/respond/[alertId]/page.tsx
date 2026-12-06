'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase/client'
import type { Database } from '@/types/database.types'

type BloodGroupEnum = Database['public']['Enums']['blood_group']

interface AlertRequestRow {
  id: string
  request_code: string
  hospital_name: string
  hospital_address: string
  blood_group: BloodGroupEnum
  units_required: number
  status: string
  accepted_centre_id: string | null
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default function DonorRespondPage({ params }: { params: { alertId: string } }) {
  const alertKey = decodeURIComponent(params.alertId || '')

  const [requestDetails, setRequestDetails] = useState<AlertRequestRow | null>(null)
  const [donorUid, setDonorUid] = useState<string | null>(null)
  const [donorIsAvailable, setDonorIsAvailable] = useState<boolean>(true)
  const [donorGender, setDonorGender] = useState<string | null>(null)
  const [donorCooldownBlocked, setDonorCooldownBlocked] = useState(false)
  const [hasConfirmed, setHasConfirmed] = useState(false)
  const [hasDeclined, setHasDeclined] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [secondsRemaining, setSecondsRemaining] = useState(282)
  const [isLoading, setIsLoading] = useState(true)

  const loadData = useCallback(async () => {
    setIsLoading(true)
    try {
      // 1. Check donor auth & NBTC cooldown
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (user) {
        const { data: dp } = await supabase
          .from('donor_profiles')
          .select('gender, is_available, last_donation_date, temporary_deferral')
          .eq('user_id', user.id)
          .maybeSingle()

        if (dp) {
          setDonorUid(user.id)
          setDonorIsAvailable(dp.is_available)
          setDonorGender(dp.gender)
          const requiredDays = dp.gender === 'female' ? 120 : 90
          let inCooldown = dp.temporary_deferral === true
          if (dp.last_donation_date) {
            const diffDays = Math.floor(
              (Date.now() - new Date(dp.last_donation_date).getTime()) / (1000 * 60 * 60 * 24)
            )
            if (diffDays < requiredDays) inCooldown = true
          }
          setDonorCooldownBlocked(inCooldown)
        }
      }

      // 2. Fetch request details
      let q = supabase
        .from('emergency_requests')
        .select('id, request_code, hospital_name, hospital_address, blood_group, units_required, status, accepted_centre_id')

      if (UUID_REGEX.test(alertKey)) {
        q = q.eq('id', alertKey)
      } else {
        q = q.eq('request_code', alertKey)
      }

      const { data: reqData } = await q.maybeSingle()
      if (reqData) {
        setRequestDetails(reqData as AlertRequestRow)
        if (reqData.status === 'accepted') {
          setHasConfirmed(true)
        }
      }
    } catch {
      // Keep current state
    } finally {
      setIsLoading(false)
    }
  }, [alertKey])

  useEffect(() => {
    loadData()
    const timer = setInterval(() => {
      setSecondsRemaining((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [loadData])

  const handleConfirm = async () => {
    if (!requestDetails || donorCooldownBlocked) return
    setErrorMsg(null)

    if (!donorUid) {
      setErrorMsg('Please sign in via +91 Mobile OTP on the Voluntary Donor Portal first.')
      return
    }

    const { error } = await supabase
      .from('emergency_requests')
      .update({
        status: 'accepted',
        accepted_donor_id: donorUid,
      })
      .eq('id', requestDetails.id)

    if (error) {
      setErrorMsg(error.message)
      return
    }

    setHasConfirmed(true)
    setHasDeclined(false)
  }

  const formatTimer = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0')
    const s = String(sec % 60).padStart(2, '0')
    return `${m}:${s}`
  }

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-space-xl">
        <div className="p-10 text-center bg-surface-container-lowest border-2 border-outline-variant rounded-xl font-bold">
          Loading alert details...
        </div>
      </div>
    )
  }

  if (!requestDetails) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-space-xl">
        <div className="p-10 text-center bg-surface-container-lowest border-2 border-outline-variant rounded-xl flex flex-col items-center gap-4">
          <h1 className="font-headline-md text-headline-md font-extrabold">Alert Not Found</h1>
          <p className="font-body-lg text-body-lg text-on-surface-variant">
            This request alert may have expired or already been fulfilled.
          </p>
          <div className="flex flex-wrap gap-3 justify-center">
            <Link
              href="/"
              className="h-[54px] px-6 bg-surface-container-low text-on-surface rounded-xl font-bold flex items-center justify-center border-2 border-outline-variant hover:bg-surface-container-high"
            >
              ← Back to Blood Search
            </Link>
            <Link
              href="/donor"
              className="h-[54px] px-6 bg-primary-container text-on-primary rounded-xl font-bold flex items-center justify-center border-2 border-primary hover:bg-primary"
            >
              Go to Donor Portal
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (requestDetails.accepted_centre_id !== null) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-space-xl">
        <div className="p-8 bg-surface-container-lowest border-2 border-outline-variant rounded-xl text-center flex flex-col items-center gap-4">
          <h1 className="font-headline-sm text-headline-sm font-extrabold">
            Hospital Blood Bank Reservation
          </h1>
          <p className="font-body-lg text-body-lg text-on-surface-variant">
            This request is handled directly by a licensed Blood Centre. Voluntary donor action is not needed.
          </p>
          <div className="flex flex-wrap gap-3 justify-center">
            <Link
              href="/"
              className="h-12 px-6 bg-surface-container-low text-on-surface border-2 border-outline-variant rounded-xl font-bold flex items-center justify-center"
            >
              ← Back to Blood Search
            </Link>
            <Link
              href="/donor"
              className="h-12 px-6 bg-secondary text-on-secondary rounded-xl font-bold flex items-center justify-center"
            >
              Open Donor Portal
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto px-3 md:px-6 py-4 md:py-space-lg">
      <div className="flex flex-col w-full gap-space-lg">
        {/* Back Navigation + Donor Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="h-12 w-full md:w-auto px-5 bg-surface-container-lowest hover:bg-surface-container-low text-on-surface border-2 border-outline-variant rounded-xl font-title-md text-title-md font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <span>← Back to Blood Search</span>
          </Link>
          {donorUid && (
            <span
              className={`px-4 py-2 rounded-xl border-2 font-label-md text-label-md font-extrabold ${
                donorCooldownBlocked
                  ? 'bg-tertiary-fixed text-on-tertiary-fixed border-tertiary'
                  : donorIsAvailable
                  ? 'bg-secondary-container text-on-secondary-fixed border-secondary'
                  : 'bg-surface-container-high text-on-surface border-outline-variant'
              }`}
            >
              {donorCooldownBlocked
                ? `UNAVAILABLE • ${donorGender === 'female' ? '120-Day' : '90-Day'} NBTC Cooldown Active`
                : donorIsAvailable
                ? `AVAILABLE TO DONATE • Eligible (${donorGender === 'female' ? '120-Day' : '90-Day'} NBTC Rule)`
                : 'STATUS: UNAVAILABLE'}
            </span>
          )}
        </div>
        {/* Header with Countdown */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-space-md">
          <div className="flex flex-col gap-space-xs">
            <div className="flex items-center gap-space-xs">
              <span className="px-space-sm py-1 rounded-full bg-error-container text-on-error-container font-label-md text-label-md uppercase tracking-wider font-bold">
                Voluntary Donor Alert (TRAI DLT Verified)
              </span>
              <span className="font-label-md text-label-md text-on-surface-variant tabular-nums font-bold">
                {requestDetails.request_code}
              </span>
            </div>
            <h1 className="font-headline-md text-headline-md text-on-surface font-extrabold">
              Urgent Blood Needed Near You
            </h1>
          </div>
          <div className="flex items-center gap-space-md bg-surface-container-low px-space-md py-space-sm rounded-xl border-2 border-outline-variant">
            <div className="flex flex-col">
              <span className="font-label-md text-label-md text-on-surface-variant font-bold">Response Window</span>
              <span className="font-title-lg text-title-lg text-primary tabular-nums font-extrabold">
                {formatTimer(secondsRemaining)}
              </span>
            </div>
            <span className="material-symbols-outlined text-error text-[28px]">timer</span>
          </div>
        </div>

        <section className="w-full bg-surface-container-lowest rounded-xl shadow-md p-4 md:p-space-lg flex flex-col gap-space-md border-2 border-outline-variant">
          <div className="bg-error-container text-on-error-container p-space-md rounded-xl flex items-center gap-space-sm border-2 border-error">
            <span className="material-symbols-outlined text-[28px] shrink-0">emergency</span>
            <span className="font-title-lg text-title-lg tracking-tight font-extrabold">
              {requestDetails.blood_group} BLOOD NEEDED ({requestDetails.units_required} Units)
            </span>
          </div>

          <div className="bg-surface-container-low p-space-md rounded-xl flex flex-col gap-2 border-2 border-outline-variant">
            <div className="flex items-center justify-between">
              <span className="font-headline-sm text-headline-sm text-on-surface font-extrabold">
                {requestDetails.hospital_name}
              </span>
              <span className="px-3 py-1 rounded-lg bg-primary text-on-primary font-label-md text-label-md font-bold">
                Nearby Request
              </span>
            </div>
            <span className="font-body-lg text-body-lg text-on-surface-variant font-medium">
              {requestDetails.hospital_address}
            </span>
          </div>

          {!donorUid && !hasConfirmed && (
            <div className="bg-surface-container-low p-5 rounded-xl border-2 border-outline-variant flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <span className="font-title-md text-title-md font-bold text-on-surface">
                  Voluntary Donor Sign-In Required
                </span>
                <span className="font-body-md text-body-md text-on-surface-variant">
                  Verify your +91 mobile number before confirming donation.
                </span>
              </div>
              <Link
                href="/donor/login"
                className="h-12 px-5 bg-secondary hover:bg-on-secondary-fixed-variant text-on-secondary rounded-xl font-bold flex items-center justify-center border-2 border-secondary transition-colors"
              >
                Sign In with +91 OTP →
              </Link>
            </div>
          )}

          {donorCooldownBlocked && (
            <div className="p-4 bg-tertiary-fixed border-2 border-tertiary text-on-tertiary-fixed rounded-xl font-bold">
              NBTC Cooldown or Deferral Active: You cannot accept emergency donation requests right now.
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="p-4 bg-error-container text-on-error-container border-2 border-error rounded-xl font-bold">
              {errorMsg}
            </div>
          )}

          {hasConfirmed && (
            <div className="bg-secondary-container text-on-secondary-fixed p-space-md rounded-xl flex items-center gap-space-sm border-2 border-secondary">
              <span className="material-symbols-outlined text-secondary">check_circle</span>
              <span className="font-body-lg text-body-lg font-bold">
                Thank you! Your acceptance is confirmed and your contact number has been securely unlocked for {requestDetails.hospital_name}.
              </span>
            </div>
          )}

          {hasDeclined && (
            <div className="bg-surface-container-high text-on-surface p-space-md rounded-xl flex items-center gap-space-sm border-2 border-outline-variant">
              <span className="material-symbols-outlined">info</span>
              <span className="font-body-md text-body-md font-medium">
                Marked unavailable for this alert. Next nearest eligible donor has been notified.
              </span>
            </div>
          )}

          <div className="flex flex-col md:flex-row gap-3 pt-space-xs">
            <button
              type="button"
              disabled={hasConfirmed || donorCooldownBlocked}
              onClick={handleConfirm}
              className={`h-[54px] w-full md:w-auto md:flex-1 px-4 rounded-xl flex items-center justify-center gap-space-xs font-title-md text-title-md transition-colors shadow-sm cursor-pointer border-2 font-extrabold disabled:opacity-60 disabled:cursor-not-allowed ${
                hasConfirmed
                  ? 'bg-secondary-container text-on-secondary-fixed border-secondary'
                  : 'bg-primary-container text-on-primary hover:bg-primary border-primary'
              }`}
            >
              <span className="material-symbols-outlined">
                {hasConfirmed ? 'check_circle' : 'volunteer_activism'}
              </span>
              <span>
                {hasConfirmed
                  ? '✓ CONFIRMED: PATIENT ATTENDANT NOTIFIED'
                  : 'YES, CONFIRM & DONATE'}
              </span>
            </button>
            {!hasConfirmed && (
              <Link
                href="/"
                className="h-[54px] px-6 rounded-xl flex items-center justify-center gap-space-xs font-label-lg text-label-lg bg-surface-container-low text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer border-2 border-outline-variant font-bold"
              >
                <span>Skip / Back to Search</span>
              </Link>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

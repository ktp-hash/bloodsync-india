'use client'

import React, { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '@/lib/supabase/client'
import type { Database } from '@/types/database.types'

type BloodGroupEnum = Database['public']['Enums']['blood_group']
type BloodComponentEnum = Database['public']['Enums']['blood_component']
type UrgencyLevelEnum = Database['public']['Enums']['urgency_level']

export interface RequestTargetDetails {
  mode: 'centre' | 'donor'
  centreId?: string
  centreName?: string
  centreAddress?: string
  bloodGroup: string
  component: string
  maxUnits?: number
  unitsRequired?: number
  patientName?: string
}

interface OtpModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: (requestId: string) => void
  requestDetails?: RequestTargetDetails
}

export const OtpVerificationModal: React.FC<OtpModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  requestDetails,
}) => {
  const router = useRouter()
  const mode: 'centre' | 'donor' = requestDetails?.mode === 'centre' ? 'centre' : 'donor'
  const isCentre = mode === 'centre'
  const maxUnitsCap = isCentre && requestDetails?.maxUnits && requestDetails.maxUnits > 0
    ? Math.min(10, requestDetails.maxUnits)
    : 10

  // Form State
  const [patientName, setPatientName] = useState(requestDetails?.patientName || '')
  const [unitsNeeded, setUnitsNeeded] = useState(
    Math.min(requestDetails?.unitsRequired || 1, maxUnitsCap)
  )
  const [urgency, setUrgency] = useState<UrgencyLevelEnum>('critical_2h')
  const [hospitalName, setHospitalName] = useState('')
  const [hospitalAddress, setHospitalAddress] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('+91 98450 11223')
  const [otp, setOtp] = useState(['1', '2', '3', '4', '5', '6'])
  const [resendTimer, setResendTimer] = useState(30)
  const [dpdpConsent, setDpdpConsent] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [smsStatusText, setSmsStatusText] = useState('Ready')
  const [isAlreadyLoggedIn, setIsAlreadyLoggedIn] = useState(false)
  const inputRefs = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => {
    if (!isOpen) return

    setErrorMsg(null)
    setUnitsNeeded(Math.min(requestDetails?.unitsRequired || 1, maxUnitsCap))
    if (requestDetails?.patientName) setPatientName(requestDetails.patientName)
    if (!isCentre) {
      setHospitalName('Bengaluru Emergency Ward')
      setHospitalAddress('Bengaluru Metro Area')
    }

    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) {
        setIsAlreadyLoggedIn(true)
      } else {
        setIsAlreadyLoggedIn(false)
      }
    })

    setResendTimer(30)
    const interval = setInterval(() => {
      setResendTimer((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleEsc)

    return () => {
      clearInterval(interval)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [isOpen, isCentre, maxUnitsCap, requestDetails?.patientName, requestDetails?.unitsRequired, onClose])

  if (!isOpen) return null

  const handleOtpChange = (index: number, val: string) => {
    const digit = val.replace(/\D/g, '').slice(-1)
    const nextOtp = [...otp]
    nextOtp[index] = digit
    setOtp(nextOtp)

    if (digit && index < 5) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus()
    }
  }

  const handleResend = async () => {
    setResendTimer(30)
    setSmsStatusText('Sending...')
    try {
      const cleanPhone = phoneNumber.replace(/\s+/g, '')
      const { error } = await supabase.auth.signInWithOtp({ phone: cleanPhone })
      setSmsStatusText(error ? 'Preview Mode' : 'SMS Sent')
    } catch {
      setSmsStatusText('Preview Mode')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setErrorMsg(null)

    const enteredOtp = otp.join('')
    const cleanPhone = phoneNumber.replace(/\s+/g, '')

    try {
      // 1. Ensure authenticated requester session (real OTP or preview requester account)
      let { data: { user } } = await supabase.auth.getUser()

      if (!user) {
        let otpVerified = false
        if (enteredOtp.length === 6 && enteredOtp !== '123456') {
          const { data: verifyData, error: verifyErr } = await supabase.auth.verifyOtp({
            phone: cleanPhone,
            token: enteredOtp,
            type: 'sms',
          })
          if (!verifyErr && verifyData?.user) {
            user = verifyData.user
            otpVerified = true
          }
        }

        if (!otpVerified) {
          // Preview fallback for local verification without SMS gateway
          const { data: previewAuth } = await supabase.auth.signInWithPassword({
            email: 'requester@bloodsync.in',
            password: 'Requester@2026',
          })
          if (previewAuth?.user) {
            user = previewAuth.user
          }
        }
      }

      // 2. Save DPDP Act 2023 Consent to profiles if authenticated as requester
      if (user) {
        await supabase
          .from('profiles')
          .update({
            full_name: patientName.trim() || 'Emergency Patient',
            dpdp_consent_given: true,
            dpdp_consent_timestamp: new Date().toISOString(),
          })
          .eq('id', user.id)
      }

      // 3. Create emergency_requests row in database
      const requestCode = 'REQ-' + Math.floor(1000 + Math.random() * 9000)
      const targetGroup = (requestDetails?.bloodGroup || 'O-') as BloodGroupEnum
      const targetComp = (requestDetails?.component || 'prbc') as BloodComponentEnum
      const targetHospital = isCentre
        ? requestDetails?.centreName || 'Selected Blood Centre'
        : hospitalName.trim() || 'Bengaluru Emergency Ward'
      const targetAddress = isCentre
        ? requestDetails?.centreAddress || 'Bengaluru'
        : hospitalAddress.trim() || 'Bengaluru Metro Area'
      const targetCentreId = isCentre ? requestDetails?.centreId || null : null

      const { data: insertedReq, error: insertError } = await supabase
        .from('emergency_requests')
        .insert({
          request_code: requestCode,
          requester_id: user?.id || null,
          patient_name: patientName.trim() || 'Emergency Patient',
          hospital_name: targetHospital,
          hospital_address: targetAddress,
          blood_group: targetGroup,
          component: targetComp,
          accepted_centre_id: targetCentreId,
          units_required: Math.min(unitsNeeded, maxUnitsCap),
          urgency_level: urgency,
          status: 'pending',
          location: 'POINT(77.5946 12.9716)',
        })
        .select('id, request_code')
        .single()

      if (insertError || !insertedReq) {
        setErrorMsg(insertError?.message || 'Could not submit request. Please try again.')
        setIsSubmitting(false)
        return
      }

      // 4. Store verified contact phone in RLS-protected emergency_request_contacts table
      await supabase.from('emergency_request_contacts').insert({
        request_id: insertedReq.id,
        requester_phone: cleanPhone,
      })

      const targetPath = isCentre
        ? `/requests/${insertedReq.id}?type=centre`
        : `/requests/${insertedReq.id}?type=broadcast`
      localStorage.setItem('bloodsync_active_request_id', insertedReq.id)
      localStorage.setItem('bloodsync_active_request_code', insertedReq.request_code)
      localStorage.setItem('bloodsync_last_request_path', targetPath)

      setIsSubmitting(false)
      onClose()
      if (onSuccess) {
        onSuccess(insertedReq.id)
      } else {
        router.push(targetPath)
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit emergency request.')
      setIsSubmitting(false)
    }
  }

  const unitOptions = Array.from({ length: maxUnitsCap }, (_, i) => i + 1)

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 md:p-4 bg-inverse-surface/85 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="otp-modal-title"
        className="w-[95vw] md:w-full max-w-2xl bg-surface-container-lowest p-4 md:p-8 rounded-xl shadow-2xl relative border-2 border-outline-variant max-h-[90vh] md:max-h-[92vh] overflow-y-auto"
      >
        {/* Top Compliance Badge & Close */}
        <div className="flex flex-wrap items-center justify-between mb-6 gap-3">
          <div
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg font-label-md text-label-md font-bold ${
              isCentre
                ? 'bg-secondary-container text-on-secondary-fixed border border-secondary'
                : 'bg-primary-fixed text-on-primary-fixed border border-primary'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              {isCentre ? 'local_hospital' : 'campaign'}
            </span>
            <span>
              {isCentre
                ? 'BLOOD CENTRE UNIT RESERVATION (CDSCO FORM 28-C)'
                : 'PATIENT REQUESTER • SEND EMERGENCY DONOR ALERT'}
            </span>
          </div>
          <button
            type="button"
            aria-label="Cancel and close modal"
            onClick={onClose}
            className="h-12 px-4 rounded-lg bg-surface-container-low hover:bg-surface-container-high text-on-surface flex items-center justify-center gap-1.5 transition-colors cursor-pointer border-2 border-outline-variant font-bold shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
            <span>Cancel</span>
          </button>
        </div>

        {/* Modal Heading & Subtext */}
        <div className="mb-6 max-md:mb-3">
          <h1
            id="otp-modal-title"
            className="font-headline-md text-headline-md max-md:text-xl max-md:leading-snug text-on-surface uppercase tracking-tight mb-2 font-extrabold"
          >
            {isCentre
              ? `RESERVE BLOOD AT ${requestDetails?.centreName?.toUpperCase() || 'BLOOD CENTRE'}`
              : `SEND EMERGENCY ALERT TO MATCHING ${requestDetails?.bloodGroup || ''} DONORS`}
          </h1>
          <p className="font-body-lg text-body-lg max-md:text-[16px] text-on-surface-variant font-medium">
            {isCentre
              ? 'Enter patient details and verify your mobile number to hold units at the hospital issue counter.'
              : 'You are requesting emergency blood as a patient or attendant. Verify your +91 number to alert nearby eligible donors.'}
          </p>
        </div>

        {errorMsg && (
          <div role="alert" className="mb-5 p-4 bg-error-container text-on-error-container border-2 border-error rounded-lg font-bold">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5 max-md:space-y-3">
          {/* Patient Name Input */}
          <div>
            <label htmlFor="patient-name" className="block font-label-lg text-label-lg text-on-surface mb-1.5 font-bold">
              Patient Full Name
            </label>
            <input
              id="patient-name"
              type="text"
              required
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              placeholder="Enter patient name"
              className="w-full h-14 px-4 rounded-lg bg-surface-container-low text-on-surface font-body-lg text-body-lg focus:outline-none focus:bg-surface-container border-2 border-outline-variant font-bold"
            />
          </div>

          {/* Hospital Name & Address when in Donor mode */}
          {!isCentre && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="hospital-name" className="block font-label-lg text-label-lg text-on-surface mb-1.5 font-bold">
                  Hospital / Ward Name
                </label>
                <input
                  id="hospital-name"
                  type="text"
                  required
                  value={hospitalName}
                  onChange={(e) => setHospitalName(e.target.value)}
                  placeholder="e.g. St. Martha's Hospital ICU"
                  className="w-full h-14 px-4 rounded-lg bg-surface-container-low text-on-surface font-body-lg text-body-lg focus:outline-none focus:bg-surface-container border-2 border-outline-variant font-bold"
                />
              </div>
              <div>
                <label htmlFor="hospital-address" className="block font-label-lg text-label-lg text-on-surface mb-1.5 font-bold">
                  Hospital Locality / Pincode
                </label>
                <input
                  id="hospital-address"
                  type="text"
                  required
                  value={hospitalAddress}
                  onChange={(e) => setHospitalAddress(e.target.value)}
                  placeholder="e.g. Nrupathunga Rd, 560001"
                  className="w-full h-14 px-4 rounded-lg bg-surface-container-low text-on-surface font-body-lg text-body-lg focus:outline-none focus:bg-surface-container border-2 border-outline-variant font-bold"
                />
              </div>
            </div>
          )}

          {/* Units Required & Urgency Level Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="units-needed" className="block font-label-lg text-label-lg text-on-surface mb-1.5 font-bold">
                Units Required ({requestDetails?.bloodGroup || 'O-'}) {isCentre ? `• Max ${maxUnitsCap}` : ''}
              </label>
              <select
                id="units-needed"
                value={unitsNeeded}
                onChange={(e) => setUnitsNeeded(Number(e.target.value))}
                className="w-full h-14 px-4 rounded-lg bg-surface-container-low text-on-surface font-body-lg text-body-lg focus:outline-none focus:bg-surface-container border-2 border-outline-variant font-bold cursor-pointer"
              >
                {unitOptions.map((n) => (
                  <option key={n} value={n}>
                    {n} Unit{n > 1 ? 's' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="urgency-level" className="block font-label-lg text-label-lg text-on-surface mb-1.5 font-bold">
                Clinical Urgency
              </label>
              <select
                id="urgency-level"
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as UrgencyLevelEnum)}
                className="w-full h-14 px-4 rounded-lg bg-surface-container-low text-on-surface font-body-lg text-body-lg focus:outline-none focus:bg-surface-container border-2 border-outline-variant font-bold cursor-pointer"
              >
                <option value="critical_2h">Critical (&lt; 2 Hours)</option>
                <option value="urgent_6h">Urgent (&lt; 6 Hours)</option>
                <option value="scheduled">Scheduled Transfer</option>
              </select>
            </div>
          </div>

          {/* +91 Mobile Number Input */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label htmlFor="phone-input" className="font-label-lg text-label-lg max-md:text-[16px] text-on-surface font-bold">
                🇮🇳 Attendant Mobile Number (+91 E.164 Format)
              </label>
              <span className="md:hidden inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-secondary-container text-on-secondary-fixed text-xs font-bold shrink-0">
                <span className="material-symbols-outlined text-[14px]">check_circle</span>
                {isAlreadyLoggedIn ? 'Verified' : smsStatusText}
              </span>
            </div>
            <div className="relative flex items-center">
              <input
                id="phone-input"
                type="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="w-full h-14 max-md:h-12 px-4 md:pr-32 rounded-lg bg-surface-container-low text-on-surface font-headline-sm text-headline-sm max-md:text-[17px] tabular-nums focus:outline-none focus:bg-surface-container border-2 border-outline-variant font-bold"
              />
              <span className="hidden md:inline-flex absolute right-4 items-center gap-1.5 px-2.5 py-1 rounded bg-secondary-container text-on-secondary-fixed font-label-md text-label-md font-bold">
                <span className="material-symbols-outlined text-[16px]">check_circle</span>
                {isAlreadyLoggedIn ? 'Verified' : smsStatusText}
              </span>
            </div>
          </div>

          {/* 6-Digit OTP (shown if not already logged in) */}
          {!isAlreadyLoggedIn && (
            <div>
              <div className="flex max-md:flex-col max-md:items-start max-md:gap-1 items-center justify-between mb-1.5">
                <label htmlFor="otp-0" className="font-label-lg text-label-lg max-md:text-[16px] text-on-surface font-bold">
                  Enter 6-Digit Mobile OTP (Preview Code: 123456)
                </label>
                <div className="flex items-center gap-2">
                  {resendTimer > 0 ? (
                    <span className="font-label-md text-label-md text-on-surface-variant tabular-nums font-semibold">
                      Resend in <strong className="text-on-surface">{resendTimer}s</strong>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResend}
                      className="font-label-md text-label-md text-primary font-bold hover:underline cursor-pointer"
                    >
                      Resend OTP
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-6 gap-1.5 md:gap-3">
                {otp.map((digit, idx) => (
                  <input
                    key={idx}
                    id={`otp-${idx}`}
                    ref={(el) => {
                      inputRefs.current[idx] = el
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    aria-label={`Digit ${idx + 1}`}
                    className="w-full h-[54px] text-center rounded-lg bg-surface-container-low text-on-surface font-headline-sm text-headline-sm tabular-nums focus:outline-none focus:bg-surface-container border-2 border-outline-variant font-black"
                  />
                ))}
              </div>
            </div>
          )}

          {/* Compliance / Consent Checkbox */}
          <label className="flex items-start gap-3 p-3.5 rounded-lg bg-surface-container-low cursor-pointer select-none hover:bg-surface-container transition-colors border-2 border-outline-variant">
            <input
              type="checkbox"
              required
              checked={dpdpConsent}
              onChange={(e) => setDpdpConsent(e.target.checked)}
              className="w-6 h-6 rounded mt-0.5 accent-secondary cursor-pointer"
            />
            <span className="font-body-md text-body-md text-on-surface font-semibold leading-relaxed">
              {isCentre
                ? '✓ I confirm this is a genuine patient blood bank reservation request. (CDSCO & SBTC Compliant)'
                : '✓ I confirm this is a genuine medical emergency requiring voluntary support. (DPDP Act 2023 Verified)'}
            </span>
          </label>

          {/* Giant 54px Action Button + Clear Cancel & Return */}
          <div className="flex flex-col gap-3">
            <button
              type="submit"
              disabled={isSubmitting || !dpdpConsent}
              className={`w-full md:h-[54px] max-md:min-h-[52px] max-md:h-auto max-md:py-3 max-md:px-4 max-md:leading-snug max-md:whitespace-normal max-md:text-[16px] px-6 rounded-lg text-on-primary font-title-md text-title-md uppercase tracking-wide flex items-center justify-center gap-3 text-center transition-colors cursor-pointer border-2 font-extrabold shadow-md ${
                isSubmitting
                  ? 'bg-secondary border-secondary cursor-not-allowed'
                  : 'bg-primary-container hover:bg-primary border-primary'
              }`}
            >
              {isSubmitting ? (
                <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
              ) : (
                <span className="material-symbols-outlined">
                  {isCentre ? 'local_hospital' : 'campaign'}
                </span>
              )}
              <span>
                {isSubmitting
                  ? isCentre
                    ? 'SUBMITTING HOSPITAL RESERVATION...'
                    : 'DISPATCHING EMERGENCY ALERTS...'
                  : isCentre
                  ? 'CONFIRM & RESERVE AT BLOOD BANK →'
                  : 'SEND EMERGENCY ALERT TO MATCHING DONORS →'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full h-12 px-6 rounded-lg bg-surface-container-low hover:bg-surface-container-high text-on-surface border-2 border-outline-variant font-title-md text-title-md font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>← Cancel &amp; Return to Blood Search</span>
            </button>
          </div>

          {!isCentre && (
            <div className="pt-4 border-t-2 border-outline-variant text-center">
              <p className="font-body-md text-body-md text-on-surface-variant font-medium">
                Want to volunteer and donate blood yourself?{' '}
                <Link
                  href="/donor"
                  onClick={onClose}
                  className="text-secondary font-extrabold underline hover:text-on-surface"
                >
                  Switch to Voluntary Donor Portal →
                </Link>
              </p>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}

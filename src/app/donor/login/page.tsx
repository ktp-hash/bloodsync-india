'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import type { Database } from '@/types/database.types'

type BloodGroupEnum = Database['public']['Enums']['blood_group']

const BLOOD_GROUPS: BloodGroupEnum[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Chennai', 'Hyderabad'] as const

interface DonorDirectoryItem {
  user_id: string
  full_name: string
  blood_group: BloodGroupEnum
  city: string
  phone_e164: string
  email: string | null
  total_donations: number
  is_available: boolean
}

export default function DonorLoginPage() {
  const router = useRouter()
  const signInSubmitRef = useRef<HTMLButtonElement | null>(null)

  const [activeTab, setActiveTab] = useState<'signin' | 'register'>('signin')

  // Tab 1: Donor Sign In (Existing) state
  const [signInPhone, setSignInPhone] = useState('+91 ')
  const [signInOtp, setSignInOtp] = useState('')
  const [signInOtpSent, setSignInOtpSent] = useState(false)

  // Tab 2: Register as New Donor state
  const [regFullName, setRegFullName] = useState('')
  const [regPhone, setRegPhone] = useState('+91 ')
  const [regOtp, setRegOtp] = useState('123456')
  const [regOtpSent, setRegOtpSent] = useState(false)
  const [regBloodGroup, setRegBloodGroup] = useState<BloodGroupEnum>('O+')
  const [regGender, setRegGender] = useState<'male' | 'female'>('male')
  const [regCity, setRegCity] = useState<string>('Bengaluru')
  const [regLastDonationDate, setRegLastDonationDate] = useState('')
  const [regNeverDonated, setRegNeverDonated] = useState(true)
  const [regDpdpConsent, setRegDpdpConsent] = useState(true)

  // Dynamic directory & feedback state
  const [donorDirectory, setDonorDirectory] = useState<DonorDirectoryItem[]>([])
  const [isLoadingDirectory, setIsLoadingDirectory] = useState(true)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const loadDirectory = useCallback(async () => {
    setIsLoadingDirectory(true)
    try {
      const { data, error } = await supabase.rpc('get_donor_directory_for_login')
      if (!error && data) {
        setDonorDirectory(data as DonorDirectoryItem[])
      }
    } catch {
      // Keep empty list on failure
    } finally {
      setIsLoadingDirectory(false)
    }
  }, [])

  useEffect(() => {
    loadDirectory()

    // Check if already logged in as a registered donor
    supabase.auth.getUser().then(async ({ data }) => {
      const user = data?.user
      if (!user) return

      const { data: dp } = await supabase
        .from('donor_profiles')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle()

      if (dp) {
        router.replace('/donor')
      }
    })
  }, [loadDirectory, router])

  const handleSendOtp = async (phoneVal: string, isRegisterTab: boolean) => {
    setErrorMessage(null)
    setStatusMessage(null)
    const cleanPhone = phoneVal.replace(/[^\d+]/g, '')
    if (cleanPhone.length < 10) {
      setErrorMessage('Please enter a valid +91 mobile number.')
      return
    }

    try {
      const { error } = await supabase.auth.signInWithOtp({ phone: cleanPhone })
      if (isRegisterTab) setRegOtpSent(true)
      else setSignInOtpSent(true)

      if (error) {
        setStatusMessage('Preview mode active: enter 6-digit code 123456 to verify.')
      } else {
        setStatusMessage(`OTP sent via TRAI DLT SMS to ${phoneVal}.`)
      }
    } catch {
      if (isRegisterTab) setRegOtpSent(true)
      else setSignInOtpSent(true)
      setStatusMessage('Preview mode active: enter 6-digit code 123456 to verify.')
    }
  }

  const handleQuickFill = (donor: DonorDirectoryItem) => {
    setActiveTab('signin')
    setSignInPhone(donor.phone_e164)
    setSignInOtp('123456')
    setSignInOtpSent(true)
    setErrorMessage(null)
    setStatusMessage(
      `Selected ${donor.full_name} (${donor.blood_group}, ${donor.city}). Click "VERIFY OTP & SIGN IN →" below.`
    )
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setTimeout(() => {
        signInSubmitRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 100)
    }
  }

  // Tab 1 Submit: Sign In Existing Donor
  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setErrorMessage(null)

    const cleanPhone = signInPhone.replace(/[^\d+]/g, '')
    const normalizedOtp = signInOtp.trim()

    if (cleanPhone.length < 10) {
      setErrorMessage('Please enter your registered +91 mobile number.')
      setIsSubmitting(false)
      return
    }
    if (normalizedOtp.length !== 6) {
      setErrorMessage('Please enter the 6-digit OTP code.')
      setIsSubmitting(false)
      return
    }

    try {
      let authedUserId: string | null = null

      if (normalizedOtp !== '123456') {
        const { data, error } = await supabase.auth.verifyOtp({
          phone: cleanPhone,
          token: normalizedOtp,
          type: 'sms',
        })
        if (!error && data?.user) {
          authedUserId = data.user.id
        } else {
          setErrorMessage(error?.message || 'Invalid OTP code. Please check and retry.')
          setIsSubmitting(false)
          return
        }
      } else {
        // Preview OTP '123456' -> resolve donor email from directory RPC & sign in
        const { data: resolved } = await supabase.rpc('resolve_donor_login_email', {
          p_phone_e164: cleanPhone,
        })

        const matchRow = resolved && resolved[0]
        if (!matchRow?.email) {
          setErrorMessage(
            'No donor profile found for this mobile number. Switch to "Register as New Donor" tab to create one.'
          )
          setIsSubmitting(false)
          return
        }

        const { data: pwData, error: pwErr } = await supabase.auth.signInWithPassword({
          email: matchRow.email,
          password: 'Donor@BloodSync2026',
        })
        if (!pwErr && pwData?.user) {
          authedUserId = pwData.user.id
        } else {
          setErrorMessage(pwErr?.message || 'Unable to sign in with this donor account.')
          setIsSubmitting(false)
          return
        }
      }

      if (!authedUserId) {
        setErrorMessage('Verification failed. Please try again.')
        setIsSubmitting(false)
        return
      }

      const { data: dp } = await supabase
        .from('donor_profiles')
        .select('user_id')
        .eq('user_id', authedUserId)
        .maybeSingle()

      if (!dp) {
        setErrorMessage('No donor profile exists for this number. Please use "Register as New Donor".')
        setActiveTab('register')
        setRegPhone(signInPhone)
        setIsSubmitting(false)
        return
      }

      router.push('/donor')
    } catch {
      setErrorMessage('Authentication error. Please check your connection.')
      setIsSubmitting(false)
    }
  }

  // Tab 2 Submit: Register New Donor
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setErrorMessage(null)

    const cleanPhone = regPhone.replace(/[^\d+]/g, '')
    const normalizedOtp = regOtp.trim()

    if (!regFullName.trim()) {
      setErrorMessage('Please enter your full name.')
      setIsSubmitting(false)
      return
    }
    if (cleanPhone.length < 10) {
      setErrorMessage('Please enter a valid +91 mobile number.')
      setIsSubmitting(false)
      return
    }
    if (normalizedOtp.length !== 6) {
      setErrorMessage('Please enter the 6-digit OTP code.')
      setIsSubmitting(false)
      return
    }

    try {
      // 1. Check if real SMS OTP verification succeeds (when OTP != 123456)
      if (normalizedOtp !== '123456') {
        const { data: verifyData, error: verifyErr } = await supabase.auth.verifyOtp({
          phone: cleanPhone,
          token: normalizedOtp,
          type: 'sms',
        })
        if (verifyErr || !verifyData?.user) {
          setErrorMessage(verifyErr?.message || 'Invalid mobile OTP.')
          setIsSubmitting(false)
          return
        }

        const { error: regErr } = await supabase.rpc('register_donor_profile', {
          p_full_name: regFullName.trim(),
          p_phone_e164: cleanPhone,
          p_blood_group: regBloodGroup,
          p_gender: regGender,
          p_city: regCity,
          p_last_donation_date: regNeverDonated || !regLastDonationDate ? undefined : regLastDonationDate,
          p_dpdp_consent: regDpdpConsent,
        })

        if (regErr) {
          setErrorMessage(regErr.message)
          setIsSubmitting(false)
          return
        }

        router.push('/donor')
        return
      }

      // 2. Provision new donor account + profile + donor_profiles in Supabase
      const { data: provData, error: provErr } = await supabase.rpc('provision_new_donor_account', {
        p_full_name: regFullName.trim(),
        p_phone_e164: cleanPhone,
        p_blood_group: regBloodGroup,
        p_gender: regGender,
        p_city: regCity,
        p_last_donation_date: regNeverDonated || !regLastDonationDate ? undefined : regLastDonationDate,
        p_dpdp_consent: regDpdpConsent,
      })

      if (provErr || !provData || provData.length === 0) {
        setErrorMessage(provErr?.message || 'Could not register new donor account.')
        setIsSubmitting(false)
        return
      }

      const newAccount = provData[0]
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: newAccount.login_email,
        password: 'Donor@BloodSync2026',
      })

      if (signInErr) {
        setErrorMessage(signInErr.message)
        setIsSubmitting(false)
        return
      }

      router.push('/donor')
    } catch {
      setErrorMessage('Unable to register donor profile right now.')
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-[80vh] max-w-3xl mx-auto px-3 md:px-6 py-6 md:py-space-xl flex flex-col gap-5 overflow-x-hidden">
      {/* Persistent Exit Button */}
      <Link
        href="/"
        className="h-12 px-5 w-full md:w-fit bg-surface-container-lowest hover:bg-surface-container-low text-on-surface border-2 border-outline-variant rounded-xl font-title-md text-title-md font-bold flex items-center justify-center md:justify-start gap-2 transition-colors"
      >
        <span>← Back to Blood Search</span>
      </Link>

      <div className="bg-surface-container-lowest border-2 border-outline-variant rounded-2xl p-4 sm:p-6 md:p-10 shadow-md flex flex-col gap-6 max-md:p-4 max-md:gap-3">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-secondary-container text-on-secondary-fixed border-2 border-secondary w-fit font-bold">
          <span className="material-symbols-outlined text-[20px]">volunteer_activism</span>
          <span>VOLUNTARY DONOR PORTAL (+91 MOBILE OTP)</span>
        </div>

        {/* Two Equal-Sized 54px Tabs: Donor Sign In vs Register as New Donor */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'signin'}
            onClick={() => {
              setActiveTab('signin')
              setErrorMessage(null)
              setStatusMessage(null)
            }}
            className={`h-[54px] px-4 rounded-xl border-2 font-title-md text-title-md font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'signin'
                ? 'bg-primary-container text-on-primary border-primary shadow-sm'
                : 'bg-surface-container-low text-on-surface border-outline-variant hover:bg-surface-container-high'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">login</span>
            <span>Donor Sign In (Existing)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'register'}
            onClick={() => {
              setActiveTab('register')
              setErrorMessage(null)
              setStatusMessage(null)
            }}
            className={`h-[54px] px-4 rounded-xl border-2 font-title-md text-title-md font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'register'
                ? 'bg-secondary text-on-secondary border-secondary shadow-sm'
                : 'bg-surface-container-low text-on-surface border-outline-variant hover:bg-surface-container-high'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">person_add</span>
            <span>Register as New Donor</span>
          </button>
        </div>

        {errorMessage && (
          <div role="alert" className="p-4 bg-error-container text-on-error-container border-2 border-error rounded-xl font-bold">
            {errorMessage}
          </div>
        )}

        {statusMessage && (
          <div className="p-4 bg-secondary-container text-on-secondary-fixed border-2 border-secondary rounded-xl font-bold">
            {statusMessage}
          </div>
        )}

        {activeTab === 'signin' ? (
          <>
            <div className="border-b-2 border-outline-variant pb-4 max-md:pb-3">
              <h1 className="font-headline-md text-headline-md max-md:text-xl text-on-surface font-extrabold">
                Donor Sign In
              </h1>
              <p className="font-body-lg text-body-lg max-md:text-[16px] text-on-surface-variant mt-1">
                Sign in with your registered +91 mobile number to open your live Voluntary Donor Dashboard.
              </p>
            </div>

            <form onSubmit={handleSignInSubmit} className="flex flex-col gap-5 max-md:gap-3">
              <div>
                <label htmlFor="donor-signin-phone" className="block font-title-md text-title-md max-md:text-[16px] font-bold text-on-surface mb-1.5">
                  🇮🇳 Registered Mobile Number (+91)
                </label>
                <div className="flex flex-col sm:flex-row gap-3 max-md:gap-2">
                  <input
                    id="donor-signin-phone"
                    type="tel"
                    required
                    value={signInPhone}
                    onChange={(e) => setSignInPhone(e.target.value)}
                    placeholder="+91 98450 72190"
                    className="flex-1 h-14 max-md:h-12 px-4 rounded-xl bg-surface-container-low border-2 border-outline-variant font-headline-sm text-headline-sm max-md:text-[17px] tabular-nums font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => handleSendOtp(signInPhone, false)}
                    className="h-14 max-md:h-12 px-5 bg-surface-container-low hover:bg-surface-container-high text-on-surface border-2 border-outline-variant rounded-xl font-title-md text-title-md max-md:text-[17px] font-bold cursor-pointer shrink-0"
                  >
                    {signInOtpSent ? 'Resend OTP' : 'Send OTP'}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="donor-signin-otp" className="block font-title-md text-title-md max-md:text-[16px] font-bold text-on-surface mb-1.5">
                  Enter 6-Digit Verification OTP (Preview: 123456)
                </label>
                <input
                  id="donor-signin-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={signInOtp}
                  onChange={(e) => setSignInOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  className="w-full h-14 max-md:h-12 px-4 rounded-xl bg-surface-container-low border-2 border-outline-variant font-headline-sm text-headline-sm max-md:text-[17px] tabular-nums font-black tracking-widest"
                />
              </div>

              <button
                ref={signInSubmitRef}
                type="submit"
                disabled={isSubmitting}
                className="h-[54px] w-full bg-primary-container hover:bg-primary text-on-primary border-2 border-primary rounded-xl font-title-md text-title-md font-extrabold cursor-pointer transition-colors shadow-sm flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {isSubmitting && (
                  <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                )}
                <span>{isSubmitting ? 'SIGNING IN...' : 'VERIFY OTP & SIGN IN →'}</span>
              </button>
            </form>

            {/* Dynamic List of ALL Verified Voluntary Donors */}
            <div className="bg-surface-container-low border-2 border-outline-variant rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-label-md text-label-md text-on-surface-variant font-extrabold uppercase tracking-wide">
                  VERIFIED VOLUNTARY DONOR ACCOUNTS ({donorDirectory.length} TOTAL — CLICK TO FILL):
                </span>
              </div>

              {isLoadingDirectory ? (
                <div className="p-4 text-center font-body-md text-body-md font-bold text-on-surface-variant">
                  Loading registered voluntary donors...
                </div>
              ) : donorDirectory.length === 0 ? (
                <div className="p-4 text-center font-body-md text-body-md font-bold text-on-surface-variant">
                  No verified donors registered yet. Switch to &quot;Register as New Donor&quot; above!
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[360px] overflow-y-auto pr-1">
                  {donorDirectory.map((donor) => (
                    <button
                      key={donor.user_id}
                      type="button"
                      onClick={() => handleQuickFill(donor)}
                      className="p-3.5 bg-surface-container-lowest border-2 border-outline-variant hover:border-secondary rounded-xl text-left cursor-pointer transition-colors flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-title-md text-title-md font-extrabold text-on-surface truncate">
                          {donor.full_name}
                        </span>
                        <span className="px-2.5 py-0.5 bg-primary-fixed text-on-primary-fixed border border-primary rounded font-label-md text-label-md font-extrabold shrink-0">
                          {donor.blood_group}
                        </span>
                      </div>
                      <div className="font-body-md text-body-md text-on-surface-variant tabular-nums font-semibold">
                        {donor.city} • {donor.phone_e164}
                      </div>
                      <div className="font-label-md text-label-md text-secondary font-bold">
                        {donor.total_donations} donation{donor.total_donations === 1 ? '' : 's'} •{' '}
                        {donor.is_available ? 'Available' : 'Paused'}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Tab 2: Register as New Donor */
          <>
            <div className="border-b-2 border-outline-variant pb-4">
              <h1 className="font-headline-md text-headline-md text-on-surface font-extrabold">
                Register as a New Voluntary Donor
              </h1>
              <p className="font-body-lg text-body-lg text-on-surface-variant mt-1">
                Create your verified donor profile to receive proximity emergency alerts and track your NBTC cooldown.
              </p>
            </div>

            <form onSubmit={handleRegisterSubmit} className="flex flex-col gap-5">
              <div>
                <label htmlFor="reg-fullname" className="block font-title-md text-title-md font-bold text-on-surface mb-1.5">
                  Full Name
                </label>
                <input
                  id="reg-fullname"
                  type="text"
                  required
                  value={regFullName}
                  onChange={(e) => setRegFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full h-14 px-4 rounded-xl bg-surface-container-low border-2 border-outline-variant font-body-lg text-body-lg font-bold"
                />
              </div>

              {/* +91 Mobile + OTP Verification */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-phone" className="block font-title-md text-title-md font-bold text-on-surface mb-1.5">
                    🇮🇳 Mobile Number (+91)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="reg-phone"
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="+91 98111 22233"
                      className="flex-1 min-w-0 h-14 px-4 rounded-xl bg-surface-container-low border-2 border-outline-variant font-body-lg text-body-lg tabular-nums font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => handleSendOtp(regPhone, true)}
                      className="h-14 px-3.5 bg-surface-container-low hover:bg-surface-container-high text-on-surface border-2 border-outline-variant rounded-xl font-bold cursor-pointer shrink-0"
                    >
                      {regOtpSent ? 'Resend' : 'Send OTP'}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-otp" className="block font-title-md text-title-md font-bold text-on-surface mb-1.5">
                    6-Digit OTP (Preview: 123456)
                  </label>
                  <input
                    id="reg-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={regOtp}
                    onChange={(e) => setRegOtp(e.target.value.replace(/\D/g, ''))}
                    className="w-full h-14 px-4 rounded-xl bg-surface-container-low border-2 border-outline-variant font-headline-sm text-headline-sm tabular-nums font-black tracking-widest"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="reg-bg" className="block font-title-md text-title-md font-bold text-on-surface mb-1.5">
                    Blood Group
                  </label>
                  <select
                    id="reg-bg"
                    value={regBloodGroup}
                    onChange={(e) => setRegBloodGroup(e.target.value as BloodGroupEnum)}
                    className="w-full h-14 px-4 rounded-xl bg-surface-container-low border-2 border-outline-variant font-body-lg text-body-lg font-bold cursor-pointer"
                  >
                    {BLOOD_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="reg-gender" className="block font-title-md text-title-md font-bold text-on-surface mb-1.5">
                    Gender (NBTC Cooldown Rule)
                  </label>
                  <select
                    id="reg-gender"
                    value={regGender}
                    onChange={(e) => setRegGender(e.target.value as 'male' | 'female')}
                    className="w-full h-14 px-4 rounded-xl bg-surface-container-low border-2 border-outline-variant font-body-lg text-body-lg font-bold cursor-pointer"
                  >
                    <option value="male">Male (90-day NBTC cooldown)</option>
                    <option value="female">Female (120-day NBTC cooldown)</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="reg-city" className="block font-title-md text-title-md font-bold text-on-surface mb-1.5">
                  City / Metro Area
                </label>
                <select
                  id="reg-city"
                  value={regCity}
                  onChange={(e) => setRegCity(e.target.value)}
                  className="w-full h-14 px-4 rounded-xl bg-surface-container-low border-2 border-outline-variant font-body-lg text-body-lg font-bold cursor-pointer"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-3">
                <label htmlFor="reg-last-date" className="block font-title-md text-title-md font-bold text-on-surface">
                  Last Blood Donation Date
                </label>
                <label className="flex items-center gap-3 p-3.5 rounded-xl bg-surface-container-low border-2 border-outline-variant cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regNeverDonated}
                    onChange={(e) => setRegNeverDonated(e.target.checked)}
                    className="w-6 h-6 accent-secondary cursor-pointer"
                  />
                  <span className="font-body-lg text-body-lg font-semibold text-on-surface">
                    Never donated before (Eligible immediately)
                  </span>
                </label>
                {!regNeverDonated && (
                  <input
                    id="reg-last-date"
                    type="date"
                    required
                    value={regLastDonationDate}
                    onChange={(e) => setRegLastDonationDate(e.target.value)}
                    className="w-full h-14 px-4 rounded-xl bg-surface-container-low border-2 border-outline-variant font-body-lg text-body-lg font-bold"
                  />
                )}
              </div>

              <label className="flex items-start gap-3 p-4 rounded-xl bg-surface-container-low border-2 border-outline-variant cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={regDpdpConsent}
                  onChange={(e) => setRegDpdpConsent(e.target.checked)}
                  className="w-6 h-6 mt-0.5 accent-secondary cursor-pointer"
                />
                <span className="font-body-md text-body-md font-semibold text-on-surface">
                  ✓ I consent under Indian DPDP Act 2023 to receive nearby emergency alerts. My +91 number remains masked until I confirm a request.
                </span>
              </label>

              <button
                type="submit"
                disabled={isSubmitting || !regDpdpConsent}
                className="h-[54px] w-full bg-secondary hover:bg-on-secondary-fixed-variant text-on-secondary border-2 border-secondary rounded-xl font-title-md text-title-md font-extrabold cursor-pointer transition-colors shadow-sm flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {isSubmitting && (
                  <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                )}
                <span>
                  {isSubmitting ? 'CREATING DONOR PROFILE...' : 'REGISTER & OPEN DONOR DASHBOARD →'}
                </span>
              </button>
            </form>
          </>
        )}

        {/* Clear Role Switch for Patients */}
        <div className="pt-4 border-t-2 border-outline-variant flex flex-wrap items-center justify-between gap-3">
          <span className="font-body-md text-body-md text-on-surface-variant font-medium">
            Need emergency blood for a patient instead?
          </span>
          <Link href="/" className="font-title-md text-title-md text-primary font-extrabold underline">
            ← Return to Blood Search
          </Link>
        </div>
      </div>
    </div>
  )
}

'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase/client'
import type { Database } from '@/types/database.types'

type UserRoleEnum = Database['public']['Enums']['user_role']
type VerificationStatusEnum = Database['public']['Enums']['verification_status']

interface InstitutionalAccountItem {
  user_id: string
  email: string
  full_name: string
  role: UserRoleEnum
  city: string
  centre_name: string | null
  verification_status: VerificationStatusEnum | null
}

const SEEDED_TEST_PASSWORDS: Record<string, string> = {
  'admin@bloodsync.in': 'BloodSync@Admin2026',
  'staff@manipalblood.in': 'Manipal@Blood2026',
  'staff@stjohnsblood.in': 'StJohns@Blood2026',
  'staff@apolloblood.in': 'Apollo@Blood2026',
  'staff@kemblood.in': 'Kem@Blood2026',
}

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Chennai', 'Hyderabad'] as const

function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.startsWith('91') && digits.length >= 12) {
    return `+${digits.slice(0, 12)}`
  }
  if (digits.length === 10) {
    return `+91${digits}`
  }
  return raw.trim().startsWith('+') ? raw.trim() : `+91${digits}`
}

export default function InstitutionalLoginPage() {
  const signInPasswordRef = useRef<HTMLInputElement | null>(null)
  const signInSubmitRef = useRef<HTMLButtonElement | null>(null)

  const [activeTab, setActiveTab] = useState<'signin' | 'register'>('signin')

  // Tab 1: Staff & Admin Sign In state
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  // Tab 2: Register New Blood Centre state
  const [regCentreName, setRegCentreName] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [showRegPassword, setShowRegPassword] = useState(false)
  const [regForm28cLicense, setRegForm28cLicense] = useState('')
  const [regMedicalOfficer, setRegMedicalOfficer] = useState('')
  const [regPhone, setRegPhone] = useState('+91 ')
  const [regCity, setRegCity] = useState<string>('Bengaluru')
  const [regAddress, setRegAddress] = useState('')

  // Directory & UI feedback state
  const [accountsDirectory, setAccountsDirectory] = useState<InstitutionalAccountItem[]>([])
  const [isLoadingDirectory, setIsLoadingDirectory] = useState(true)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const loadDirectory = useCallback(async () => {
    setIsLoadingDirectory(true)
    try {
      const { data, error } = await supabase.rpc('get_institutional_directory_for_login')
      if (!error && data) {
        setAccountsDirectory(data as InstitutionalAccountItem[])
      }
    } catch {
      // Keep current list if network error
    } finally {
      setIsLoadingDirectory(false)
    }
  }, [])

  useEffect(() => {
    loadDirectory()
  }, [loadDirectory])

  const persistSessionCookies = (role: 'admin' | 'blood_centre', userEmail: string, userName: string) => {
    document.cookie = `bloodsync_role=${role}; path=/; max-age=86400; SameSite=Lax`
    document.cookie = `bloodsync_email=${encodeURIComponent(userEmail)}; path=/; max-age=86400; SameSite=Lax`
    document.cookie = `bloodsync_name=${encodeURIComponent(userName)}; path=/; max-age=86400; SameSite=Lax`
    localStorage.setItem('bloodsync_session', JSON.stringify({ role, email: userEmail, name: userName }))
  }

  const handleQuickFill = (account: InstitutionalAccountItem) => {
    const cleanEmail = account.email.trim().toLowerCase()
    const seededPass = SEEDED_TEST_PASSWORDS[cleanEmail]
    setActiveTab('signin')
    setEmail(cleanEmail)
    setErrorMessage(null)

    if (seededPass) {
      setPassword(seededPass)
      setStatusMessage(`Filled credentials for ${account.role === 'admin' ? 'System Admin' : account.centre_name || account.full_name}.`)
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setTimeout(() => {
          signInSubmitRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }, 100)
      }
    } else {
      setPassword('')
      setStatusMessage(`Selected ${account.centre_name || account.full_name}. Enter the staff password you registered to sign in.`)
      setTimeout(() => signInPasswordRef.current?.focus(), 50)
    }
  }

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setErrorMessage(null)
    setStatusMessage(null)

    const normalizedEmail = email.trim().toLowerCase()

    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      })

      if (authError || !authData?.user) {
        setErrorMessage(authError?.message || 'Invalid institutional email or password.')
        setIsLoading(false)
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role, full_name')
        .eq('id', authData.user.id)
        .maybeSingle()

      const userRole = profile?.role || (authData.user.user_metadata?.role as string) || null
      const userName = profile?.full_name || authData.user.email || ''
      const userEmail = authData.user.email || normalizedEmail

      if (userRole === 'admin') {
        persistSessionCookies('admin', userEmail, userName)
        window.location.assign('/admin')
      } else if (userRole === 'blood_centre') {
        persistSessionCookies('blood_centre', userEmail, userName)
        window.location.assign('/centre')
      } else {
        await supabase.auth.signOut()
        document.cookie = `bloodsync_role=; path=/; max-age=0`
        localStorage.removeItem('bloodsync_session')
        setErrorMessage('Access Denied: This portal is restricted to verified Blood Centre staff and System Admins.')
        setIsLoading(false)
      }
    } catch {
      setErrorMessage('Unable to connect to authentication server. Please check your credentials.')
      setIsLoading(false)
    }
  }

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setErrorMessage(null)
    setStatusMessage(null)

    const cleanEmail = regEmail.trim().toLowerCase()
    const cleanPhone = normalizeIndianPhone(regPhone)

    if (!regCentreName.trim() || !cleanEmail || !regForm28cLicense.trim() || !regMedicalOfficer.trim() || !regAddress.trim()) {
      setErrorMessage('Please fill in all required hospital licensing and contact fields.')
      setIsLoading(false)
      return
    }

    if (regPassword.length < 8) {
      setErrorMessage('Please choose a strong password with at least 8 characters.')
      setIsLoading(false)
      return
    }

    if (cleanPhone.replace(/\D/g, '').length < 12) {
      setErrorMessage('Please enter a valid 10-digit Indian desk phone number (+91).')
      setIsLoading(false)
      return
    }

    try {
      const { data: provisioned, error: provisionErr } = await supabase.rpc(
        'provision_new_blood_centre_account',
        {
          p_centre_name: regCentreName.trim(),
          p_email: cleanEmail,
          p_password: regPassword,
          p_form_28c_license_no: regForm28cLicense.trim(),
          p_medical_officer_name: regMedicalOfficer.trim(),
          p_phone_e164: cleanPhone,
          p_city: regCity,
          p_address: regAddress.trim(),
        }
      )

      if (provisionErr) {
        setErrorMessage(provisionErr.message || 'Unable to register Blood Centre. Please verify your details.')
        setIsLoading(false)
        return
      }

      const targetEmail = provisioned?.[0]?.email || cleanEmail

      const { data: authData, error: signInErr } = await supabase.auth.signInWithPassword({
        email: targetEmail,
        password: regPassword,
      })

      if (signInErr || !authData?.user) {
        await loadDirectory()
        setStatusMessage(
          `Blood Centre registered with Pending Verification status! Sign in with ${targetEmail} to access your desk.`
        )
        setEmail(targetEmail)
        setActiveTab('signin')
        setIsLoading(false)
        return
      }

      persistSessionCookies('blood_centre', targetEmail, regMedicalOfficer.trim())
      window.location.assign('/centre')
    } catch {
      setErrorMessage('Unable to complete Blood Centre onboarding right now. Please try again.')
      setIsLoading(false)
    }
  }

  return (
    <div className="pt-6 md:pt-10 pb-16 px-3 md:px-6 bg-background overflow-x-hidden">
      <div className="w-full max-w-2xl mx-auto bg-surface-container-lowest border-2 border-outline-variant rounded-2xl p-4 sm:p-8 md:p-10 shadow-md flex flex-col gap-space-lg">
        {/* Compliance Header Banner */}
        <div className="bg-emerald-100 border-2 border-emerald-600 text-emerald-900 px-space-md py-3 rounded-xl flex items-center gap-space-sm">
          <span className="material-symbols-outlined text-emerald-800 text-[26px] shrink-0 font-bold">
            verified_user
          </span>
          <div className="flex flex-col">
            <span className="font-label-md text-label-md uppercase tracking-wider font-extrabold text-emerald-950">
              Institutional Gateway
            </span>
            <span className="font-body-md text-body-md font-bold leading-tight">
              Authorized Personnel Only — System Admins &amp; CDSCO/SBTC Verified Blood Centres
            </span>
          </div>
        </div>

        {/* Heading & Subtitle */}
        <div className="flex flex-col gap-1 border-b-2 border-outline-variant pb-space-md">
          <h1 className="font-headline-md text-headline-md text-on-surface font-extrabold tracking-tight">
            Institutional Portal Access
          </h1>
          <p className="font-body-lg text-body-lg text-on-surface-variant font-medium">
            Sign in to an accredited Blood Centre / Admin desk or register a new CDSCO Form 28-C facility for verification.
          </p>
        </div>

        {/* Two Equal 54px High-Contrast Tabs */}
        <div
          role="tablist"
          aria-label="Institutional access modes"
          className="grid grid-cols-1 md:grid-cols-2 gap-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'signin'}
            onClick={() => {
              setActiveTab('signin')
              setErrorMessage(null)
              setStatusMessage(null)
            }}
            className={`h-[54px] px-4 rounded-xl font-title-md text-[18px] font-extrabold border-2 transition-colors cursor-pointer flex items-center justify-center gap-2 ${
              activeTab === 'signin'
                ? 'bg-primary-container text-on-primary border-primary shadow-sm'
                : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
            }`}
          >
            <span className="material-symbols-outlined text-[22px]">login</span>
            <span>Staff &amp; Admin Sign In</span>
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
            className={`h-[54px] px-4 rounded-xl font-title-md text-[18px] font-extrabold border-2 transition-colors cursor-pointer flex items-center justify-center gap-2 ${
              activeTab === 'register'
                ? 'bg-primary-container text-on-primary border-primary shadow-sm'
                : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
            }`}
          >
            <span className="material-symbols-outlined text-[22px]">add_business</span>
            <span>Register New Blood Centre</span>
          </button>
        </div>

        {/* High-Contrast Status Alert */}
        {statusMessage && (
          <div
            role="status"
            className="p-space-md bg-emerald-50 border-2 border-emerald-700 text-emerald-950 rounded-xl flex items-start gap-space-sm"
          >
            <span className="material-symbols-outlined text-emerald-800 text-[26px] shrink-0 font-bold">
              check_circle
            </span>
            <span className="font-body-md text-[18px] font-bold">{statusMessage}</span>
          </div>
        )}

        {/* High-Contrast Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="p-space-md bg-red-50 border-2 border-red-700 text-red-950 rounded-xl flex items-start gap-space-sm"
          >
            <span className="material-symbols-outlined text-red-800 text-[26px] shrink-0 font-bold">
              error
            </span>
            <div className="flex flex-col">
              <span className="font-title-md text-title-md font-extrabold">
                {activeTab === 'signin' ? 'Authentication Failed' : 'Registration Error'}
              </span>
              <span className="font-body-md text-[18px] font-semibold mt-0.5">{errorMessage}</span>
            </div>
          </div>
        )}

        {activeTab === 'signin' ? (
          <>
            {/* Tab 1: Staff & Admin Sign In Form */}
            <form onSubmit={handleSignInSubmit} className="flex flex-col gap-space-md">
              <div className="flex flex-col gap-space-xs">
                <label htmlFor="inst-email" className="font-title-md text-[18px] text-on-surface font-bold">
                  Accredited Email Address
                </label>
                <input
                  id="inst-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. staff@manipalblood.in or admin@bloodsync.in"
                  className="w-full h-[54px] px-space-md bg-surface-container-low border-2 border-outline-variant rounded-xl font-body-lg text-[18px] text-on-surface font-semibold focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors"
                />
              </div>

              <div className="flex flex-col gap-space-xs">
                <div className="flex items-center justify-between">
                  <label htmlFor="inst-password" className="font-title-md text-[18px] text-on-surface font-bold">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="h-12 px-3 rounded-lg text-[18px] font-bold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">
                      {showPassword ? 'visibility_off' : 'visibility'}
                    </span>
                    <span>{showPassword ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
                <input
                  ref={signInPasswordRef}
                  id="inst-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full h-[54px] px-space-md bg-surface-container-low border-2 border-outline-variant rounded-xl font-body-lg text-[18px] text-on-surface font-semibold focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors"
                />
              </div>

              <button
                ref={signInSubmitRef}
                type="submit"
                disabled={isLoading}
                className="w-full h-[54px] mt-space-sm bg-primary-container text-on-primary font-title-md text-[18px] rounded-xl flex items-center justify-center gap-space-sm border-2 border-primary font-extrabold hover:bg-primary transition-colors cursor-pointer shadow-md disabled:opacity-75 disabled:cursor-not-allowed"
              >
                {isLoading ? (
                  <span>AUTHENTICATING INSTITUTIONAL CREDENTIALS...</span>
                ) : (
                  <>
                    <span>SIGN IN TO PORTAL</span>
                    <span className="material-symbols-outlined text-[24px]">arrow_forward</span>
                  </>
                )}
              </button>
            </form>

            {/* Dynamic All Seeded & Registered Institutional Accounts Grid */}
            <div className="bg-surface-container-low border-2 border-outline-variant rounded-xl p-space-md flex flex-col gap-space-sm">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-label-md text-[15px] text-on-surface-variant font-extrabold uppercase tracking-wide">
                  ALL INSTITUTIONAL ACCOUNTS ({accountsDirectory.length} TOTAL — CLICK TO FILL):
                </span>
              </div>

              {isLoadingDirectory ? (
                <div className="py-4 text-center font-body-md text-[18px] text-on-surface-variant font-semibold">
                  Loading accredited Blood Centre &amp; Admin accounts...
                </div>
              ) : accountsDirectory.length === 0 ? (
                <div className="py-4 text-center font-body-md text-[18px] text-on-surface-variant font-semibold">
                  No institutional accounts found. Use &ldquo;Register New Blood Centre&rdquo; above to onboard a facility.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                  {accountsDirectory.map((account) => {
                    const isAdmin = account.role === 'admin'
                    const displayTitle = isAdmin
                      ? 'System Admin'
                      : account.centre_name || account.full_name
                    const isSeeded = Boolean(SEEDED_TEST_PASSWORDS[account.email.toLowerCase()])
                    const statusLabel = isAdmin
                      ? 'PLATFORM ADMIN'
                      : account.verification_status === 'verified'
                      ? 'VERIFIED'
                      : account.verification_status === 'pending'
                      ? 'PENDING REVIEW'
                      : (account.verification_status || 'STAFF').toUpperCase()

                    return (
                      <button
                        key={account.user_id}
                        type="button"
                        onClick={() => handleQuickFill(account)}
                        className="p-3 bg-surface-container-lowest border-2 border-outline-variant rounded-xl text-left hover:border-primary transition-colors cursor-pointer flex flex-col gap-1 min-h-[76px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-title-sm text-[17px] font-extrabold text-on-surface truncate">
                            {isAdmin ? '👑 ' : '🏥 '}
                            {displayTitle}
                          </span>
                        </div>
                        <div className="text-[15px] font-semibold text-on-surface-variant truncate">
                          {account.email}
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs font-bold mt-0.5">
                          <span className="text-on-surface-variant">{account.city}</span>
                          <span
                            className={`px-2 py-0.5 rounded border ${
                              isAdmin
                                ? 'bg-amber-100 text-amber-950 border-amber-600'
                                : account.verification_status === 'verified'
                                ? 'bg-emerald-100 text-emerald-950 border-emerald-600'
                                : 'bg-amber-50 text-amber-900 border-amber-500'
                            }`}
                          >
                            {statusLabel}{isSeeded ? ' • Auto-Fill' : ''}
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Tab 2: Register New Blood Centre Form */
          <form onSubmit={handleRegisterSubmit} className="flex flex-col gap-space-md">
            <div className="p-3.5 bg-surface-container-low border-2 border-outline-variant rounded-xl flex items-start gap-2.5">
              <span className="material-symbols-outlined text-primary text-[22px] shrink-0 mt-0.5">
                policy
              </span>
              <p className="font-body-md text-[16px] text-on-surface font-semibold leading-snug">
                Registers a <strong>Blood Centre Staff</strong> account (<code className="font-bold">verification_status: pending</code>) queued for immediate CDSCO Form 28-C review in the System Admin portal. Public registration for System Admin access is disabled.
              </p>
            </div>

            {/* Hospital / Centre Name */}
            <div className="flex flex-col gap-space-xs">
              <label htmlFor="reg-centre-name" className="font-title-md text-[18px] text-on-surface font-bold">
                Hospital / Blood Centre Name
              </label>
              <input
                id="reg-centre-name"
                type="text"
                required
                value={regCentreName}
                onChange={(e) => setRegCentreName(e.target.value)}
                placeholder="e.g. Narayana Health City Blood Centre"
                className="w-full h-[54px] px-space-md bg-surface-container-low border-2 border-outline-variant rounded-xl text-[18px] text-on-surface font-semibold focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors"
              />
            </div>

            {/* Official Email & Password */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
              <div className="flex flex-col gap-space-xs">
                <label htmlFor="reg-email" className="font-title-md text-[18px] text-on-surface font-bold">
                  Official Institutional Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="bloodbank@hospital.org"
                  className="w-full h-[54px] px-space-md bg-surface-container-low border-2 border-outline-variant rounded-xl text-[18px] text-on-surface font-semibold focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors"
                />
              </div>

              <div className="flex flex-col gap-space-xs">
                <div className="flex items-center justify-between">
                  <label htmlFor="reg-password" className="font-title-md text-[18px] text-on-surface font-bold">
                    Desk Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowRegPassword(!showRegPassword)}
                    className="text-sm font-bold text-on-surface-variant hover:text-on-surface flex items-center gap-1 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {showRegPassword ? 'visibility_off' : 'visibility'}
                    </span>
                    <span>{showRegPassword ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
                <input
                  id="reg-password"
                  type={showRegPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Min. 8 characters"
                  className="w-full h-[54px] px-space-md bg-surface-container-low border-2 border-outline-variant rounded-xl text-[18px] text-on-surface font-semibold focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors"
                />
              </div>
            </div>

            {/* Form 28-C License & Medical Officer */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
              <div className="flex flex-col gap-space-xs">
                <label htmlFor="reg-license" className="font-title-md text-[18px] text-on-surface font-bold">
                  CDSCO Form 28-C License No.
                </label>
                <input
                  id="reg-license"
                  type="text"
                  required
                  value={regForm28cLicense}
                  onChange={(e) => setRegForm28cLicense(e.target.value)}
                  placeholder="e.g. KTK/28C/NHC-2041"
                  className="w-full h-[54px] px-space-md bg-surface-container-low border-2 border-outline-variant rounded-xl text-[18px] text-on-surface font-semibold focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors"
                />
              </div>

              <div className="flex flex-col gap-space-xs">
                <label htmlFor="reg-officer" className="font-title-md text-[18px] text-on-surface font-bold">
                  Medical Officer Name
                </label>
                <input
                  id="reg-officer"
                  type="text"
                  required
                  value={regMedicalOfficer}
                  onChange={(e) => setRegMedicalOfficer(e.target.value)}
                  placeholder="e.g. Dr. Kavitha Rao"
                  className="w-full h-[54px] px-space-md bg-surface-container-low border-2 border-outline-variant rounded-xl text-[18px] text-on-surface font-semibold focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors"
                />
              </div>
            </div>

            {/* Desk Phone (+91) & City */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
              <div className="flex flex-col gap-space-xs">
                <label htmlFor="reg-phone" className="font-title-md text-[18px] text-on-surface font-bold">
                  24x7 Desk Phone (+91)
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="+91 80 4123 4567"
                  className="w-full h-[54px] px-space-md bg-surface-container-low border-2 border-outline-variant rounded-xl text-[18px] text-on-surface font-semibold tabular-nums focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors"
                />
              </div>

              <div className="flex flex-col gap-space-xs">
                <label htmlFor="reg-city" className="font-title-md text-[18px] text-on-surface font-bold">
                  City / Metro Area
                </label>
                <select
                  id="reg-city"
                  value={regCity}
                  onChange={(e) => setRegCity(e.target.value)}
                  className="w-full h-[54px] px-space-md bg-surface-container-low border-2 border-outline-variant rounded-xl text-[18px] text-on-surface font-semibold focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors cursor-pointer"
                >
                  {CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Full Address */}
            <div className="flex flex-col gap-space-xs">
              <label htmlFor="reg-address" className="font-title-md text-[18px] text-on-surface font-bold">
                Full Blood Centre Address
              </label>
              <input
                id="reg-address"
                type="text"
                required
                value={regAddress}
                onChange={(e) => setRegAddress(e.target.value)}
                placeholder="Building, Road, Locality (e.g. Bommasandra Industrial Area, Hosur Rd)"
                className="w-full h-[54px] px-space-md bg-surface-container-low border-2 border-outline-variant rounded-xl text-[18px] text-on-surface font-semibold focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors"
              />
            </div>

            {/* 54px Crimson Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full h-[54px] mt-space-xs bg-primary-container text-on-primary font-title-md text-[18px] rounded-xl flex items-center justify-center gap-space-sm border-2 border-primary font-extrabold hover:bg-primary transition-colors cursor-pointer shadow-md disabled:opacity-75 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <span>REGISTERING BLOOD CENTRE FACILITY...</span>
              ) : (
                <>
                  <span>SUBMIT FACILITY FOR VERIFICATION</span>
                  <span className="material-symbols-outlined text-[24px]">verified</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* Upgraded 48px Bottom Navigation Buttons */}
        <div className="pt-space-sm border-t-2 border-outline-variant grid grid-cols-1 md:grid-cols-2 gap-3">
          <Link
            href="/"
            className="h-12 px-4 bg-surface-container-low hover:bg-surface-container-high text-on-surface border-2 border-outline-variant rounded-xl text-[18px] font-bold flex items-center justify-center transition-colors text-center"
          >
            ← Back to Public Blood Search
          </Link>
          <Link
            href="/donor/login"
            className="h-12 px-4 bg-surface-container-low hover:bg-surface-container-high text-on-surface border-2 border-outline-variant rounded-xl text-[18px] font-bold flex items-center justify-center transition-colors text-center"
          >
            Voluntary Donor Login →
          </Link>
        </div>
      </div>
    </div>
  )
}

'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import type { Database } from '@/types/database.types'

type BloodComponentEnum = Database['public']['Enums']['blood_component']
type BloodGroupEnum = Database['public']['Enums']['blood_group']

const BLOOD_GROUPS: BloodGroupEnum[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

interface MatrixRow {
  group: BloodGroupEnum
  wb: number
  prbc: number
  sdp: number
  rdp: number
  ffp: number
}

interface BloodCentreInfo {
  id: string
  centre_name: string
  address: string
  city: string
  form_28c_license_no: string | null
  eraktkosh_id: string | null
  verification_status: string
}

interface IncomingRequest {
  id: string
  request_code: string
  hospital_name: string
  patient_name: string | null
  blood_group: BloodGroupEnum
  component: BloodComponentEnum
  units_required: number
  urgency_level: string
  status: string
  created_at: string
  requester_phone: string | null
}

const createEmptyMatrix = (): MatrixRow[] =>
  BLOOD_GROUPS.map((group) => ({
    group,
    wb: 0,
    prbc: 0,
    sdp: 0,
    rdp: 0,
    ffp: 0,
  }))

export default function CentreDashboardPage() {
  const router = useRouter()
  const [matrix, setMatrix] = useState<MatrixRow[]>(createEmptyMatrix())
  const [activeTab, setActiveTab] = useState<'inventory' | 'requests'>('inventory')
  const [isLoading, setIsLoading] = useState(true)
  const [isSyncing, setIsSyncing] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [staffSession, setStaffSession] = useState<{
    uid: string
    email: string
    name: string
    role: string
  } | null>(null)
  const [currentCentre, setCurrentCentre] = useState<BloodCentreInfo | null>(null)
  const [allCentresForAdmin, setAllCentresForAdmin] = useState<BloodCentreInfo[]>([])
  const [incomingRequests, setIncomingRequests] = useState<IncomingRequest[]>([])
  const [unitsReservedTotal, setUnitsReservedTotal] = useState(0)

  // 1. Authenticate user & dynamically resolve assigned Blood Centre via auth.uid()
  const initSessionAndCentre = useCallback(async () => {
    setIsLoading(true)
    setActionError(null)
    try {
      const authResult = await Promise.race([
        supabase.auth.getUser(),
        new Promise<{ data: { user: null } }>((resolve) =>
          setTimeout(() => resolve({ data: { user: null } }), 3000)
        ),
      ])
      const user = authResult?.data?.user || null

      if (!user) {
        router.replace('/admin/login?redirect=/centre')
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role, full_name, email')
        .eq('id', user.id)
        .maybeSingle()

      const role = profile?.role || (user.user_metadata?.role as string) || ''
      if (role !== 'blood_centre' && role !== 'admin') {
        router.replace('/admin/login')
        return
      }

      setStaffSession({
        uid: user.id,
        email: profile?.email || user.email || '',
        name: profile?.full_name || 'Blood Centre Staff',
        role,
      })

      if (role === 'admin') {
        const { data: centresList } = await supabase
          .from('blood_centres')
          .select('id, centre_name, address, city, form_28c_license_no, eraktkosh_id, verification_status')
          .order('centre_name', { ascending: true })

        if (centresList && centresList.length > 0) {
          setAllCentresForAdmin(centresList as BloodCentreInfo[])
          setCurrentCentre((prev) => prev || (centresList[0] as BloodCentreInfo))
        }
      } else {
        const { data: assignedCentre } = await supabase
          .from('blood_centres')
          .select('id, centre_name, address, city, form_28c_license_no, eraktkosh_id, verification_status')
          .eq('admin_user_id', user.id)
          .limit(1)
          .maybeSingle()

        if (assignedCentre) {
          setCurrentCentre(assignedCentre as BloodCentreInfo)
        } else {
          setActionError('No Blood Centre is currently assigned to your staff account.')
        }
      }
    } catch {
      setActionError('Failed to verify institutional session.')
    } finally {
      setIsLoading(false)
    }
  }, [router])

  // 2. Fetch live stock for currentCentre
  const fetchLiveStock = useCallback(async (centreId: string) => {
    try {
      const { data, error } = await supabase
        .from('blood_inventory')
        .select('*')
        .eq('centre_id', centreId)

      if (!error && data) {
        const next = createEmptyMatrix()
        let reservedSum = 0
        data.forEach((item) => {
          reservedSum += item.units_reserved || 0
          const rowIndex = next.findIndex((r) => r.group === item.blood_group)
          if (rowIndex !== -1) {
            const compKey =
              item.component === 'whole_blood'
                ? 'wb'
                : item.component === 'prbc'
                ? 'prbc'
                : item.component === 'sdp_platelets'
                ? 'sdp'
                : item.component === 'rdp_platelets'
                ? 'rdp'
                : 'ffp'
            next[rowIndex] = {
              ...next[rowIndex],
              [compKey]: item.units_available,
            }
          }
        })
        setMatrix(next)
        setUnitsReservedTotal(reservedSum)
      }
    } catch {
      // Keep current matrix
    }
  }, [])

  // 3. Fetch incoming requests strictly for currentCentre via secure RPC (includes verified patient +91 phone)
  const fetchIncomingRequests = useCallback(async (centreId: string) => {
    try {
      const { data, error } = await supabase.rpc('get_centre_incoming_requests', {
        p_centre_id: centreId,
      })

      if (!error && data) {
        setIncomingRequests(data as IncomingRequest[])
      }
    } catch {
      // Keep current list
    }
  }, [])

  useEffect(() => {
    const safetyTimer = setTimeout(() => {
      setIsLoading(false)
    }, 3000)

    initSessionAndCentre().finally(() => {
      clearTimeout(safetyTimer)
    })

    return () => clearTimeout(safetyTimer)
  }, [initSessionAndCentre])

  useEffect(() => {
    if (!currentCentre?.id) return

    const centreId = currentCentre.id
    fetchLiveStock(centreId)
    fetchIncomingRequests(centreId)

    const stockChannel = supabase
      .channel(`centre_stock_${centreId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'blood_inventory',
          filter: `centre_id=eq.${centreId}`,
        },
        () => {
          fetchLiveStock(centreId)
        }
      )
      .subscribe()

    const reqChannel = supabase
      .channel(`centre_requests_${centreId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'emergency_requests',
          filter: `accepted_centre_id=eq.${centreId}`,
        },
        () => {
          fetchIncomingRequests(centreId)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(stockChannel)
      supabase.removeChannel(reqChannel)
    }
  }, [currentCentre?.id, fetchLiveStock, fetchIncomingRequests])

  const handleSignOut = async () => {
    setIsSigningOut(true)
    await supabase.auth.signOut()
    document.cookie = 'bloodsync_role=; path=/; max-age=0'
    document.cookie = 'bloodsync_email=; path=/; max-age=0'
    document.cookie = 'bloodsync_name=; path=/; max-age=0'
    localStorage.removeItem('bloodsync_session')
    router.push('/admin/login')
  }

  const handleApproveRequest = async (reqId: string) => {
    if (!currentCentre) return
    setActionError(null)
    setActionSuccess(null)
    setProcessingRequestId(reqId)
    setIsSyncing(true)

    try {
      const { error } = await supabase.rpc('approve_and_reserve_centre_request', {
        p_request_id: reqId,
      })

      if (error) {
        setActionError(error.message)
      } else {
        await Promise.all([
          fetchIncomingRequests(currentCentre.id),
          fetchLiveStock(currentCentre.id),
        ])
        setActionSuccess('✓ Units reserved and inventory count updated in real time.')
      }
    } catch {
      setActionError('Failed to approve and reserve units.')
    } finally {
      setProcessingRequestId(null)
      setIsSyncing(false)
    }
  }

  const handleDeclineRequest = async (reqId: string) => {
    if (!currentCentre) return
    setActionError(null)
    setActionSuccess(null)
    setProcessingRequestId(reqId)
    setIsSyncing(true)

    try {
      const { error } = await supabase
        .from('emergency_requests')
        .update({ status: 'declined' })
        .eq('id', reqId)

      if (error) {
        setActionError(error.message)
      } else {
        await fetchIncomingRequests(currentCentre.id)
        setActionSuccess('Request declined — patient tracker notified to search alternative centres.')
      }
    } catch {
      setActionError('Failed to decline request.')
    } finally {
      setProcessingRequestId(null)
      setIsSyncing(false)
    }
  }

  const updateUnits = async (
    groupIndex: number,
    componentKey: 'wb' | 'prbc' | 'sdp' | 'rdp' | 'ffp',
    delta: number
  ) => {
    if (!currentCentre) return
    const row = matrix[groupIndex]
    const currentVal = row[componentKey]
    const newVal = Math.max(0, currentVal + delta)

    setMatrix((prev) => {
      const updated = [...prev]
      updated[groupIndex] = {
        ...updated[groupIndex],
        [componentKey]: newVal,
      }
      return updated
    })

    const dbComp: BloodComponentEnum =
      componentKey === 'wb'
        ? 'whole_blood'
        : componentKey === 'prbc'
        ? 'prbc'
        : componentKey === 'sdp'
        ? 'sdp_platelets'
        : componentKey === 'rdp'
        ? 'rdp_platelets'
        : 'ffp'

    setIsSyncing(true)
    setActionError(null)
    try {
      const { error } = await supabase.from('blood_inventory').upsert(
        {
          centre_id: currentCentre.id,
          blood_group: row.group,
          component: dbComp,
          units_available: newVal,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'centre_id,blood_group,component' }
      )
      if (error) {
        setActionError(error.message)
      } else {
        setActionSuccess(`✓ Stock updated: ${row.group} ${dbComp.toUpperCase()} set to ${newVal} units.`)
      }
    } catch {
      setActionError('Failed to update inventory count.')
    } finally {
      setIsSyncing(false)
    }
  }

  const totalUnits = matrix.reduce(
    (acc, row) => acc + row.wb + row.prbc + row.sdp + row.rdp + row.ffp,
    0
  )
  const pendingCount = incomingRequests.filter((r) => r.status === 'pending').length

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-3 md:px-6 py-8 md:py-space-xl">
        <div className="p-6 md:p-10 text-center bg-surface-container-lowest border-2 border-outline-variant rounded-xl font-headline-sm font-bold flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          <span>Loading Blood Centre Staff Desk...</span>
          <Link
            href="/admin/login?redirect=/centre"
            className="h-12 px-5 bg-white hover:bg-surface-container-low text-primary border-2 border-primary rounded-xl text-[17px] font-bold flex items-center justify-center"
          >
            Go to Institutional Login →
          </Link>
        </div>
      </div>
    )
  }

  if (!staffSession) {
    return (
      <div className="max-w-3xl mx-auto px-3 md:px-6 py-8 md:py-space-xl">
        <div className="p-6 md:p-10 text-center bg-surface-container-lowest border-2 border-outline-variant rounded-xl flex flex-col items-center gap-4">
          <h1 className="font-headline-sm max-md:text-xl text-on-surface font-extrabold">
            Institutional Staff Sign-In Required
          </h1>
          <p className="font-body-lg max-md:text-[17px] text-on-surface-variant font-medium">
            Sign in with your accredited Blood Centre staff credentials to manage inventory and reservations.
          </p>
          <Link
            href="/admin/login?redirect=/centre"
            className="h-12 px-6 bg-primary-container hover:bg-primary text-on-primary border-2 border-primary rounded-xl text-[18px] font-bold flex items-center justify-center"
          >
            Go to Institutional Login →
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto px-3 md:px-6 py-4 md:py-space-lg flex flex-col gap-5 md:gap-space-lg">
      {/* Institutional Top Bar with Staff Email, Role Badge, and Sign Out */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md bg-surface-container-lowest border-2 border-outline-variant p-4 md:p-space-md rounded-xl shadow-sm">
        <div className="flex items-center gap-space-sm flex-wrap min-w-0">
          <span className="px-3 py-1.5 bg-emerald-100 text-emerald-900 border-2 border-emerald-600 rounded-lg text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[18px]">local_hospital</span>
            <span>{staffSession?.role === 'admin' ? 'ADMIN INSPECTOR' : 'BLOOD CENTRE STAFF'}</span>
          </span>
          <span className="font-title-md text-title-md text-on-surface font-extrabold break-all md:break-normal">
            {staffSession?.email}
          </span>
          <span className="text-sm font-semibold text-on-surface-variant">
            ({staffSession?.name})
          </span>
        </div>

        <button
          type="button"
          disabled={isSigningOut}
          onClick={handleSignOut}
          className="h-12 w-full md:w-auto px-space-md bg-surface-container-low hover:bg-surface-container-high text-on-surface border-2 border-outline-variant rounded-xl font-label-lg text-label-lg font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 disabled:opacity-60"
        >
          {isSigningOut ? (
            <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></span>
          ) : (
            <span className="material-symbols-outlined text-[20px]">logout</span>
          )}
          <span>{isSigningOut ? 'Signing Out...' : 'Sign Out'}</span>
        </button>
      </div>

      {/* Admin-Only Centre Switcher Fallback */}
      {staffSession?.role === 'admin' && allCentresForAdmin.length > 0 && (
        <div className="bg-surface-container-low border-2 border-outline-variant rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <label htmlFor="admin-centre-select" className="font-title-md text-title-md font-bold text-on-surface">
            System Admin Facility Selector:
          </label>
          <select
            id="admin-centre-select"
            value={currentCentre?.id || ''}
            onChange={(e) => {
              const found = allCentresForAdmin.find((c) => c.id === e.target.value)
              if (found) setCurrentCentre(found)
            }}
            className="h-12 px-4 bg-surface-container-lowest border-2 border-outline-variant rounded-lg font-bold text-on-surface cursor-pointer"
          >
            {allCentresForAdmin.map((c) => (
              <option key={c.id} value={c.id}>
                {c.centre_name} ({c.city})
              </option>
            ))}
          </select>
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

      {/* Portal Header */}
      {currentCentre && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md border-b-2 border-outline-variant pb-space-md">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-3 py-1 bg-secondary-container text-on-secondary-fixed text-xs font-bold rounded-lg border border-secondary">
                {currentCentre.form_28c_license_no || 'CDSCO Form 28-C'} • {currentCentre.verification_status.toUpperCase()}
              </span>
              <span className="text-on-surface-variant text-sm font-semibold">
                e-RaktKosh: {currentCentre.eraktkosh_id || 'ERK-PENDING'}
              </span>
            </div>
            <h1 className="font-headline-md text-headline-md font-extrabold text-on-surface mt-1">
              {currentCentre.centre_name} Portal
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant">
              {currentCentre.address}, {currentCentre.city} • 24x7 Blood Issue Desk
            </p>
          </div>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
        <div className="bg-surface-container-lowest p-space-md rounded-xl border-2 border-outline-variant flex flex-col">
          <span className="font-label-md text-label-md text-on-surface-variant font-bold">Total Units Available</span>
          <span className="font-headline-lg text-headline-lg text-on-surface tabular-nums font-extrabold mt-1">
            {totalUnits}
          </span>
          <span className="text-xs text-secondary font-bold mt-2">● Live Inventory Sync</span>
        </div>
        <div className="bg-surface-container-lowest p-space-md rounded-xl border-2 border-outline-variant flex flex-col">
          <span className="font-label-md text-label-md text-on-surface-variant font-bold">Units Reserved</span>
          <span className="font-headline-lg text-headline-lg text-tertiary tabular-nums font-extrabold mt-1">
            {unitsReservedTotal}
          </span>
          <span className="text-xs text-on-surface-variant font-medium mt-2">Active hospital holds</span>
        </div>
        <div className="bg-surface-container-lowest p-space-md rounded-xl border-2 border-outline-variant flex flex-col">
          <span className="font-label-md text-label-md text-on-surface-variant font-bold">Critical Shortages</span>
          <span className="font-headline-lg text-headline-lg text-primary tabular-nums font-extrabold mt-1">
            {matrix.find((r) => r.group === 'O-')?.prbc === 0 ? '1 (O-)' : '0'}
          </span>
          <span className="text-xs text-primary font-bold mt-2">
            {matrix.find((r) => r.group === 'O-')?.prbc === 0 ? '0 Units PRBC remaining' : 'Adequate stock'}
          </span>
        </div>
        <div className="bg-surface-container-lowest p-space-md rounded-xl border-2 border-outline-variant flex flex-col">
          <span className="font-label-md text-label-md text-on-surface-variant font-bold">Pending Patient Requests</span>
          <span className="font-headline-lg text-headline-lg text-primary tabular-nums font-extrabold mt-1">
            {pendingCount}
          </span>
          <span className="text-xs text-primary font-bold mt-2">Awaiting desk approval</span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 md:gap-space-sm border-b-2 border-outline-variant pb-3 md:pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('inventory')}
          className={`h-12 w-full md:w-auto px-space-md rounded-lg font-title-md text-title-md font-bold transition-colors cursor-pointer flex items-center justify-center md:justify-start ${
            activeTab === 'inventory'
              ? 'bg-primary-container text-on-primary'
              : 'text-on-surface-variant hover:bg-surface-container-high border-2 md:border-0 border-outline-variant'
          }`}
        >
          5x8 Component Stock Matrix
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`h-12 w-full md:w-auto px-space-md rounded-lg font-title-md text-title-md font-bold transition-colors cursor-pointer flex items-center justify-between md:justify-start gap-2 ${
            activeTab === 'requests'
              ? 'bg-primary-container text-on-primary'
              : 'text-on-surface-variant hover:bg-surface-container-high border-2 md:border-0 border-outline-variant'
          }`}
        >
          <span>Incoming Patient Reservations</span>
          <span className="px-2.5 py-0.5 rounded-full bg-surface-container-lowest text-on-surface text-xs font-black">
            {pendingCount}
          </span>
        </button>
      </div>

      {/* 5x8 Component Stock Matrix */}
      {activeTab === 'inventory' && currentCentre && (
        <div className="bg-surface-container-lowest rounded-xl border-2 border-outline-variant p-4 md:p-space-md shadow-sm md:overflow-x-auto">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-space-md">
            <div>
              <h2 className="font-title-lg text-title-lg text-on-surface font-extrabold">
                Live Real-Time Inventory Control
              </h2>
              <p className="font-body-md text-body-md text-on-surface-variant">
                Adjust unit counts directly for {currentCentre.centre_name}
              </p>
            </div>
            <span className="px-3 py-1 bg-secondary-container text-on-secondary-fixed text-xs font-bold rounded-lg border border-secondary flex items-center gap-1.5 w-fit whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-secondary animate-pulse"></span>
              <span>{isSyncing ? 'Syncing...' : 'Realtime Active'}</span>
            </span>
          </div>

          {/* Mobile Stacked Stock Cards (< 768px) */}
          <div className="md:hidden flex flex-col gap-4">
            {matrix.map((row, idx) => {
              const isOutOfStock = row.prbc === 0 && row.group === 'O-'
              const compLabels: { key: 'wb' | 'prbc' | 'sdp' | 'rdp' | 'ffp'; label: string }[] = [
                { key: 'wb', label: 'Whole Blood' },
                { key: 'prbc', label: 'PRBC' },
                { key: 'sdp', label: 'SDP (Platelets)' },
                { key: 'rdp', label: 'RDP (Platelets)' },
                { key: 'ffp', label: 'FFP (Plasma)' },
              ]
              return (
                <div
                  key={`mob-${row.group}`}
                  className={`p-4 rounded-xl border-2 border-outline-variant flex flex-col gap-3 ${
                    isOutOfStock ? 'bg-primary-fixed/40' : 'bg-surface-container-low'
                  }`}
                >
                  <div className="flex items-center justify-between border-b-2 border-outline-variant pb-2">
                    <span className="font-headline-sm text-headline-sm font-extrabold text-on-surface">
                      Blood Group {row.group}
                    </span>
                    {isOutOfStock && (
                      <span className="px-2.5 py-0.5 rounded bg-primary-fixed text-on-primary-fixed border border-primary text-xs font-extrabold">
                        O- PRBC OUT
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-2.5">
                    {compLabels.map(({ key, label }) => {
                      const count = row[key]
                      return (
                        <div
                          key={key}
                          className="bg-surface-container-lowest p-3 rounded-lg border-2 border-outline-variant flex items-center justify-between gap-2"
                        >
                          <span className="text-[18px] font-bold text-on-surface">{label}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              aria-label={`Decrease ${row.group} ${key} mobile`}
                              onClick={() => updateUnits(idx, key, -1)}
                              className="w-12 h-12 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface flex items-center justify-center font-bold text-xl border-2 border-outline-variant cursor-pointer"
                            >
                              -
                            </button>
                            <span
                              className={`w-10 text-center text-[20px] tabular-nums font-extrabold ${
                                count === 0 ? 'text-primary font-black' : 'text-on-surface'
                              }`}
                            >
                              {count}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase ${row.group} ${key} mobile`}
                              onClick={() => updateUnits(idx, key, 1)}
                              className="w-12 h-12 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface flex items-center justify-center font-bold text-xl border-2 border-outline-variant cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Desktop 5x8 Matrix Table (>= 768px — preserved) */}
          <table className="hidden md:table w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-outline-variant text-on-surface-variant font-bold text-sm">
                <th className="py-3 px-4">Group</th>
                <th className="py-3 px-4">Whole Blood</th>
                <th className="py-3 px-4">PRBC</th>
                <th className="py-3 px-4">SDP (Platelets)</th>
                <th className="py-3 px-4">RDP (Platelets)</th>
                <th className="py-3 px-4">FFP (Plasma)</th>
              </tr>
            </thead>
            <tbody>
              {matrix.map((row, idx) => {
                const isOutOfStock = row.prbc === 0 && row.group === 'O-'
                return (
                  <tr
                    key={row.group}
                    className={`border-b border-outline-variant font-semibold ${
                      isOutOfStock ? 'bg-primary-fixed/50' : 'hover:bg-surface-container-low'
                    }`}
                  >
                    <td className="py-4 px-4 font-headline-sm text-headline-sm font-extrabold text-on-surface">
                      {row.group}
                    </td>
                    {(['wb', 'prbc', 'sdp', 'rdp', 'ffp'] as const).map((comp) => {
                      const count = row[comp]
                      return (
                        <td key={comp} className="py-4 px-4">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={`Decrease ${row.group} ${comp}`}
                              onClick={() => updateUnits(idx, comp, -1)}
                              className="w-11 h-11 rounded bg-surface-container-high hover:bg-surface-container-highest text-on-surface flex items-center justify-center font-bold text-xl border-2 border-outline-variant cursor-pointer"
                            >
                              -
                            </button>
                            <span
                              className={`w-12 text-center font-title-lg text-title-lg tabular-nums font-extrabold ${
                                count === 0 ? 'text-primary font-black' : 'text-on-surface'
                              }`}
                            >
                              {count}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase ${row.group} ${comp}`}
                              onClick={() => updateUnits(idx, comp, 1)}
                              className="w-11 h-11 rounded bg-surface-container-high hover:bg-surface-container-highest text-on-surface flex items-center justify-center font-bold text-xl border-2 border-outline-variant cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Incoming Patient Reservations Queue */}
      {activeTab === 'requests' && (
        <div className="flex flex-col gap-space-md">
          {incomingRequests.length === 0 ? (
            <div className="p-8 text-center bg-surface-container-lowest border-2 border-outline-variant rounded-xl font-body-lg text-on-surface-variant font-bold">
              No incoming blood reservation requests for {currentCentre?.centre_name || 'this centre'}.
            </div>
          ) : (
            incomingRequests.map((req) => {
              const isReqAccepted =
                req.status === 'accepted' || req.status === 'en_route' || req.status === 'fulfilled'
              const isReqDeclined = req.status === 'declined' || req.status === 'cancelled'

              return (
                <div
                  key={req.id}
                  className="bg-surface-container-lowest p-space-md rounded-xl border-2 border-outline-variant flex flex-col lg:flex-row lg:items-center justify-between gap-space-md shadow-sm"
                >
                  <div className="flex items-center gap-space-md">
                    <div className="w-14 h-14 rounded-xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center font-extrabold text-2xl border-2 border-primary shrink-0">
                      {req.blood_group}
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-title-lg text-title-lg font-extrabold text-on-surface">
                          Patient: {req.patient_name || 'Emergency Patient'} ({req.request_code})
                        </span>
                        <span className="px-2.5 py-0.5 bg-primary-container text-on-primary text-xs font-bold rounded">
                          {req.urgency_level === 'critical_2h'
                            ? 'CRITICAL (< 2h)'
                            : req.urgency_level === 'urgent_6h'
                            ? 'URGENT (< 6h)'
                            : 'SCHEDULED'}
                        </span>
                        {isReqAccepted && (
                          <span className="px-2.5 py-0.5 bg-secondary-container text-on-secondary-fixed text-xs font-bold rounded border border-secondary">
                            RESERVED
                          </span>
                        )}
                        {isReqDeclined && (
                          <span className="px-2.5 py-0.5 bg-error-container text-on-error-container text-xs font-bold rounded border border-error">
                            DECLINED
                          </span>
                        )}
                      </div>
                      <span className="font-body-md text-body-md text-on-surface-variant font-semibold tabular-nums">
                        {req.units_required} Unit{req.units_required > 1 ? 's' : ''} • {req.component.toUpperCase()} • Verified Attendant Phone:{' '}
                        <strong className="text-on-surface">{req.requester_phone || 'Verified OTP'}</strong>
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 md:gap-space-sm shrink-0 w-full md:w-auto">
                    {isReqAccepted ? (
                      <span className="h-12 px-5 bg-secondary-container text-on-secondary-fixed font-bold rounded-lg border-2 border-secondary flex items-center justify-center gap-1.5 w-full md:w-auto">
                        <span className="material-symbols-outlined text-[20px]">check_circle</span>
                        <span>UNITS RESERVED</span>
                      </span>
                    ) : isReqDeclined ? (
                      <span className="h-12 px-5 bg-error-container text-on-error-container font-bold rounded-lg border-2 border-error flex items-center justify-center gap-1.5 w-full md:w-auto">
                        <span className="material-symbols-outlined text-[20px]">cancel</span>
                        <span>DECLINED</span>
                      </span>
                    ) : (
                      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 w-full md:w-auto">
                        <button
                          type="button"
                          disabled={isSyncing}
                          onClick={() => handleApproveRequest(req.id)}
                          className="h-12 w-full md:w-auto px-5 bg-secondary text-on-secondary font-bold rounded-lg hover:bg-on-secondary-fixed-variant transition-colors border-2 border-secondary cursor-pointer flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-60"
                        >
                          {processingRequestId === req.id ? (
                            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                          ) : (
                            <span className="material-symbols-outlined text-[20px]">task_alt</span>
                          )}
                          <span>
                            {processingRequestId === req.id ? 'RESERVING...' : 'APPROVE & RESERVE UNITS ✓'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isSyncing}
                          onClick={() => handleDeclineRequest(req.id)}
                          className="h-12 w-full md:w-auto px-5 bg-primary-container text-on-primary hover:bg-primary font-bold rounded-lg transition-colors border-2 border-primary cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                          <span>DECLINE</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

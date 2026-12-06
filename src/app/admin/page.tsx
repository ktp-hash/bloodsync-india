'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '@/lib/supabase/client'
import type { Database } from '@/types/database.types'

type VerificationStatus = Database['public']['Enums']['verification_status']

interface BloodCentreRecord {
  id: string
  centre_name: string
  institution_type: string
  city: string
  form_28c_license_no: string | null
  sbtc_noc_no: string | null
  eraktkosh_id: string | null
  license_valid_until: string | null
  verification_status: VerificationStatus
}

interface AuditLogRow {
  id: number
  actor_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  created_at: string
}

interface OversightSummary {
  totalUnitsSystemWide: number
  totalRequestsCount: number
  pendingRequestsCount: number
  acceptedRequestsCount: number
}

export default function AdminVerificationPage() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'licensing' | 'oversight'>('licensing')
  const [activeFilter, setActiveFilter] = useState<VerificationStatus>('verified')
  const [centres, setCentres] = useState<BloodCentreRecord[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([])
  const [oversight, setOversight] = useState<OversightSummary>({
    totalUnitsSystemWide: 0,
    totalRequestsCount: 0,
    pendingRequestsCount: 0,
    acceptedRequestsCount: 0,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [actionMsg, setActionMsg] = useState<string | null>(null)
  const [staffSession, setStaffSession] = useState<{ uid: string; email: string; name: string } | null>(null)

  const checkAuthAndLoad = useCallback(async () => {
    setIsLoading(true)
    try {
      const authResult = await Promise.race([
        supabase.auth.getUser(),
        new Promise<{ data: { user: null } }>((resolve) =>
          setTimeout(() => resolve({ data: { user: null } }), 3000)
        ),
      ])
      const user = authResult?.data?.user || null

      if (!user) {
        router.replace('/admin/login?redirect=/admin')
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role, full_name, email')
        .eq('id', user.id)
        .maybeSingle()

      const role = profile?.role || (user.user_metadata?.role as string) || null
      if (role !== 'admin') {
        router.replace('/admin/login')
        return
      }

      setStaffSession({
        uid: user.id,
        email: profile?.email || user.email || '',
        name: profile?.full_name || 'System Admin',
      })

      const [centresRes, invRes, reqRes, auditRes] = await Promise.all([
        supabase.from('blood_centres').select('*').order('centre_name', { ascending: true }),
        supabase.from('blood_inventory').select('units_available'),
        supabase.from('emergency_requests').select('status'),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(20),
      ])

      if (centresRes.data) {
        setCentres(centresRes.data as BloodCentreRecord[])
      }

      const totalUnits = (invRes.data || []).reduce((sum, r) => sum + (r.units_available || 0), 0)
      const allReqs = reqRes.data || []
      setOversight({
        totalUnitsSystemWide: totalUnits,
        totalRequestsCount: allReqs.length,
        pendingRequestsCount: allReqs.filter((r) => r.status === 'pending').length,
        acceptedRequestsCount: allReqs.filter((r) => r.status === 'accepted').length,
      })

      if (auditRes.data) {
        setAuditLogs(auditRes.data as AuditLogRow[])
      }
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

    checkAuthAndLoad().finally(() => {
      clearTimeout(safetyTimer)
    })

    return () => clearTimeout(safetyTimer)
  }, [checkAuthAndLoad])

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    document.cookie = 'bloodsync_role=; path=/; max-age=0'
    document.cookie = 'bloodsync_email=; path=/; max-age=0'
    document.cookie = 'bloodsync_name=; path=/; max-age=0'
    localStorage.removeItem('bloodsync_session')
    router.push('/admin/login')
  }

  const handleUpdateStatus = async (centreId: string, newStatus: VerificationStatus) => {
    if (!staffSession?.uid) return
    setActionMsg(null)

    const actionName = newStatus === 'verified' ? 'APPROVE_FORM_28C' : 'FLAG_FOR_REAUDIT'
    const nowIso = new Date().toISOString()

    // 1. Update blood_centres status
    const { error: updateErr } = await supabase
      .from('blood_centres')
      .update({
        verification_status: newStatus,
        verified_by_admin_id: newStatus === 'verified' ? staffSession.uid : null,
        verified_at: newStatus === 'verified' ? nowIso : null,
      })
      .eq('id', centreId)

    if (updateErr) {
      setActionMsg(`Error updating status: ${updateErr.message}`)
      return
    }

    // 2. Write immutable audit log record to public.audit_logs
    const { error: auditErr } = await supabase.from('audit_logs').insert({
      actor_id: staffSession.uid,
      action: actionName,
      entity_type: 'blood_centres',
      entity_id: centreId,
      metadata: {
        target_table: 'blood_centres',
        target_id: centreId,
        new_status: newStatus,
        timestamp: nowIso,
      },
    })

    if (auditErr) {
      setActionMsg(`Status updated, but audit log write failed: ${auditErr.message}`)
    } else {
      setActionMsg(
        `Action recorded: ${actionName} logged to compliance audit trail.`
      )
    }

    await checkAuthAndLoad()
  }

  const filtered = centres.filter((c) => {
    if (activeFilter === 'under_review') {
      return (
        c.verification_status === 'pending' ||
        c.verification_status === 'under_review' ||
        c.verification_status === 'unverified'
      )
    }
    return c.verification_status === activeFilter
  })

  if (!isLoading && !staffSession) {
    return (
      <div className="max-w-3xl mx-auto px-3 md:px-6 py-8 md:py-space-xl">
        <div className="p-6 md:p-10 text-center bg-surface-container-lowest border-2 border-outline-variant rounded-xl flex flex-col items-center gap-4">
          <h1 className="font-headline-sm max-md:text-xl text-on-surface font-extrabold">
            System Admin Sign-In Required
          </h1>
          <p className="font-body-lg max-md:text-[17px] text-on-surface-variant font-medium">
            Sign in with authorized CDSCO &amp; SBTC System Admin credentials to continue.
          </p>
          <Link
            href="/admin/login?redirect=/admin"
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
      {/* Institutional Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md bg-surface-container-lowest border-2 border-outline-variant p-4 md:p-space-md rounded-xl shadow-sm">
        <div className="flex items-center gap-space-sm flex-wrap min-w-0">
          <span className="px-3 py-1.5 bg-amber-100 text-amber-900 border-2 border-amber-600 rounded-lg text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[18px]">shield_person</span>
            <span>SYSTEM ADMIN</span>
          </span>
          <span className="font-title-md text-title-md text-on-surface font-extrabold break-all md:break-normal">
            {staffSession?.email || 'Authenticating...'}
          </span>
          <span className="text-sm font-semibold text-on-surface-variant">
            ({staffSession?.name || 'Admin'})
          </span>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="h-12 w-full md:w-auto px-space-md bg-surface-container-low hover:bg-surface-container-high text-on-surface border-2 border-outline-variant rounded-xl font-label-lg text-label-lg font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
        >
          <span className="material-symbols-outlined text-[20px]">logout</span>
          <span>Sign Out</span>
        </button>
      </div>

      <div className="border-b-2 border-outline-variant pb-space-md">
        <span className="px-3 py-1 bg-primary-fixed text-on-primary-fixed text-xs font-bold rounded-lg border border-primary">
          Platform Verifier Access • Audit Trail Active
        </span>
        <h1 className="font-headline-md text-headline-md font-extrabold text-on-surface mt-1">
          CDSCO &amp; SBTC Regulatory Licensing Verification Portal
        </h1>
        <p className="font-body-md text-body-md text-on-surface-variant font-medium">
          Authoritative oversight for Form 28-C licenses, Schedule K approvals, and national stock oversight.
        </p>
      </div>

      {actionMsg && (
        <div className="p-4 bg-secondary-container text-on-secondary-fixed border-2 border-secondary rounded-xl font-bold">
          {actionMsg}
        </div>
      )}

      {/* Main Portal Mode Tabs */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 md:gap-space-sm border-b-2 border-outline-variant pb-3 md:pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('licensing')}
          className={`h-12 w-full md:w-auto px-space-md rounded-lg font-title-md text-title-md font-bold transition-colors cursor-pointer flex items-center justify-center md:justify-start ${
            activeTab === 'licensing'
              ? 'bg-primary-container text-on-primary'
              : 'text-on-surface-variant hover:bg-surface-container-high border-2 md:border-0 border-outline-variant'
          }`}
        >
          License Verification Queue ({centres.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('oversight')}
          className={`h-12 w-full md:w-auto px-space-md rounded-lg font-title-md text-title-md font-bold transition-colors cursor-pointer flex items-center justify-center md:justify-start ${
            activeTab === 'oversight'
              ? 'bg-primary-container text-on-primary'
              : 'text-on-surface-variant hover:bg-surface-container-high border-2 md:border-0 border-outline-variant'
          }`}
        >
          Platform Oversight &amp; Audit Logs ({auditLogs.length})
        </button>
      </div>

      {activeTab === 'licensing' ? (
        <>
          {/* Status Filter Tabs */}
          <div className="flex flex-col md:flex-row md:flex-wrap items-stretch md:items-center gap-2 md:gap-space-sm">
            {(['verified', 'under_review', 'license_expired'] as const).map((status) => {
              const count = centres.filter((c) =>
                status === 'under_review'
                  ? c.verification_status === 'pending' ||
                    c.verification_status === 'under_review' ||
                    c.verification_status === 'unverified'
                  : c.verification_status === status
              ).length

              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setActiveFilter(status)}
                  className={`h-12 w-full md:w-auto px-space-md rounded-lg font-title-md text-title-md font-bold transition-colors cursor-pointer border-2 flex items-center justify-center md:justify-start ${
                    activeFilter === status
                      ? 'bg-primary-container text-on-primary border-primary shadow-sm'
                      : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container-high'
                  }`}
                >
                  {status === 'under_review'
                    ? `Pending / Under Review (${count})`
                    : status === 'verified'
                    ? `Verified Centres (${count})`
                    : `License Expired (${count})`}
                </button>
              )
            })}
          </div>

          {/* Verification Queue */}
          <div className="flex flex-col gap-space-md">
            {isLoading ? (
              <div className="p-8 text-center bg-surface-container-lowest border-2 border-outline-variant rounded-xl font-body-lg text-on-surface-variant font-bold">
                Loading licensed blood centres...
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-8 text-center bg-surface-container-lowest border-2 border-outline-variant rounded-xl font-body-lg text-on-surface-variant font-bold">
                No blood centres currently with status: {activeFilter}.
              </div>
            ) : (
              filtered.map((org) => (
                <div
                  key={org.id}
                  className="bg-surface-container-lowest p-4 md:p-space-lg rounded-xl border-2 border-outline-variant shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-space-md"
                >
                  <div className="flex flex-col gap-1.5 md:gap-1 w-full md:w-auto">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-title-lg text-title-lg font-extrabold text-on-surface">{org.centre_name}</h3>
                      <span className="px-2.5 py-0.5 rounded text-xs font-bold bg-surface-container-high text-on-surface">
                        {org.institution_type}
                      </span>
                      <span className="text-xs font-semibold text-on-surface-variant">({org.city})</span>
                    </div>
                    <div className="grid grid-cols-1 md:flex md:flex-wrap items-start md:items-center gap-1 md:gap-x-4 md:gap-y-1 text-sm text-on-surface-variant font-medium">
                      <span>Form 28-C: <strong>{org.form_28c_license_no || 'Pending'}</strong></span>
                      <span>SBTC NOC: <strong>{org.sbtc_noc_no || 'Pending'}</strong></span>
                      <span>e-RaktKosh ID: <strong>{org.eraktkosh_id || 'ERK-PENDING'}</strong></span>
                      <span>Valid Until: <strong className="tabular-nums">{org.license_valid_until || 'Pending'}</strong></span>
                    </div>
                  </div>

                  <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 md:gap-space-sm shrink-0 w-full md:w-auto">
                    {org.verification_status !== 'verified' ? (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(org.id, 'verified')}
                        className="h-12 w-full md:w-auto px-space-md bg-secondary text-on-secondary rounded-lg font-label-lg text-label-lg font-bold hover:bg-on-secondary-fixed-variant transition-colors border-2 border-secondary cursor-pointer shadow-sm flex items-center justify-center"
                      >
                        Approve Form 28-C
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(org.id, 'under_review')}
                        className="h-12 w-full md:w-auto px-space-md bg-surface-container-high hover:bg-surface-container-highest text-on-surface rounded-lg font-label-lg text-label-lg font-bold transition-colors border-2 border-outline-variant cursor-pointer flex items-center justify-center"
                      >
                        Flag for Re-Audit
                      </button>
                    )}
                    <Link
                      href="/centre"
                      className="h-12 w-full md:w-auto px-space-md bg-surface-container-low hover:bg-surface-container-high text-on-surface rounded-lg font-label-lg text-label-lg font-bold transition-colors border-2 border-outline-variant flex items-center justify-center"
                    >
                      Inspect Matrix
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-space-lg">
          {/* System-Wide KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
            <div className="bg-surface-container-lowest p-space-md rounded-xl border-2 border-outline-variant">
              <span className="font-label-md text-label-md text-on-surface-variant font-bold">Total Blood Centres</span>
              <div className="font-headline-lg text-headline-lg font-extrabold text-on-surface tabular-nums mt-1">
                {centres.length}
              </div>
            </div>
            <div className="bg-surface-container-lowest p-space-md rounded-xl border-2 border-outline-variant">
              <span className="font-label-md text-label-md text-on-surface-variant font-bold">System-Wide Stock Units</span>
              <div className="font-headline-lg text-headline-lg font-extrabold text-secondary tabular-nums mt-1">
                {oversight.totalUnitsSystemWide}
              </div>
            </div>
            <div className="bg-surface-container-lowest p-space-md rounded-xl border-2 border-outline-variant">
              <span className="font-label-md text-label-md text-on-surface-variant font-bold">Pending Requests</span>
              <div className="font-headline-lg text-headline-lg font-extrabold text-primary tabular-nums mt-1">
                {oversight.pendingRequestsCount}
              </div>
            </div>
            <div className="bg-surface-container-lowest p-space-md rounded-xl border-2 border-outline-variant">
              <span className="font-label-md text-label-md text-on-surface-variant font-bold">Fulfilled / Accepted</span>
              <div className="font-headline-lg text-headline-lg font-extrabold text-secondary tabular-nums mt-1">
                {oversight.acceptedRequestsCount}
              </div>
            </div>
          </div>

          {/* Immutable Compliance Audit Logs */}
          <div className="bg-surface-container-lowest border-2 border-outline-variant rounded-xl p-4 md:p-space-lg">
            <h2 className="font-title-lg text-title-lg font-extrabold text-on-surface mb-4">
              Immutable Compliance Audit Logs (`public.audit_logs`)
            </h2>
            {auditLogs.length === 0 ? (
              <p className="font-body-md text-body-md text-on-surface-variant">
                No compliance actions logged yet. Approve or flag a Blood Centre license to generate an audit record.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-4 bg-surface-container-low border-2 border-outline-variant rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-2"
                  >
                    <div className="flex flex-wrap items-center gap-2 md:gap-3 min-w-0">
                      <span className="px-2.5 py-1 rounded bg-secondary-container text-on-secondary-fixed text-xs font-extrabold shrink-0">
                        {log.action}
                      </span>
                      <span className="font-bold text-on-surface break-all md:break-normal">
                        {log.entity_type} ({log.entity_id})
                      </span>
                    </div>
                    <span className="text-sm text-on-surface-variant tabular-nums font-semibold">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

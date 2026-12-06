'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'

export default function RequestsIndexPage() {
  const router = useRouter()
  const [isChecking, setIsChecking] = useState(true)
  const [lookupCode, setLookupCode] = useState('')
  const [lookupError, setLookupError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const safetyTimer = setTimeout(() => {
      if (active) setIsChecking(false)
    }, 3000)

    async function checkBrowserActiveRequest() {
      try {
        const activeId = localStorage.getItem('bloodsync_active_request_id')
        if (!activeId) {
          if (active) setIsChecking(false)
          return
        }

        const { data: row } = await supabase
          .from('emergency_requests')
          .select('id, status')
          .eq('id', activeId)
          .maybeSingle()

        if (!row || row.status === 'fulfilled' || row.status === 'cancelled' || row.status === 'expired') {
          localStorage.removeItem('bloodsync_active_request_id')
          localStorage.removeItem('bloodsync_active_request_code')
          if (active) setIsChecking(false)
          return
        }

        router.replace(`/requests/${row.id}`)
      } catch {
        if (active) setIsChecking(false)
      } finally {
        clearTimeout(safetyTimer)
      }
    }

    checkBrowserActiveRequest()
    return () => {
      active = false
      clearTimeout(safetyTimer)
    }
  }, [router])

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setLookupError(null)
    const clean = lookupCode.trim().replace(/^#/, '').toUpperCase()
    if (!clean) {
      setLookupError('Please enter a Request Reference Code (for example, REQ-1234).')
      return
    }
    router.push(`/requests/${encodeURIComponent(clean)}`)
  }

  if (isChecking) {
    return (
      <div className="max-w-3xl mx-auto px-3 md:px-6 py-8 md:py-space-xl">
        <div className="bg-surface-container-lowest border-2 border-outline-variant rounded-xl p-6 md:p-10 text-center flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          <p className="font-title-md text-title-md text-on-surface font-bold">
            Checking active dispatch tracker...
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto px-3 md:px-6 py-6 md:py-space-xl">
      <div className="bg-surface-container-lowest border-2 border-outline-variant rounded-2xl p-5 md:p-10 shadow-sm flex flex-col gap-5 md:gap-6">
        <div className="w-14 h-14 rounded-2xl bg-surface-container-low border-2 border-outline-variant flex items-center justify-center text-primary">
          <span className="material-symbols-outlined text-[32px]">track_changes</span>
        </div>

        <div className="flex flex-col gap-2">
          <h1 className="font-headline-md text-headline-md max-md:text-2xl text-on-surface font-extrabold leading-tight">
            No Active Blood Request Yet
          </h1>
          <p className="font-body-lg text-body-lg max-md:text-[17px] text-on-surface-variant font-medium leading-relaxed">
            Search live blood bank inventory or alert verified voluntary donors to start tracking a dispatch request.
          </p>
        </div>

        <Link
          href="/"
          className="min-h-[52px] h-[54px] px-6 bg-primary-container hover:bg-primary text-on-primary border-2 border-primary rounded-xl font-title-md text-[18px] font-extrabold flex items-center justify-center gap-2 transition-colors shadow-sm text-center"
        >
          <span>Search Live Blood Stock →</span>
        </Link>

        <div className="pt-4 border-t-2 border-outline-variant flex flex-col gap-3">
          <label
            htmlFor="lookup-request-code"
            className="font-title-md text-title-md max-md:text-[17px] text-on-surface font-bold"
          >
            Have a Request Reference Code? (e.g., REQ-XXXX)
          </label>

          {lookupError && (
            <div role="alert" className="p-3 bg-error-container text-on-error-container border-2 border-error rounded-lg font-bold text-sm">
              {lookupError}
            </div>
          )}

          <form onSubmit={handleLookupSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="lookup-request-code"
              type="text"
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
              placeholder="REQ-XXXX"
              className="flex-1 h-12 px-4 bg-surface-container-low border-2 border-[#CBD5E1] rounded-xl font-body-lg max-md:text-[17px] text-on-surface font-bold uppercase tabular-nums focus:outline-none focus:border-primary"
            />
            <button
              type="submit"
              className="h-12 px-6 bg-white hover:bg-surface-container-high text-on-surface border-2 border-[#CBD5E1] rounded-xl font-title-md text-[18px] font-bold flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              Track Code
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

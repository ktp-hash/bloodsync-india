'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'

interface ActiveUserSession {
  role: string
  email: string
  name: string
}

export const Header: React.FC = () => {
  const pathname = usePathname()
  const [userSession, setUserSession] = useState<ActiveUserSession | null>(null)
  const [lastRequestPath, setLastRequestPath] = useState('/requests')
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)

  const syncSession = useCallback(async () => {
    const activeReqId = localStorage.getItem('bloodsync_active_request_id')
    if (activeReqId) {
      setLastRequestPath(`/requests/${activeReqId}`)
    } else {
      setLastRequestPath('/requests')
    }

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('role, full_name, email')
          .eq('id', user.id)
          .maybeSingle()

        const role =
          profile?.role ||
          (user.user_metadata?.role as string) ||
          'requester'
        const name = profile?.full_name || user.email || 'Verified User'

        setUserSession({
          role,
          email: profile?.email || user.email || '',
          name,
        })
        return
      }
    } catch {
      // Fall through to null
    }

    setUserSession(null)
  }, [])

  useEffect(() => {
    // Immediate optimistic hydration from local session while Supabase validates JWT
    try {
      const hasSbCookie = document.cookie.includes('sb-')
      const cached = localStorage.getItem('bloodsync_session')
      if (hasSbCookie && cached) {
        const parsed = JSON.parse(cached) as Partial<ActiveUserSession>
        if (parsed?.role && parsed?.email) {
          setUserSession({
            role: parsed.role,
            email: parsed.email,
            name: parsed.name || parsed.email,
          })
        }
      }
    } catch {
      // Ignore cache parse error
    }

    syncSession()

    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      syncSession()
    })

    return () => {
      listener.subscription.unsubscribe()
    }
  }, [pathname, syncSession])

  useEffect(() => {
    setIsMobileMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!isMobileMenuOpen) return
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobileMenuOpen(false)
      }
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [isMobileMenuOpen])

  const handleSignOut = async () => {
    setIsSigningOut(true)
    setIsMobileMenuOpen(false)
    try {
      const wasInstitutional =
        userSession?.role === 'admin' || userSession?.role === 'blood_centre'

      await supabase.auth.signOut()
      document.cookie = 'bloodsync_role=; path=/; max-age=0'
      document.cookie = 'bloodsync_email=; path=/; max-age=0'
      document.cookie = 'bloodsync_name=; path=/; max-age=0'
      localStorage.removeItem('bloodsync_session')
      setUserSession(null)

      window.location.assign(wasInstitutional ? '/admin/login' : '/')
    } finally {
      setIsSigningOut(false)
    }
  }

  const navLinks = [
    { name: 'Search Blood', path: '/', icon: 'search' },
    { name: 'Request Tracker', path: lastRequestPath, matchPrefix: '/requests', icon: 'track_changes' },
    { name: 'Donor Portal', path: '/donor', icon: 'volunteer_activism' },
    { name: 'Centre Portal', path: '/centre', icon: 'local_hospital' },
    { name: 'Admin CDSCO', path: '/admin', icon: 'shield_person' },
  ]

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'admin':
        return {
          label: 'ADMIN',
          icon: 'shield_person',
          classes: 'bg-amber-100 text-amber-900 border-amber-600',
        }
      case 'blood_centre':
        return {
          label: 'CENTRE',
          icon: 'local_hospital',
          classes: 'bg-emerald-100 text-emerald-900 border-emerald-600',
        }
      case 'donor':
        return {
          label: 'DONOR',
          icon: 'volunteer_activism',
          classes: 'bg-secondary-container text-on-secondary-fixed border-secondary',
        }
      default:
        return {
          label: 'PATIENT',
          icon: 'person',
          classes: 'bg-primary-fixed text-on-primary-fixed border-primary',
        }
    }
  }

  const isInstitutionalStaff =
    userSession?.role === 'admin' || userSession?.role === 'blood_centre'
  const isAdmin = userSession?.role === 'admin'

  return (
    <header className="fixed top-0 left-0 right-0 w-full z-50 bg-surface-container-lowest border-b-2 border-outline-variant">
      <div className="h-20 max-w-7xl mx-auto px-3 py-3 md:px-6 md:py-0 flex items-center justify-between gap-2 md:gap-3">
        {/* Brand / Logo */}
        <Link
          href="/"
          className="flex items-center gap-2 md:gap-2.5 min-w-0 shrink-0"
        >
          <div className="w-9 h-9 md:w-10 md:h-10 rounded-lg bg-primary-container flex items-center justify-center text-on-primary font-black text-xl md:text-2xl shadow-sm shrink-0">
            🩸
          </div>
          <span className="text-[19px] sm:text-xl font-bold md:font-headline-sm md:text-headline-sm text-on-surface tracking-tight whitespace-nowrap">
            BloodSync India
          </span>
        </Link>

        {/* Desktop Navigation (md:flex) */}
        <nav className="hidden md:flex items-center gap-1 lg:gap-1.5 whitespace-nowrap">
          {navLinks.map((link) => {
            const prefix = 'matchPrefix' in link && link.matchPrefix ? link.matchPrefix : link.path
            const isActive = pathname === link.path || (prefix !== '/' && pathname.startsWith(prefix))
            return (
              <Link
                key={link.path}
                href={link.path}
                prefetch={link.path === '/' ? undefined : false}
                className={`px-2 lg:px-3 py-2 font-label-md text-label-md rounded-lg transition-colors border-2 whitespace-nowrap ${
                  isActive
                    ? 'bg-primary-container text-on-primary border-primary font-bold shadow-sm'
                    : 'text-on-surface-variant hover:bg-surface-container-low border-transparent hover:border-outline-variant font-semibold'
                }`}
              >
                {link.name}
              </Link>
            )
          })}
        </nav>

        {/* Desktop Location & Universal Session Controls */}
        <div className="hidden md:flex items-center gap-2 shrink-0 whitespace-nowrap">
          <div className="hidden xl:flex items-center gap-1.5 px-3 py-2 bg-surface-container-low border-2 border-outline-variant rounded-lg whitespace-nowrap">
            <span className="material-symbols-outlined text-primary text-[18px]">location_on</span>
            <span className="font-label-lg text-label-lg text-on-surface tabular-nums font-bold">
              Bengaluru, 560038
            </span>
          </div>

          {userSession ? (
            <div className="flex items-center gap-2 whitespace-nowrap">
              {(() => {
                const badge = getRoleBadge(userSession.role)
                return (
                  <span
                    className={`px-2.5 py-2 rounded-lg border-2 font-label-md text-label-md font-extrabold uppercase tracking-wide flex items-center gap-1 whitespace-nowrap ${badge.classes}`}
                  >
                    <span className="material-symbols-outlined text-[16px]">{badge.icon}</span>
                    <span>{badge.label}</span>
                  </span>
                )
              })()}
              <button
                type="button"
                disabled={isSigningOut}
                onClick={handleSignOut}
                className="h-12 px-4 bg-surface-container-low hover:bg-surface-container-high text-on-surface rounded-lg border-2 border-outline-variant font-label-lg text-label-lg font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 disabled:opacity-60"
              >
                {isSigningOut && (
                  <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></span>
                )}
                <span>{isSigningOut ? 'Signing Out...' : 'Sign Out'}</span>
              </button>
            </div>
          ) : (
            <Link
              href="/admin/login"
              className="h-12 px-3 lg:px-4 bg-surface-container-lowest hover:bg-surface-container-low border-2 border-primary text-primary rounded-lg flex items-center gap-1.5 font-label-lg text-label-lg font-extrabold transition-colors shadow-sm whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[20px]">lock</span>
              <span>Hospital / Admin Login</span>
            </Link>
          )}
        </div>

        {/* Mobile 48px+ Menu Toggle (< 768px) */}
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen((prev) => !prev)}
          aria-expanded={isMobileMenuOpen}
          aria-controls="mobile-nav-drawer"
          aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="md:hidden h-12 min-w-[48px] px-3 bg-white hover:bg-surface-container-high text-on-surface border-2 border-[#CBD5E1] rounded-xl text-[18px] font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-[22px]">
            {isMobileMenuOpen ? 'close' : 'menu'}
          </span>
          <span>{isMobileMenuOpen ? 'Close' : 'Menu'}</span>
        </button>
      </div>

      {/* Mobile Full-Width Navigation Drawer (< 768px) */}
      {isMobileMenuOpen && (
        <nav
          id="mobile-nav-drawer"
          aria-label="Mobile navigation"
          className="md:hidden w-full bg-surface-container-lowest border-t-2 border-b-2 border-outline-variant px-4 py-5 flex flex-col gap-3 shadow-xl max-h-[calc(100vh-5rem)] overflow-y-auto"
        >
          {userSession && (
            <div className="p-3.5 bg-surface-container-low border-2 border-outline-variant rounded-xl flex items-center justify-between gap-2">
              <div className="min-w-0 flex flex-col">
                <span className="text-xs font-extrabold uppercase tracking-wide text-on-surface-variant">
                  Signed In
                </span>
                <span className="text-[18px] font-extrabold text-on-surface truncate">
                  {userSession.email || userSession.name}
                </span>
              </div>
              {(() => {
                const badge = getRoleBadge(userSession.role)
                return (
                  <span
                    className={`px-2.5 py-1.5 rounded-lg border-2 text-xs font-extrabold uppercase tracking-wide flex items-center gap-1 shrink-0 ${badge.classes}`}
                  >
                    <span className="material-symbols-outlined text-[16px]">{badge.icon}</span>
                    <span>{badge.label}</span>
                  </span>
                )
              })()}
            </div>
          )}

          <Link
            href="/"
            onClick={() => setIsMobileMenuOpen(false)}
            className={`min-h-[52px] px-4 py-3 rounded-xl border-2 text-[18px] font-bold flex items-center justify-between transition-colors ${
              pathname === '/'
                ? 'bg-primary-container text-on-primary border-primary'
                : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[22px]">search</span>
              <span>Search Blood</span>
            </span>
            <span className="material-symbols-outlined text-[20px]">chevron_right</span>
          </Link>

          <Link
            href={lastRequestPath}
            onClick={() => setIsMobileMenuOpen(false)}
            className={`min-h-[52px] px-4 py-3 rounded-xl border-2 text-[18px] font-bold flex items-center justify-between transition-colors ${
              pathname.startsWith('/requests')
                ? 'bg-primary-container text-on-primary border-primary'
                : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[22px]">track_changes</span>
              <span>Request Tracker</span>
            </span>
            <span className="material-symbols-outlined text-[20px]">chevron_right</span>
          </Link>

          <Link
            href="/donor"
            prefetch={false}
            onClick={() => setIsMobileMenuOpen(false)}
            className={`min-h-[52px] px-4 py-3 rounded-xl border-2 text-[18px] font-bold flex items-center justify-between transition-colors ${
              pathname.startsWith('/donor')
                ? 'bg-primary-container text-on-primary border-primary'
                : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[22px]">volunteer_activism</span>
              <span>Donor Portal</span>
            </span>
            <span className="material-symbols-outlined text-[20px]">chevron_right</span>
          </Link>

          {isInstitutionalStaff && (
            <Link
              href="/centre"
              prefetch={false}
              onClick={() => setIsMobileMenuOpen(false)}
              className={`min-h-[52px] px-4 py-3 rounded-xl border-2 text-[18px] font-bold flex items-center justify-between transition-colors ${
                pathname.startsWith('/centre')
                  ? 'bg-primary-container text-on-primary border-primary'
                  : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[22px]">local_hospital</span>
                <span>Centre Portal</span>
              </span>
              <span className="material-symbols-outlined text-[20px]">chevron_right</span>
            </Link>
          )}

          {isAdmin && (
            <Link
              href="/admin"
              prefetch={false}
              onClick={() => setIsMobileMenuOpen(false)}
              className={`min-h-[52px] px-4 py-3 rounded-xl border-2 text-[18px] font-bold flex items-center justify-between transition-colors ${
                pathname === '/admin'
                  ? 'bg-primary-container text-on-primary border-primary'
                  : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[22px]">shield_person</span>
                <span>Admin CDSCO</span>
              </span>
              <span className="material-symbols-outlined text-[20px]">chevron_right</span>
            </Link>
          )}

          {userSession ? (
            <button
              type="button"
              disabled={isSigningOut}
              onClick={handleSignOut}
              className="min-h-[52px] w-full px-4 py-3 bg-primary-container hover:bg-primary text-on-primary border-2 border-primary rounded-xl text-[18px] font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[22px]">logout</span>
              <span>{isSigningOut ? 'Signing Out...' : 'Sign Out'}</span>
            </button>
          ) : (
            <Link
              href="/admin/login"
              onClick={() => setIsMobileMenuOpen(false)}
              className="min-h-[52px] px-4 py-3 bg-surface-container-lowest hover:bg-surface-container-low text-primary border-2 border-primary rounded-xl text-[18px] font-extrabold flex items-center justify-between transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[22px]">lock</span>
                <span>Hospital / Admin Login</span>
              </span>
              <span className="material-symbols-outlined text-[20px]">chevron_right</span>
            </Link>
          )}
        </nav>
      )}
    </header>
  )
}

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
  const [lastRequestPath, setLastRequestPath] = useState('/requests/latest')
  const [isSigningOut, setIsSigningOut] = useState(false)

  const syncSession = useCallback(async () => {
    const savedReq = localStorage.getItem('bloodsync_last_request_path')
    if (savedReq) {
      setLastRequestPath(savedReq)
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
    syncSession()

    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      syncSession()
    })

    return () => {
      listener.subscription.unsubscribe()
    }
  }, [pathname, syncSession])

  const handleSignOut = async () => {
    setIsSigningOut(true)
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
    { name: 'Search Blood', path: '/' },
    { name: 'Request Tracker', path: lastRequestPath, matchPrefix: '/requests' },
    { name: 'Donor Portal', path: '/donor' },
    { name: 'Centre Portal', path: '/centre' },
    { name: 'Admin CDSCO', path: '/admin' },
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

  return (
    <header className="fixed top-0 w-full z-50 bg-surface-container-lowest border-b-2 border-outline-variant">
      <div className="h-20 max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
        {/* Brand / Logo */}
        <Link href="/" className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
          <div className="w-10 h-10 rounded-lg bg-primary-container flex items-center justify-center text-on-primary font-black text-2xl shadow-sm">
            🩸
          </div>
          <span className="font-headline-sm text-headline-sm text-on-surface tracking-tight font-extrabold whitespace-nowrap">
            BloodSync India
          </span>
        </Link>

        {/* Navigation (single line) */}
        <nav className="hidden lg:flex items-center gap-1.5 whitespace-nowrap">
          {navLinks.map((link) => {
            const prefix = 'matchPrefix' in link && link.matchPrefix ? link.matchPrefix : link.path
            const isActive = pathname === link.path || (prefix !== '/' && pathname.startsWith(prefix))
            return (
              <Link
                key={link.path}
                href={link.path}
                prefetch={link.path === '/' ? undefined : false}
                className={`px-3 py-2 font-label-md text-label-md rounded-lg transition-colors border-2 whitespace-nowrap ${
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

        {/* Location & Universal Session Controls */}
        <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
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
              className="h-12 px-4 bg-surface-container-lowest hover:bg-surface-container-low border-2 border-primary text-primary rounded-lg flex items-center gap-1.5 font-label-lg text-label-lg font-extrabold transition-colors shadow-sm whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[20px]">lock</span>
              <span>Hospital / Admin Login</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}

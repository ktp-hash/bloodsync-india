'use client'

import React, { useEffect, useState } from 'react'

export const AccessibilityTopBar: React.FC = () => {
  const [doubleText, setDoubleText] = useState(false)
  const [highContrast, setHighContrast] = useState(false)

  useEffect(() => {
    const savedText = localStorage.getItem('bloodsync_text_scale') === 'true'
    const savedContrast = localStorage.getItem('bloodsync_high_contrast') === 'true'

    if (savedText) {
      setDoubleText(true)
      document.documentElement.classList.add('text-scale-double')
    }
    if (savedContrast) {
      setHighContrast(true)
      document.documentElement.classList.add('theme-high-contrast')
    }
  }, [])

  const toggleDoubleText = () => {
    const nextVal = !doubleText
    setDoubleText(nextVal)
    localStorage.setItem('bloodsync_text_scale', String(nextVal))
    if (nextVal) {
      document.documentElement.classList.add('text-scale-double')
    } else {
      document.documentElement.classList.remove('text-scale-double')
    }
  }

  const toggleHighContrast = () => {
    const nextVal = !highContrast
    setHighContrast(nextVal)
    localStorage.setItem('bloodsync_high_contrast', String(nextVal))
    if (nextVal) {
      document.documentElement.classList.add('theme-high-contrast')
    } else {
      document.documentElement.classList.remove('theme-high-contrast')
    }
  }

  return (
    <div className="w-full bg-surface-container-low border-b-2 border-outline-variant">
      <div className="max-w-7xl mx-auto px-6 py-space-sm flex flex-wrap items-center justify-between gap-space-sm">
        <span className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wide font-bold">
          Accessibility Controls
        </span>
        <div className="flex flex-wrap items-center gap-space-md">
          <button
            aria-checked={doubleText}
            role="switch"
            type="button"
            onClick={toggleDoubleText}
            className={`h-12 px-space-md border-2 rounded-lg flex items-center gap-space-sm font-label-lg text-label-lg transition-colors cursor-pointer ${
              doubleText
                ? 'bg-primary-container text-on-primary border-primary'
                : 'bg-surface-container-lowest border-outline-variant text-on-surface hover:bg-surface-container-high'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">text_fields</span>
            <span>Larger Text (135%) {doubleText ? '(Active)' : ''}</span>
          </button>
          <button
            aria-checked={highContrast}
            role="switch"
            type="button"
            onClick={toggleHighContrast}
            className={`h-12 px-space-md border-2 rounded-lg flex items-center gap-space-sm font-label-lg text-label-lg transition-colors cursor-pointer ${
              highContrast
                ? 'bg-on-surface text-surface border-on-surface'
                : 'bg-surface-container-lowest border-outline-variant text-on-surface hover:bg-surface-container-high'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">contrast</span>
            <span>High-Contrast Colors {highContrast ? '(Active)' : ''}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

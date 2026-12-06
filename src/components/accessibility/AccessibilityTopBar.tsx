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
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <span className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wide font-bold">
          Accessibility Controls
        </span>
        <div className="grid grid-cols-1 md:flex md:flex-row items-center gap-3 w-full md:w-auto">
          <button
            aria-checked={doubleText}
            role="switch"
            type="button"
            onClick={toggleDoubleText}
            className={`w-full md:w-auto h-12 px-4 border-2 rounded-lg flex items-center justify-center md:justify-start gap-space-sm font-label-lg text-label-lg transition-colors cursor-pointer whitespace-nowrap ${
              doubleText
                ? 'bg-primary-container text-on-primary border-primary'
                : 'bg-white border-[#CBD5E1] text-on-surface hover:bg-surface-container-high'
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
            className={`w-full md:w-auto h-12 px-4 border-2 rounded-lg flex items-center justify-center md:justify-start gap-space-sm font-label-lg text-label-lg transition-colors cursor-pointer whitespace-nowrap ${
              highContrast
                ? 'bg-on-surface text-surface border-on-surface'
                : 'bg-white border-[#CBD5E1] text-on-surface hover:bg-surface-container-high'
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

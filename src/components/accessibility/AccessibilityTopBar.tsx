'use client'

import React, { useEffect, useState } from 'react'

export const AccessibilityTopBar: React.FC = () => {
  const [doubleText, setDoubleText] = useState(false)
  const [highContrast, setHighContrast] = useState(false)
  const [mobileExpanded, setMobileExpanded] = useState(false)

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

  const activeCount = (doubleText ? 1 : 0) + (highContrast ? 1 : 0)

  return (
    <div className="w-full bg-surface-container-low border-b-2 border-outline-variant">
      {/* Desktop / Tablet Accessibility Controls (>= 768px — untouched) */}
      <div className="hidden md:flex max-w-7xl mx-auto px-6 py-space-sm items-center justify-between gap-space-sm">
        <span className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wide font-bold">
          Accessibility Controls
        </span>
        <div className="flex items-center gap-space-md">
          <button
            aria-checked={doubleText}
            role="switch"
            type="button"
            onClick={toggleDoubleText}
            className={`h-12 px-space-md border-2 rounded-lg flex items-center gap-space-sm font-label-lg text-label-lg transition-colors cursor-pointer whitespace-nowrap ${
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
            className={`h-12 px-space-md border-2 rounded-lg flex items-center gap-space-sm font-label-lg text-label-lg transition-colors cursor-pointer whitespace-nowrap ${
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

      {/* Mobile Collapsible Accessibility Settings (< 768px) */}
      <div className="md:hidden px-3 py-2.5 flex flex-col gap-2.5">
        <button
          type="button"
          aria-expanded={mobileExpanded}
          aria-controls="mobile-accessibility-controls"
          onClick={() => setMobileExpanded((prev) => !prev)}
          className="h-12 w-full px-4 bg-white border-2 border-[#CBD5E1] rounded-lg text-[18px] font-bold text-on-surface flex items-center justify-between cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px]">accessibility_new</span>
            <span>
              Accessibility Settings {activeCount > 0 ? `(${activeCount} Active)` : ''}
            </span>
          </span>
          <span className="text-[18px] font-extrabold">{mobileExpanded ? '▴' : '▾'}</span>
        </button>

        {mobileExpanded && (
          <div id="mobile-accessibility-controls" className="grid grid-cols-1 gap-2.5">
            <button
              aria-checked={doubleText}
              role="switch"
              type="button"
              onClick={toggleDoubleText}
              className={`w-full h-12 px-4 border-2 rounded-lg flex items-center justify-center gap-2 text-[18px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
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
              className={`w-full h-12 px-4 border-2 rounded-lg flex items-center justify-center gap-2 text-[18px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                highContrast
                  ? 'bg-on-surface text-surface border-on-surface'
                  : 'bg-white border-[#CBD5E1] text-on-surface hover:bg-surface-container-high'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">contrast</span>
              <span>High-Contrast Colors {highContrast ? '(Active)' : ''}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

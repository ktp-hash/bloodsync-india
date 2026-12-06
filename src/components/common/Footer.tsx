import React from 'react'

export const Footer: React.FC = () => {
  return (
    <footer className="w-full bg-surface-container-lowest border-t-2 border-outline-variant py-space-lg mt-space-xl">
      <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-sm">
          <span className="font-title-md text-title-md text-on-surface font-extrabold">
            BloodSync India
          </span>
          <span className="font-body-md text-body-md text-on-surface-variant">
            • WCAG AAA Clinical Emergency Dispatch • CDSCO & SBTC Compliant
          </span>
        </div>
        <p className="font-label-md text-label-md text-on-surface-variant">
          © {new Date().getFullYear()} BloodSync India. Voluntary Blood Donation Network.
        </p>
      </div>
    </footer>
  )
}

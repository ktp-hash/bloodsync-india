import React from 'react'
import type { BloodCentreItem } from '@/lib/supabase/mockData'

interface CentreCardProps {
  centre: BloodCentreItem
  bloodGroup?: string
  component?: string
}

export const CentreCard: React.FC<CentreCardProps> = ({
  centre,
  bloodGroup = 'O-',
  component = 'PRBC',
}) => {
  const key = `${bloodGroup}_${component}`
  const unitsCount = centre.units[key] ?? 0
  const isOutOfStock = unitsCount === 0

  return (
    <article className="bg-surface-container-lowest border-2 border-outline-variant rounded-xl p-space-lg flex flex-col gap-space-md shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-space-sm">
        <div className="flex flex-col gap-space-xs">
          <h2 className="font-headline-sm text-headline-sm text-on-surface font-extrabold">
            {centre.name}
          </h2>
          <p className="font-body-lg text-body-lg text-on-surface-variant tabular-nums font-medium">
            {centre.address} • {centre.distance_km} km away
          </p>
        </div>
        <span className="inline-flex items-center gap-space-xs px-space-sm py-space-xs bg-secondary-container text-on-secondary-fixed border-2 border-secondary rounded-lg font-label-md text-label-md font-bold">
          <span className="material-symbols-outlined text-[18px]">verified</span>
          <span>CDSCO & SBTC VERIFIED</span>
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-space-md pt-space-sm border-t-2 border-outline-variant">
        {isOutOfStock ? (
          <div className="inline-flex items-center gap-space-sm px-space-md py-space-sm bg-tertiary-fixed text-on-tertiary-fixed border-2 border-tertiary rounded-lg font-label-lg text-label-lg tabular-nums font-bold">
            <span className="material-symbols-outlined text-[20px]">warning</span>
            <span>0 Units of {bloodGroup} {component} (Out of Stock)</span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-space-sm px-space-md py-space-sm bg-secondary-container text-on-secondary-fixed border-2 border-secondary rounded-lg font-label-lg text-label-lg tabular-nums font-bold">
            <span className="material-symbols-outlined text-[20px]">check_circle</span>
            <span>{unitsCount} Units of {bloodGroup} {component} Ready</span>
          </div>
        )}
        <span className="font-label-md text-label-md text-on-surface-variant tabular-nums font-semibold">
          {centre.updated_ago}
        </span>
      </div>
    </article>
  )
}

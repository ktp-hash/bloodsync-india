import React from 'react'

interface EmergencyBannerProps {
  bloodGroup: string
  distanceKm: number
  donorCount: number
  onAlertClick: () => void
}

export const EmergencyBroadcastBanner: React.FC<EmergencyBannerProps> = ({
  bloodGroup,
  distanceKm,
  donorCount,
  onAlertClick,
}) => {
  return (
    <div className="bg-primary-fixed border-2 border-primary-container rounded-xl p-space-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-space-md">
      <div className="flex items-start gap-space-sm">
        <span className="material-symbols-outlined text-primary text-[28px] shrink-0">
          emergency_share
        </span>
        <p className="font-title-lg text-title-lg text-on-primary-fixed tabular-nums font-extrabold">
          Blood Centres nearby have no {bloodGroup}. Alert {donorCount} verified {bloodGroup} donors within {distanceKm} km immediately.
        </p>
      </div>
      <button
        type="button"
        onClick={onAlertClick}
        className="w-full md:w-auto shrink-0 h-[54px] px-space-lg bg-primary-container text-on-primary border-2 border-primary rounded-lg font-title-md text-title-md hover:bg-primary transition-colors flex items-center justify-center gap-space-xs cursor-pointer font-bold shadow-md"
      >
        <span>ALERT NEARBY DONORS</span>
        <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
      </button>
    </div>
  )
}

import React from 'react';
import { getPopulatedHardwareEntries } from '../utils/hardwareSpecs';

interface HardwareSpecsGridProps {
  hardwareSpecs?: string | null;
  className?: string;
}

/** Displays structured computer hardware components (CPU, Main, RAM, SSD...) in a responsive two-column grid. */
export default function HardwareSpecsGrid({ hardwareSpecs, className = '' }: HardwareSpecsGridProps) {
  const entries = getPopulatedHardwareEntries(hardwareSpecs);
  if (entries.length === 0) return null;

  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${className}`}>
      {entries.map((entry) => (
        <div
          key={entry.key}
          className="rounded-lg border border-cyan-100 bg-white px-2.5 py-1.5 flex flex-col gap-0.5"
        >
          <span className="text-[10px] font-semibold uppercase tracking-wide text-cyan-700">
            {entry.shortLabel}
          </span>
          <span className="text-xs font-medium text-slate-800 break-words leading-snug">
            {entry.value}
          </span>
        </div>
      ))}
    </div>
  );
}

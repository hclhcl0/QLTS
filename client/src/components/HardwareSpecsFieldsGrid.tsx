import React from 'react';
import { ComputerHardwareSpecs, HARDWARE_SPEC_FIELDS } from '../utils/hardwareSpecs';

interface HardwareSpecsFieldsGridProps {
  values: ComputerHardwareSpecs;
  onChange: (next: ComputerHardwareSpecs) => void;
  compact?: boolean;
}

/** Shared input grid for editing structured computer hardware specs (CPU, Mainboard, RAM, SSD...). */
export default function HardwareSpecsFieldsGrid({
  values,
  onChange,
  compact = false,
}: HardwareSpecsFieldsGridProps) {
  return (
    <div
      className={
        compact
          ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
          : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1'
      }
    >
      {HARDWARE_SPEC_FIELDS.map((field) => (
        <div key={field.key}>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
            {field.label}
          </label>
          <input
            type="text"
            placeholder={field.placeholder}
            value={values[field.key] || ''}
            onChange={(e) =>
              onChange({
                ...values,
                [field.key]: e.target.value,
              })
            }
            className={
              compact
                ? 'w-full border border-slate-300 rounded-lg bg-white px-2.5 py-1.5 text-xs focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500'
                : 'w-full border border-slate-300 rounded-xl bg-white px-3 py-1.5 text-xs focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500'
            }
          />
        </div>
      ))}
    </div>
  );
}

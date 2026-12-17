import React from 'react';
import { Check, X } from 'lucide-react';
import { CHASSIS_SPECS, PAINT_SWATCHES } from '../sim/constants';
import {
  CarChassisId,
  CarCustomization,
  GearRatioPreset,
  PaintFinish,
  RimStyle,
  SpoilerStyle,
  TireCompound,
} from '../types/sim';

interface GarageModalProps {
  config: CarCustomization;
  onChange: (next: CarCustomization) => void;
  onClose: () => void;
}

export const GarageModal: React.FC<GarageModalProps> = ({
  config,
  onChange,
  onClose,
}) => {
  const update = <K extends keyof CarCustomization>(key: K, val: CarCustomization[K]) => {
    onChange({ ...config, [key]: val });
  };

  const activeSpec = CHASSIS_SPECS[config.chassis];

  return (
    <div className="fixed inset-y-4 right-4 z-30 flex w-full max-w-md flex-col rounded-2xl border border-zinc-800 bg-zinc-950/95 shadow-2xl">
      <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Vehicle Workshop</h2>
          <p className="text-xs text-zinc-400">
            Live 3D build & drivetrain tuning — changes apply immediately
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800"
          aria-label="Close Workshop"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {/* Chassis Selection */}
        <section>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-zinc-400">
            Chassis Platform
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(CHASSIS_SPECS) as CarChassisId[]).map((id) => {
              const spec = CHASSIS_SPECS[id];
              const selected = config.chassis === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => update('chassis', id)}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                    selected
                      ? 'border-amber-500 bg-amber-500/12 text-white'
                      : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <span className="font-display text-sm font-bold">{spec.name}</span>
                  <span className="mt-0.5 text-[11px] text-zinc-400">
                    {spec.drivetrain} · {spec.peakTorqueNm} Nm · {spec.redlineRpm} RPM
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-zinc-400">{activeSpec.tagline}</p>
        </section>

        {/* Paint Color & Finish */}
        <section>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-zinc-400">
            Exterior Paint & Finish
          </h3>
          <div className="flex flex-wrap gap-2">
            {PAINT_SWATCHES.map((sw) => {
              const active = config.paintColor.toLowerCase() === sw.hex.toLowerCase();
              return (
                <button
                  key={sw.hex}
                  type="button"
                  onClick={() => update('paintColor', sw.hex)}
                  title={sw.name}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border-2 transition-transform ${
                    active ? 'scale-105 border-white' : 'border-zinc-700 hover:scale-105'
                  }`}
                  style={{ backgroundColor: sw.hex }}
                >
                  {active && (
                    <Check
                      className={`h-4 w-4 ${
                        sw.hex === '#f4f4f5' ? 'text-zinc-950' : 'text-white'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-lg bg-zinc-900 p-1">
            {(
              [
                ['gloss', 'Gloss Clear'],
                ['matte', 'Matte Satin'],
                ['metallic_stripe', 'Race Stripe'],
              ] as [PaintFinish, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => update('finish', val)}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                  config.finish === val
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        {/* Wheels & Spoiler */}
        <section className="grid grid-cols-2 gap-3">
          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-zinc-400">
              Wheel Rims
            </h3>
            <div className="flex flex-col gap-1.5">
              {(
                [
                  ['alloy', 'Brushed Alloy'],
                  ['matte_black', 'Matte Black'],
                  ['bronze', 'Forged Bronze'],
                ] as [RimStyle, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => update('rimStyle', val)}
                  className={`rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                    config.rimStyle === val
                      ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-zinc-400">
              Rear Aero Spoiler
            </h3>
            <div className="flex flex-col gap-1.5">
              {(
                [
                  ['none', 'Clean Deck'],
                  ['lip', 'Ducktail Lip'],
                  ['gt_wing', 'GT Carbon Wing'],
                ] as [SpoilerStyle, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => update('spoiler', val)}
                  className={`rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                    config.spoiler === val
                      ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Tire Compound & Gear Ratios */}
        <section>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-zinc-400">
            Tire Compound (Weather Grip)
          </h3>
          <div className="grid grid-cols-4 gap-1.5 rounded-lg bg-zinc-900 p-1">
            {(
              [
                ['street', 'Street'],
                ['sport', 'Sport'],
                ['rain', 'Wet Rain'],
                ['winter', 'Snow'],
              ] as [TireCompound, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => update('tireCompound', val)}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                  config.tireCompound === val
                    ? 'bg-sky-400 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-zinc-400">
            Final Drive Gear Ratio
          </h3>
          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-zinc-900 p-1">
            {(
              [
                ['short', 'Short (Accel)'],
                ['standard', 'Balanced'],
                ['long', 'Long (Top Speed)'],
              ] as [GearRatioPreset, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => update('gearRatio', val)}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                  config.gearRatio === val
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        {/* Suspension & Steering Sliders */}
        <section className="space-y-3">
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-zinc-400">Suspension Stiffness</span>
              <span className="font-mono-num text-zinc-200">
                {Math.round(config.suspensionStiffness * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.4}
              step={0.05}
              value={config.suspensionStiffness}
              onChange={(e) => update('suspensionStiffness', parseFloat(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-zinc-400">Steering Sensitivity</span>
              <span className="font-mono-num text-zinc-200">
                {Math.round(config.steeringSensitivity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.4}
              step={0.05}
              value={config.steeringSensitivity}
              onChange={(e) => update('steeringSensitivity', parseFloat(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>
        </section>
      </div>

      <div className="border-t border-zinc-800 px-5 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-400 transition-colors"
        >
          Return to Driver&apos;s Seat
        </button>
      </div>
    </div>
  );
};

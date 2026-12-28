import React, { useEffect } from 'react';
import { ArrowRight, Gauge, SlidersHorizontal } from 'lucide-react';
import { MAP_DEFINITIONS, WEATHER_PHYSICS } from '../sim/constants';
import { CarCustomization, DifficultyId, WeatherType } from '../types/sim';

export interface SteeringPreset {
  id: string;
  label: string;
  value: number;
  summary: string;
}

export const STEERING_SHARPNESS_PRESETS: SteeringPreset[] = [
  {
    id: 'smooth',
    label: 'Smooth',
    value: 0.65,
    summary: 'Calm, gentle wheel response for careful lane control.',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    value: 1.0,
    summary: 'Natural everyday car steering response.',
  },
  {
    id: 'sharp',
    label: 'Sharp',
    value: 1.25,
    summary: 'Quicker turn-in for tight city turns and junctions.',
  },
  {
    id: 'sport',
    label: 'Sport',
    value: 1.55,
    summary: 'Fast, razor-sharp steering response.',
  },
];

export function getSteeringSharpnessLabel(val: number): string {
  if (val <= 0.8) return 'Smooth';
  if (val <= 1.12) return 'Balanced';
  if (val <= 1.4) return 'Sharp';
  return 'Sport';
}

interface PreDriveSetupModalProps {
  mapId: DifficultyId;
  weather: WeatherType;
  config: CarCustomization;
  onChangeConfig: (next: CarCustomization) => void;
  onOpenMaps: () => void;
  onStartDrive: () => void;
}

export const PreDriveSetupModal: React.FC<PreDriveSetupModalProps> = ({
  mapId,
  weather,
  config,
  onChangeConfig,
  onOpenMaps,
  onStartDrive,
}) => {
  const mapDef = MAP_DEFINITIONS[mapId];
  const sharpness = Math.max(0.45, Math.min(1.65, config.steeringSensitivity));
  const activeLabel = getSteeringSharpnessLabel(sharpness);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onStartDrive();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStartDrive]);

  const setSharpness = (val: number) => {
    const clamped = Math.max(0.45, Math.min(1.65, Number(val.toFixed(2))));
    onChangeConfig({ ...config, steeringSensitivity: clamped });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/78 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
              Pre-Drive Setup
            </p>
            <h2 className="mt-0.5 font-display text-2xl font-bold text-white">
              {mapDef.name}
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              {mapDef.difficultyLabel} · {WEATHER_PHYSICS[weather].label} · Set your steering
              sharpness before starting.
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-400">
            <SlidersHorizontal className="h-5 w-5" />
          </div>
        </div>

        {/* Steering Sharpness Selector */}
        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="pre-drive-steering-sharpness"
              className="flex items-center gap-1.5 text-sm font-semibold text-zinc-100"
            >
              <Gauge className="h-4 w-4 text-amber-400" />
              Steering Sharpness
            </label>
            <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono-num text-xs font-bold text-amber-300">
              {activeLabel} · {Math.round(sharpness * 100)}%
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {STEERING_SHARPNESS_PRESETS.map((preset) => {
              const selected = Math.abs(sharpness - preset.value) < 0.08;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSharpness(preset.value)}
                  className={`flex flex-col items-center rounded-lg border px-2 py-2 text-center transition-colors ${
                    selected
                      ? 'border-amber-400 bg-amber-500 text-zinc-950'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800'
                  }`}
                >
                  <span className="text-xs font-bold">{preset.label}</span>
                  <span
                    className={`font-mono-num text-[10px] ${
                      selected ? 'text-zinc-900/80 font-semibold' : 'text-zinc-400'
                    }`}
                  >
                    {Math.round(preset.value * 100)}%
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-1">
            <input
              id="pre-drive-steering-sharpness"
              type="range"
              min={0.45}
              max={1.65}
              step={0.05}
              value={sharpness}
              onChange={(e) => setSharpness(parseFloat(e.target.value))}
              className="w-full accent-amber-500"
            />
            <div className="mt-1 flex justify-between text-[10px] text-zinc-500">
              <span>Softer (45%)</span>
              <span>Balanced (100%)</span>
              <span>Sharper (165%)</span>
            </div>
          </div>

          <p className="rounded-lg border border-zinc-800 bg-zinc-900/75 px-3 py-2 text-xs text-zinc-300">
            {STEERING_SHARPNESS_PRESETS.find((p) => p.label === activeLabel)?.summary}
          </p>
        </div>

        {/* Quick Clutch Mode */}
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-zinc-900/60 px-3.5 py-2.5">
          <div>
            <div className="text-xs font-semibold text-zinc-100">Clutch Control</div>
            <div className="text-[11px] text-zinc-400">
              Choose full manual clutch or assisted shifts
            </div>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-zinc-950 p-1">
            <button
              type="button"
              onClick={() => onChangeConfig({ ...config, clutchAssist: false })}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                !config.clutchAssist
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Manual
            </button>
            <button
              type="button"
              onClick={() => onChangeConfig({ ...config, clutchAssist: true })}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                config.clutchAssist
                  ? 'bg-sky-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Auto Clutch
            </button>
          </div>
        </div>

        <div className="mt-6 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMaps}
            className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            Choose Map
          </button>
          <button
            type="button"
            onClick={onStartDrive}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-400 transition-colors"
          >
            Start Driving
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

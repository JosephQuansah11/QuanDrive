import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Coffee,
  Fuel,
  Gamepad2,
  Gauge,
  Power,
  RotateCcw,
  TriangleAlert,
  Zap,
} from 'lucide-react';
import { GEAR_ORDER } from '../sim/constants';
import { GearValue, VehicleTelemetry } from '../types/sim';

interface PedalsAndShifterProps {
  telemetry: VehicleTelemetry;
  clutchAssist: boolean;
  gamepadConnected: boolean;
  onToggleClutchAssist: () => void;
  onShiftTo: (gear: GearValue) => void;
  onShiftUp: () => void;
  onShiftDown: () => void;
  onToggleBlinker: (mode: 'left' | 'right' | 'hazard') => void;
  onTouchPedal: (pedal: 'clutch' | 'brake' | 'throttle', value: number) => void;
  onIgnite: () => void;
  onToggleHandbrake: () => void;
}

export const PedalsAndShifter: React.FC<PedalsAndShifterProps> = ({
  telemetry,
  clutchAssist,
  gamepadConnected,
  onToggleClutchAssist,
  onShiftTo,
  onShiftUp,
  onShiftDown,
  onToggleBlinker,
  onTouchPedal,
  onIgnite,
  onToggleHandbrake,
}) => {
  const rpmPct = Math.min(100, (telemetry.rpm / telemetry.redlineRpm) * 100);
  const isRedline = rpmPct >= 88;
  const wheelDeg = Math.round(telemetry.steeringWheelNorm * 540);
  const steeringPct = ((telemetry.steeringWheelNorm + 1) / 2) * 100;
  const isStrainShaking = telemetry.engineShake > 0.16;

  const leftBlinkerOn =
    (telemetry.blinker === 'left' || telemetry.blinker === 'hazard') &&
    telemetry.blinkerLit;
  const rightBlinkerOn =
    (telemetry.blinker === 'right' || telemetry.blinker === 'hazard') &&
    telemetry.blinkerLit;

  const handlePedalPointer = (
    pedal: 'clutch' | 'brake' | 'throttle',
    e: React.PointerEvent<HTMLButtonElement>,
    active: boolean
  ) => {
    e.preventDefault();
    if (!active) {
      onTouchPedal(pedal, 0);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const rel = Math.max(0.15, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    onTouchPedal(pedal, rel);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between gap-3 px-4 pb-3">
      {/* Bottom-Left: Interactive Gear Shifter & Clutch Assist Switch */}
      <div className="pointer-events-auto flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-950/90 p-3 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <span className="font-display text-xs font-semibold tracking-wider text-zinc-300">
            6-SPEED MANUAL
          </span>
          <div className="flex items-center gap-1 rounded-md bg-zinc-900 p-0.5">
            <button
              type="button"
              onClick={() => clutchAssist && onToggleClutchAssist()}
              className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                !clutchAssist
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Manual
            </button>
            <button
              type="button"
              onClick={() => !clutchAssist && onToggleClutchAssist()}
              className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                clutchAssist
                  ? 'bg-sky-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Auto Clutch
            </button>
          </div>
        </div>

        {/* H-Pattern Gate Grid */}
        <div className="grid grid-cols-4 gap-1.5">
          {GEAR_ORDER.map((g) => {
            const active = telemetry.gear === g;
            return (
              <button
                key={g}
                type="button"
                onClick={() => onShiftTo(g)}
                className={`h-9 w-10 rounded-lg font-mono-num text-sm font-bold transition-all border ${
                  active
                    ? g === 'R'
                      ? 'border-red-400 bg-red-500 text-white shadow-sm'
                      : g === 'N'
                        ? 'border-sky-400 bg-sky-500 text-zinc-950 shadow-sm'
                        : 'border-amber-400 bg-amber-500 text-zinc-950 shadow-sm'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800'
                }`}
              >
                {g}
              </button>
            );
          })}
        </div>

        {/* Sequential Q / E + Gamepad indicator */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={onShiftDown}
            className="flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800 whitespace-nowrap"
          >
            Q · Down
          </button>
          <button
            type="button"
            onClick={onShiftUp}
            className="flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800 whitespace-nowrap"
          >
            E · Up
          </button>
          {gamepadConnected && (
            <span
              title="Gamepad Connected: Triggers = Gas/Brake, LB = Clutch, A/B = Shift, D-Pad = Blinkers"
              className="flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-950/70 px-2 py-1 text-[11px] font-medium text-emerald-300 whitespace-nowrap"
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              Pad
            </span>
          )}
        </div>
      </div>

      {/* Bottom-Center: Compact Instrument Telemetry Strip & Blinker Stalk */}
      <div
        className={`pointer-events-auto flex flex-col items-center gap-2 rounded-xl border bg-zinc-950/90 px-5 py-3 shadow-2xl min-w-[320px] sm:min-w-[390px] transition-colors ${
          isStrainShaking ? 'border-red-500/80' : 'border-zinc-800'
        }`}
      >
        {telemetry.shiftHint && (
          <div className="mb-0.5 rounded-md border border-amber-500/40 bg-amber-950/80 px-3 py-1 text-xs font-medium text-amber-200 whitespace-nowrap">
            {telemetry.shiftHint}
          </div>
        )}

        {isStrainShaking && (
          <div className="flex items-center gap-1.5 rounded-md border border-red-500/50 bg-red-950/85 px-3 py-1 text-xs font-semibold text-red-200 whitespace-nowrap">
            <TriangleAlert className="h-3.5 w-3.5 text-red-400" />
            {telemetry.engineStrainReason === 'stalling'
              ? 'LOW RPM SHUDDER — About to Stall! Downshift or Press Clutch'
              : 'OVER-REV LIMIT — Engine Strain! Upshift Now'}
          </div>
        )}

        {/* Blinker Indicators, Handbrake & Ignition Quick Controls */}
        <div className="flex w-full items-center justify-between gap-1.5 border-b border-zinc-800/80 pb-1.5">
          <button
            type="button"
            onClick={() => onToggleBlinker('left')}
            title="Left Blinker (Z)"
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
              leftBlinkerOn
                ? 'bg-emerald-500 text-zinc-950'
                : telemetry.blinker === 'left' || telemetry.blinker === 'hazard'
                  ? 'bg-emerald-950/70 text-emerald-400 border border-emerald-500/40'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Z
          </button>

          <button
            type="button"
            onClick={() => onToggleBlinker('hazard')}
            title="Hazard Blinkers (B)"
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
              telemetry.blinker === 'hazard' && telemetry.blinkerLit
                ? 'bg-amber-500 text-zinc-950'
                : telemetry.blinker === 'hazard'
                  ? 'bg-amber-950/80 text-amber-300 border border-amber-500/50'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <TriangleAlert className="h-3 w-3" />
            B
          </button>

          <button
            type="button"
            onClick={onToggleHandbrake}
            title="Toggle Handbrake (Space) — Auto-engaged when stopping engine in N"
            className={`rounded-md px-2 py-1 text-[11px] font-bold transition-colors whitespace-nowrap ${
              telemetry.handbrakeLocked
                ? 'border border-red-400 bg-red-600 text-white shadow-sm'
                : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {telemetry.handbrakeLocked ? '(P) BRAKE ON' : '(P) Brake'}
          </button>

          <button
            type="button"
            onClick={onIgnite}
            title="Start / Stop Engine (I — Shift to N to Stop Engine)"
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              telemetry.engineRunning && !telemetry.stalled
                ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/40 hover:bg-red-950/80 hover:text-red-200 hover:border-red-500/50'
                : 'border border-amber-400 bg-amber-500 text-zinc-950'
            }`}
          >
            <Power className="h-3 w-3" />
            {telemetry.engineRunning && !telemetry.stalled ? 'I · On' : 'I · Start'}
          </button>

          <button
            type="button"
            onClick={() => onToggleBlinker('right')}
            title="Right Blinker (X)"
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
              rightBlinkerOn
                ? 'bg-emerald-500 text-zinc-950'
                : telemetry.blinker === 'right' || telemetry.blinker === 'hazard'
                  ? 'bg-emerald-950/70 text-emerald-400 border border-emerald-500/40'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            X
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex w-full items-center justify-between gap-5">
          {/* Speed Readout + Cruise / Rapid Indicator */}
          <div className="flex flex-col">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono-num text-4xl font-bold tracking-tight text-white">
                {telemetry.speedKmh}
              </span>
              <span className="text-xs font-medium text-zinc-400">km/h</span>
            </div>
            {telemetry.speedLimitHold && telemetry.speedLimitTargetKmh !== null ? (
              <span className="mt-0.5 inline-flex items-center gap-1 rounded bg-sky-500/20 border border-sky-400/45 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 whitespace-nowrap">
                <Gauge className="h-3 w-3" />
                HOLD {telemetry.speedLimitTargetKmh} km/h
              </span>
            ) : telemetry.accelMode === 'rapid' ? (
              <span className="mt-0.5 inline-flex items-center gap-1 rounded bg-amber-500/20 border border-amber-400/45 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 whitespace-nowrap">
                <Zap className="h-3 w-3" />
                RAPID ACCEL
              </span>
            ) : null}
          </div>

          {/* Active Gear Display */}
          <div className="flex flex-col items-center">
            <span
              className={`font-display text-3xl font-bold leading-none ${
                telemetry.gear === 'R'
                  ? 'text-red-400'
                  : telemetry.gear === 'N'
                    ? 'text-sky-400'
                    : 'text-amber-400'
              }`}
            >
              {telemetry.gear}
            </span>
            <span className="mt-1 text-[10px] font-medium text-zinc-400">
              {telemetry.stalled
                ? 'STALLED'
                : !telemetry.engineRunning
                  ? 'ENGINE OFF'
                  : telemetry.handbrakeLocked
                    ? 'PARK BRAKE'
                    : telemetry.inBiteZone
                      ? 'HALF CLUTCH'
                      : 'RUNNING'}
            </span>
          </div>

          {/* RPM & Steering Wheel Angle */}
          <div className="flex flex-col items-end">
            <span
              className={`font-mono-num text-lg font-bold ${
                isRedline ? 'text-red-400' : 'text-zinc-100'
              }`}
            >
              {telemetry.rpm.toLocaleString()}
              <span className="ml-1 text-[11px] font-normal text-zinc-400">RPM</span>
            </span>
            <span
              className={`font-mono-num text-[11px] ${
                telemetry.steeringLockSide !== 'none'
                  ? 'font-semibold text-amber-300'
                  : 'text-zinc-400'
              }`}
            >
              Wheel {wheelDeg > 0 ? `+${wheelDeg}°` : `${wheelDeg}°`}
              {telemetry.steeringLockSide !== 'none' ? ' · LOCK' : ''}
            </span>
          </div>
        </div>

        {/* Tachometer Bar */}
        <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-zinc-900 border border-zinc-800">
          <div
            className={`h-full transition-[width] duration-75 ${
              isRedline
                ? 'bg-red-500'
                : rpmPct > 72
                  ? 'bg-amber-500'
                  : 'bg-sky-400'
            }`}
            style={{ width: `${rpmPct}%` }}
          />
          <div
            className="absolute top-0 bottom-0 right-0 w-[12%] bg-red-500/20 border-l border-red-500/60"
            aria-hidden="true"
          />
        </div>

        {/* Steering Wheel Travel & Full Lock Limit Indicator */}
        <div className="flex w-full items-center gap-2 pt-0.5">
          <span
            className={`text-[10px] font-semibold tracking-wide whitespace-nowrap ${
              telemetry.steeringLockSide === 'left'
                ? 'rounded bg-amber-500 px-1.5 py-0.5 text-zinc-950'
                : 'text-zinc-500'
            }`}
          >
            {telemetry.steeringLockSide === 'left' ? 'LOCK L' : '-540°'}
          </span>
          <div className="relative h-2 flex-1 rounded-full bg-zinc-900 border border-zinc-800">
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-zinc-600" />
            <div
              className={`absolute top-1/2 h-3 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-sm transition-[left] duration-75 ${
                telemetry.steeringLockSide !== 'none' ? 'bg-amber-400' : 'bg-zinc-200'
              }`}
              style={{ left: `${steeringPct}%` }}
            />
          </div>
          <span
            className={`text-[10px] font-semibold tracking-wide whitespace-nowrap ${
              telemetry.steeringLockSide === 'right'
                ? 'rounded bg-amber-500 px-1.5 py-0.5 text-zinc-950'
                : 'text-zinc-500'
            }`}
          >
            {telemetry.steeringLockSide === 'right' ? 'LOCK R' : '+540°'}
          </span>
        </div>

        {/* Fuel Tank & Driver Rest / Stamina Bars */}
        <div className="flex w-full items-center gap-3 pt-0.5 text-[10px]">
          <div className="flex flex-1 items-center gap-1.5">
            <Fuel
              className={`h-3.5 w-3.5 shrink-0 ${
                telemetry.fuelPct < 20 ? 'text-red-400' : 'text-amber-400'
              }`}
            />
            <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-900 border border-zinc-800">
              <div
                className={`h-full transition-[width] duration-150 ${
                  telemetry.fuelPct < 20 ? 'bg-red-500' : 'bg-amber-400'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, telemetry.fuelPct))}%` }}
              />
            </div>
            <span
              className={`font-mono-num font-semibold w-8 text-right ${
                telemetry.fuelPct < 20 ? 'text-red-300' : 'text-zinc-300'
              }`}
            >
              {Math.round(telemetry.fuelPct)}%
            </span>
          </div>

          <div className="flex flex-1 items-center gap-1.5">
            <Coffee
              className={`h-3.5 w-3.5 shrink-0 ${
                telemetry.restPct < 25 ? 'text-red-400' : 'text-emerald-400'
              }`}
            />
            <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-900 border border-zinc-800">
              <div
                className={`h-full transition-[width] duration-150 ${
                  telemetry.restPct < 25 ? 'bg-red-500' : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, telemetry.restPct))}%` }}
              />
            </div>
            <span
              className={`font-mono-num font-semibold w-8 text-right ${
                telemetry.restPct < 25 ? 'text-red-300' : 'text-zinc-300'
              }`}
            >
              {Math.round(telemetry.restPct)}%
            </span>
          </div>
        </div>

        {(telemetry.stalled || !telemetry.engineRunning) && (
          <button
            type="button"
            onClick={onIgnite}
            className="mt-0.5 flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-400 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {telemetry.stalled ? 'Restart Engine (I)' : 'Start Engine (I)'}
          </button>
        )}
      </div>

      {/* Bottom-Right: Interactive Clutch (with Bite Point button), Brake & Accelerator Pedals */}
      <div className="pointer-events-auto flex items-end gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/90 p-3 shadow-2xl">
        {/* CLUTCH PEDAL + HALF-CLUTCH HOLD */}
        <div className="flex flex-col items-center gap-1">
          <span
            className={`font-mono-num text-[11px] font-semibold ${
              telemetry.inBiteZone ? 'text-amber-300' : 'text-sky-400'
            }`}
          >
            {telemetry.inBiteZone ? 'BITE' : `${Math.round(telemetry.clutch * 100)}%`}
          </span>
          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              handlePedalPointer('clutch', e, true);
            }}
            onPointerMove={(e) => {
              if (e.buttons > 0) handlePedalPointer('clutch', e, true);
            }}
            onPointerUp={(e) => handlePedalPointer('clutch', e, false)}
            onPointerCancel={(e) => handlePedalPointer('clutch', e, false)}
            className={`relative h-24 w-14 overflow-hidden rounded-lg border transition-transform active:scale-95 cursor-pointer ${
              telemetry.inBiteZone
                ? 'border-amber-400 bg-zinc-900'
                : 'border-zinc-700 bg-zinc-900'
            }`}
            title="Clutch Pedal: Shift/C = Full, F = Half-Clutch Bite (50%), or drag vertically"
          >
            {/* Bite point band (26%..74% height from bottom) */}
            <div className="absolute inset-x-0 bottom-[26%] h-[48%] border-y border-amber-400/40 bg-amber-500/12" />
            {/* Fill */}
            <div
              className={`absolute inset-x-0 bottom-0 transition-[height] duration-75 ${
                telemetry.inBiteZone ? 'bg-amber-400/80' : 'bg-sky-500/80'
              }`}
              style={{ height: `${telemetry.clutch * 100}%` }}
            />
            <div className="relative z-10 flex h-full flex-col justify-between p-1.5">
              <span className="text-[10px] font-bold text-zinc-200">CLU</span>
              <span className="text-[9px] font-semibold text-amber-300/90">F·50%</span>
              <span className="text-[10px] font-mono text-zinc-300">Shift/C</span>
            </div>
          </button>
          <button
            type="button"
            onPointerDown={() => onTouchPedal('clutch', 0.5)}
            onPointerUp={() => onTouchPedal('clutch', 0)}
            onPointerLeave={() => onTouchPedal('clutch', 0)}
            className="w-full rounded border border-amber-500/40 bg-amber-500/15 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25"
            title="Hold for Half-Clutch Bite (F key)"
          >
            Bite (F)
          </button>
        </div>

        {/* BRAKE PEDAL */}
        <div className="flex flex-col items-center gap-1">
          <span className="font-mono-num text-[11px] font-semibold text-red-400">
            {Math.round(telemetry.brake * 100)}%
          </span>
          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              handlePedalPointer('brake', e, true);
            }}
            onPointerMove={(e) => {
              if (e.buttons > 0) handlePedalPointer('brake', e, true);
            }}
            onPointerUp={(e) => handlePedalPointer('brake', e, false)}
            onPointerCancel={(e) => handlePedalPointer('brake', e, false)}
            className="relative h-24 w-14 overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 transition-transform active:scale-95 cursor-pointer"
            title="Brake Pedal (S / Down Arrow, or Gamepad L2)"
          >
            <div
              className="absolute inset-x-0 bottom-0 bg-red-500/85 transition-[height] duration-75"
              style={{ height: `${telemetry.brake * 100}%` }}
            />
            <div className="relative z-10 flex h-full flex-col justify-between p-1.5">
              <span className="text-[10px] font-bold text-zinc-200">BRK</span>
              <div className="space-y-1 opacity-40">
                <div className="h-0.5 w-full bg-zinc-300" />
                <div className="h-0.5 w-full bg-zinc-300" />
                <div className="h-0.5 w-full bg-zinc-300" />
              </div>
              <span className="text-[10px] font-mono text-zinc-300">S / ↓</span>
            </div>
          </button>
        </div>

        {/* ACCELERATOR PEDAL */}
        <div className="flex flex-col items-center gap-1">
          <span
            className={`font-mono-num text-[11px] font-semibold ${
              telemetry.speedLimitHold
                ? 'text-sky-300'
                : telemetry.accelMode === 'rapid'
                  ? 'text-amber-300'
                  : 'text-emerald-400'
            }`}
          >
            {telemetry.speedLimitHold
              ? 'LIMIT'
              : `${Math.round(telemetry.throttle * 100)}%`}
          </span>
          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              handlePedalPointer('throttle', e, true);
            }}
            onPointerMove={(e) => {
              if (e.buttons > 0) handlePedalPointer('throttle', e, true);
            }}
            onPointerUp={(e) => handlePedalPointer('throttle', e, false)}
            onPointerCancel={(e) => handlePedalPointer('throttle', e, false)}
            className={`relative h-28 w-14 overflow-hidden rounded-lg border transition-transform active:scale-95 cursor-pointer ${
              telemetry.speedLimitHold
                ? 'border-sky-400 bg-zinc-900'
                : telemetry.accelMode === 'rapid'
                  ? 'border-amber-400 bg-zinc-900'
                  : 'border-zinc-700 bg-zinc-900'
            }`}
            title="Gas Pedal: Hold W/↑ for Rapid Accel, Double-Press W/↑ to Maintain Speed Limit"
          >
            <div
              className={`absolute inset-x-0 bottom-0 transition-[height] duration-75 ${
                telemetry.speedLimitHold
                  ? 'bg-sky-500/85'
                  : telemetry.accelMode === 'rapid'
                    ? 'bg-amber-500/85'
                    : 'bg-emerald-500/85'
              }`}
              style={{ height: `${telemetry.throttle * 100}%` }}
            />
            <div className="relative z-10 flex h-full flex-col justify-between p-1.5">
              <span className="text-[10px] font-bold text-zinc-200">
                {telemetry.accelMode === 'rapid' ? 'FAST' : 'GAS'}
              </span>
              <div className="space-y-1 opacity-40">
                <div className="h-0.5 w-full bg-zinc-300" />
                <div className="h-0.5 w-full bg-zinc-300" />
                <div className="h-0.5 w-full bg-zinc-300" />
                <div className="h-0.5 w-full bg-zinc-300" />
              </div>
              <span className="text-[10px] font-mono text-zinc-300">W / ↑</span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};

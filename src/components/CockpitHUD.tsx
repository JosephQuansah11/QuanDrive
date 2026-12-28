import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bus,
  Camera,
  CheckCircle2,
  Circle,
  CloudRain,
  CloudSnow,
  Coffee,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  Eye,
  FlipHorizontal2,
  Fuel,
  Gamepad2,
  GitFork,
  Lightbulb,
  Map as MapIcon,
  Moon,
  ParkingSquare,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
  X,
} from 'lucide-react';
import { computeMirrorLayout, MirrorLayout } from './SimulatorCanvas';
import { PRACTICE_LESSONS, WEATHER_PHYSICS } from '../sim/constants';
import {
  AccidentIncident,
  ActiveFacilityInfo,
  CameraMode,
  MapDefinition,
  MapTask,
  RoadZone,
  VehicleTelemetry,
  WeatherType,
} from '../types/sim';

interface CockpitHUDProps {
  mapDef: MapDefinition;
  weather: WeatherType;
  cameraMode: CameraMode;
  mirrorsEnabled: boolean;
  telemetry: VehicleTelemetry;
  currentZone: RoadZone | null;
  activeFacility: ActiveFacilityInfo | null;
  upcomingIntersection: {
    name: string;
    signal: 'green' | 'amber' | 'red';
    distMeters: number;
    turnDirection?: 'straight' | 'left' | 'right';
    turnLabel?: string;
  } | null;
  diversionPrompt: {
    name: string;
    leftLabel: string;
    rightLabel: string;
  } | null;
  tasks: MapTask[];
  timeRemainingSec: number;
  practiceLessonIdx: number;
  muted: boolean;
  marks: number;
  incidents: AccidentIncident[];
  gamepadConnected: boolean;
  gamepadName: string;
  onChangeWeather: (w: WeatherType) => void;
  onCycleCamera: () => void;
  onToggleMirrors: () => void;
  onOpenGarage: () => void;
  onOpenMaps: () => void;
  onResetCar: () => void;
  onCycleLights: () => void;
  onToggleWipers: () => void;
  onToggleMute: () => void;
  onSelectPracticeStep: (idx: number) => void;
  onChooseJunctionDirection?: (dir: 'left' | 'straight' | 'right') => void;
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export const CockpitHUD: React.FC<CockpitHUDProps> = ({
  mapDef,
  weather,
  cameraMode,
  mirrorsEnabled,
  telemetry,
  currentZone,
  activeFacility,
  upcomingIntersection,
  diversionPrompt,
  tasks,
  timeRemainingSec,
  practiceLessonIdx,
  muted,
  marks,
  incidents,
  gamepadConnected,
  gamepadName,
  onChangeWeather,
  onCycleCamera,
  onToggleMirrors,
  onOpenGarage,
  onOpenMaps,
  onResetCar,
  onCycleLights,
  onToggleWipers,
  onToggleMute,
  onSelectPracticeStep,
  onChooseJunctionDirection,
}) => {
  const [mirrorLayout, setMirrorLayout] = useState<MirrorLayout>(() =>
    computeMirrorLayout(window.innerWidth, window.innerHeight)
  );
  const [rightMenuOpen, setRightMenuOpen] = useState(false);
  const [showControls, setShowControls] = useState(false);

  useEffect(() => {
    const onResize = () => {
      setMirrorLayout(computeMirrorLayout(window.innerWidth, window.innerHeight));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isPractice = mapDef.id === 'practice';
  const activeLesson =
    PRACTICE_LESSONS[Math.min(practiceLessonIdx, PRACTICE_LESSONS.length - 1)];

  const WeatherIcon =
    weather === 'night'
      ? Moon
      : weather === 'rain'
        ? CloudRain
        : weather === 'snow'
          ? CloudSnow
          : weather === 'fog'
            ? Wind
            : Sun;

  const urgentTime = !isPractice && timeRemainingSec <= 20;

  const lightLabel =
    telemetry.headlightMode === 'high'
      ? 'High + Fog'
      : telemetry.headlightMode === 'low'
        ? 'Low Beam'
        : 'Lights Off';

  const leftBlinkerLit =
    (telemetry.blinker === 'left' || telemetry.blinker === 'hazard') &&
    telemetry.blinkerLit;
  const rightBlinkerLit =
    (telemetry.blinker === 'right' || telemetry.blinker === 'hazard') &&
    telemetry.blinkerLit;

  return (
    <>
      {/* Live WebGL Mirror Bezels (aligned with WebGL Ortho mirror quads) */}
      {mirrorsEnabled && cameraMode !== 'garage' && (
        <div className="pointer-events-none fixed inset-0 z-10">
          {/* Center Rearview Mirror Housing */}
          <div
            style={{
              left: mirrorLayout.rear.left - 3,
              top: mirrorLayout.rear.top - 3,
              width: mirrorLayout.rear.width + 6,
              height: mirrorLayout.rear.height + 6,
            }}
            className="fixed rounded-xl border-2 border-zinc-700/90 shadow-2xl"
          >
            <span className="absolute -bottom-4 left-1/2 -translate-x-1/2 rounded bg-zinc-950/90 px-2 py-0.5 text-[9px] font-semibold tracking-wider text-zinc-400">
              REARVIEW
            </span>
          </div>

          {/* Left Side Mirror Housing */}
          <div
            style={{
              left: mirrorLayout.left.left - 3,
              top: mirrorLayout.left.top - 3,
              width: mirrorLayout.left.width + 6,
              height: mirrorLayout.left.height + 6,
            }}
            className={`fixed rounded-xl border-2 shadow-2xl transition-colors ${
              leftBlinkerLit ? 'border-amber-400' : 'border-zinc-700/90'
            }`}
          >
            <div className="absolute -top-4 left-1 flex items-center gap-1 rounded bg-zinc-950/90 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-400">
              <span>LEFT</span>
              {leftBlinkerLit && <ArrowLeft className="h-2.5 w-2.5 text-amber-400" />}
            </div>
          </div>

          {/* Right Side Mirror Housing */}
          <div
            style={{
              left: mirrorLayout.right.left - 3,
              top: mirrorLayout.right.top - 3,
              width: mirrorLayout.right.width + 6,
              height: mirrorLayout.right.height + 6,
            }}
            className={`fixed rounded-xl border-2 shadow-2xl transition-colors ${
              rightBlinkerLit ? 'border-amber-400' : 'border-zinc-700/90'
            }`}
          >
            <div className="absolute -top-4 right-1 flex items-center gap-1 rounded bg-zinc-950/90 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-400">
              {rightBlinkerLit && <ArrowRight className="h-2.5 w-2.5 text-amber-400" />}
              <span>RIGHT</span>
            </div>
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-4 p-4">
        {/* Top-Left: Minimal Ahead-Focused Navigation, Practice Phase & Alerts */}
        <div className="pointer-events-auto flex max-w-[300px] sm:max-w-[330px] flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-950/88 p-2.5 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span className="truncate">{mapDef.difficultyLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="flex items-center gap-1 text-zinc-300 shrink-0">
                  <WeatherIcon className="h-3 w-3" />
                  {WEATHER_PHYSICS[weather].label}
                </span>
              </div>
              <h1 className="truncate font-display text-base font-bold tracking-tight text-white">
                {mapDef.name}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div
                className={`rounded-lg border px-2.5 py-1.5 text-right ${
                  marks < 45
                    ? 'border-red-500/60 bg-red-950/80 text-red-200'
                    : marks < 80
                      ? 'border-amber-500/50 bg-amber-950/60 text-amber-200'
                      : 'border-emerald-500/40 bg-emerald-950/50 text-emerald-200'
                }`}
              >
                <div className="flex items-center justify-end gap-1 text-[10px] font-medium opacity-80">
                  {marks < 65 ? (
                    <ShieldAlert className="h-3 w-3" />
                  ) : (
                    <ShieldCheck className="h-3 w-3" />
                  )}
                  <span>MARKS</span>
                </div>
                <div className="font-mono-num text-lg font-bold leading-tight">
                  {marks}
                </div>
              </div>

              {!isPractice ? (
                <div
                  className={`rounded-lg border px-3 py-1.5 text-right ${
                    urgentTime
                      ? 'border-red-500/60 bg-red-950/80 text-red-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-100'
                  }`}
                >
                  <div className="text-[10px] font-medium text-zinc-400">TIME LEFT</div>
                  <div className="font-mono-num text-xl font-bold leading-tight">
                    {formatTimer(timeRemainingSec)}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-sky-500/40 bg-sky-950/60 px-2.5 py-1 text-xs font-semibold text-sky-300 whitespace-nowrap">
                  Untimed Practice
                </div>
              )}
            </div>
          </div>

          {incidents.length > 0 && (() => {
            const fatalCount = incidents.filter((i) => i.outcome === 'fatal').length;
            const injuryCount = incidents.filter(
              (i) => i.outcome === 'injury' && (i.category === 'pedestrian' || i.category === 'cyclist')
            ).length;
            const minorHumanCount = incidents.filter(
              (i) => i.outcome === 'minor' && (i.category === 'pedestrian' || i.category === 'cyclist')
            ).length;
            const vehiclePropCount = incidents.filter(
              (i) => i.category === 'vehicle' || i.category === 'property'
            ).length;
            const latest = incidents[incidents.length - 1];
            return (
              <div className="rounded-lg border border-red-500/40 bg-red-950/55 px-2.5 py-1.5 text-[11px] text-red-100">
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <span>
                    {fatalCount > 0 && `Fatal: ${fatalCount} · `}
                    {injuryCount > 0 && `Injured: ${injuryCount} · `}
                    {minorHumanCount > 0 && `Knockdown: ${minorHumanCount} · `}
                    {vehiclePropCount > 0 && `Accidents: ${vehiclePropCount}`}
                  </span>
                  <span className="font-mono-num text-red-300">
                    -{latest.marksDeducted} ({latest.label})
                  </span>
                </div>
              </div>
            );
          })()}

          {currentZone && (
            <div
              className={`flex items-center justify-between gap-2.5 rounded-lg border px-2.5 py-1.5 ${
                currentZone.kind !== 'highway' &&
                telemetry.speedKmh > currentZone.speedLimitKmh + 6
                  ? 'border-red-500/60 bg-red-950/75'
                  : currentZone.kind === 'highway'
                    ? 'border-emerald-500/40 bg-emerald-950/45'
                    : 'border-amber-500/45 bg-amber-950/40'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {currentZone.kind === 'highway' ? (
                  <div className="flex h-8 w-8 shrink-0 flex-col items-center justify-center rounded-md border border-emerald-300/70 bg-emerald-700 text-white">
                    <span className="font-mono-num text-xs font-extrabold leading-none">
                      {currentZone.speedLimitKmh}
                    </span>
                    <span className="text-[7px] font-bold leading-none">HWY</span>
                  </div>
                ) : (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[3px] border-red-600 bg-white font-mono-num text-xs font-extrabold text-zinc-950">
                    {currentZone.speedLimitKmh}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-white">
                    {currentZone.name}
                  </div>
                  <div className="text-[10px] font-medium text-zinc-300">
                    {currentZone.kind === 'highway'
                      ? `Highway Speed Zone (${currentZone.speedLimitKmh} km/h)`
                      : `City ${currentZone.speedLimitKmh} km/h Zone`}
                  </div>
                </div>
              </div>
              {currentZone.kind !== 'highway' &&
                telemetry.speedKmh > currentZone.speedLimitKmh + 6 && (
                  <span className="shrink-0 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white whitespace-nowrap">
                    SLOW DOWN
                  </span>
                )}
            </div>
          )}

          {upcomingIntersection && (
            <div
              className={`flex flex-col gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                upcomingIntersection.signal === 'red'
                  ? 'border-red-500/60 bg-red-950/75 text-red-100'
                  : upcomingIntersection.signal === 'amber'
                    ? 'border-amber-500/60 bg-amber-950/75 text-amber-100'
                    : 'border-emerald-500/45 bg-emerald-950/60 text-emerald-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-3 w-3 shrink-0 rounded-full border border-white/40 ${
                      upcomingIntersection.signal === 'red'
                        ? 'bg-red-500'
                        : upcomingIntersection.signal === 'amber'
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                    }`}
                  />
                  <span className="truncate font-medium">
                    {upcomingIntersection.name} · {upcomingIntersection.distMeters}m
                  </span>
                </div>
                <span className="shrink-0 font-bold uppercase text-[10px]">
                  {upcomingIntersection.signal === 'red'
                    ? 'RED · STOP'
                    : upcomingIntersection.signal === 'amber'
                      ? 'AMBER'
                      : 'GREEN'}
                </span>
              </div>
              {upcomingIntersection.turnDirection &&
                upcomingIntersection.turnDirection !== 'straight' && (
                  <div className="flex items-center justify-between gap-2 rounded bg-amber-500/20 border border-amber-400/50 px-2 py-1 text-[11px] font-bold text-amber-200">
                    <span className="flex items-center gap-1.5">
                      {upcomingIntersection.turnDirection === 'left' ? (
                        <CornerUpLeft className="h-3.5 w-3.5 text-amber-300" />
                      ) : (
                        <CornerUpRight className="h-3.5 w-3.5 text-amber-300" />
                      )}
                      {upcomingIntersection.turnDirection === 'left'
                        ? 'SUGGESTED: LEFT'
                        : 'SUGGESTED: RIGHT'}
                      {upcomingIntersection.turnLabel
                        ? ` · ${upcomingIntersection.turnLabel}`
                        : ''}
                    </span>
                    <span className="font-mono-num text-[10px] text-amber-100">
                      [{upcomingIntersection.turnDirection === 'left' ? 'Z' : 'X'}]
                    </span>
                  </div>
                )}
              <div className="grid grid-cols-3 gap-1 pt-0.5">
                {(['left', 'straight', 'right'] as const).map((dir) => {
                  const isActive =
                    dir === 'left'
                      ? telemetry.blinker === 'left'
                      : dir === 'right'
                        ? telemetry.blinker === 'right'
                        : telemetry.blinker === 'off';
                  const isSuggested =
                    (upcomingIntersection.turnDirection ?? 'straight') === dir;
                  return (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => onChooseJunctionDirection?.(dir)}
                      className={`flex items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[10px] font-bold transition-colors ${
                        isActive
                          ? 'border-sky-300 bg-sky-500/35 text-white'
                          : isSuggested
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                            : 'border-white/20 bg-zinc-950/60 text-zinc-200 hover:bg-zinc-900/90'
                      }`}
                    >
                      {dir === 'left' ? (
                        <ArrowLeft className="h-3 w-3 shrink-0" />
                      ) : dir === 'straight' ? (
                        <ArrowUp className="h-3 w-3 shrink-0" />
                      ) : (
                        <ArrowRight className="h-3 w-3 shrink-0" />
                      )}
                      <span className="capitalize">{dir}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {telemetry.windshieldBuildup >= 0.22 &&
            ((weather === 'rain' && !telemetry.wipersOn) ||
              (weather === 'snow' && (!telemetry.wipersOn || telemetry.headlightMode === 'off')) ||
              (weather === 'fog' && telemetry.headlightMode !== 'high')) && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-400/60 bg-sky-950/85 px-2.5 py-1.5 text-xs text-sky-100">
                <span className="font-semibold">
                  {weather === 'rain'
                    ? 'Rain on Windscreen — Press K (Wipers)'
                    : weather === 'snow'
                      ? !telemetry.wipersOn
                        ? 'Snow Buildup — Press K (Wipers)'
                        : 'Frost Haze — Turn Lights ON (L)'
                      : 'Fog Mist on Glass — Press L (High+Fog Lights)'}
                </span>
                <span className="font-mono-num shrink-0 rounded bg-sky-800/80 px-1.5 py-0.5 text-[10px] font-bold">
                  {Math.round(telemetry.windshieldBuildup * 100)}%
                </span>
              </div>
            )}

          {diversionPrompt && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-sky-500/50 bg-sky-950/70 px-2.5 py-1.5 text-xs text-sky-100">
              <div className="flex items-center gap-1.5 min-w-0">
                <GitFork className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span className="truncate font-semibold">{diversionPrompt.name}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => onChooseJunctionDirection?.('left')}
                  className={`flex items-center justify-center gap-0.5 rounded border px-1 py-0.5 text-[10px] font-semibold transition-colors ${
                    telemetry.blinker === 'left'
                      ? 'border-sky-300 bg-sky-500/35 text-white'
                      : 'border-sky-400/40 bg-sky-950/80 text-sky-100 hover:bg-sky-900'
                  }`}
                >
                  <ArrowLeft className="h-2.5 w-2.5 shrink-0" />
                  <span className="truncate">{diversionPrompt.leftLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChooseJunctionDirection?.('straight')}
                  className={`flex items-center justify-center gap-0.5 rounded border px-1 py-0.5 text-[10px] font-semibold transition-colors ${
                    telemetry.blinker === 'off'
                      ? 'border-sky-300 bg-sky-500/35 text-white'
                      : 'border-sky-400/40 bg-sky-950/80 text-sky-100 hover:bg-sky-900'
                  }`}
                >
                  <ArrowUp className="h-2.5 w-2.5 shrink-0" />
                  <span>Straight</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChooseJunctionDirection?.('right')}
                  className={`flex items-center justify-center gap-0.5 rounded border px-1 py-0.5 text-[10px] font-semibold transition-colors ${
                    telemetry.blinker === 'right'
                      ? 'border-sky-300 bg-sky-500/35 text-white'
                      : 'border-sky-400/40 bg-sky-950/80 text-sky-100 hover:bg-sky-900'
                  }`}
                >
                  <span className="truncate">{diversionPrompt.rightLabel}</span>
                  <ArrowRight className="h-2.5 w-2.5 shrink-0" />
                </button>
              </div>
            </div>
          )}

          {activeFacility && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-400/50 bg-amber-950/70 px-2.5 py-1.5 text-xs text-amber-100">
              <div className="flex items-center gap-2 min-w-0">
                {activeFacility.kind === 'fuel' ? (
                  <Fuel className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                ) : activeFacility.kind === 'rest' ? (
                  <Coffee className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                ) : activeFacility.kind === 'bus_stop' ? (
                  <Bus className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                ) : (
                  <ParkingSquare className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                )}
                <span className="truncate font-semibold">
                  {activeFacility.name}
                  {activeFacility.slotLabel ? ` (${activeFacility.slotLabel})` : ''}
                </span>
              </div>
              <span className="shrink-0 rounded bg-zinc-900/90 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 whitespace-nowrap">
                {activeFacility.isStopped
                  ? activeFacility.kind === 'fuel'
                    ? 'REFUELING...'
                    : activeFacility.kind === 'rest'
                      ? 'RESTING...'
                      : 'PARKED'
                  : 'STOP TO USE'}
              </span>
            </div>
          )}

          {isPractice ? (
            <div className="border-t border-zinc-800/80 pt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-sky-300">
                  Phase {activeLesson.step}/{PRACTICE_LESSONS.length}: {activeLesson.title}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {PRACTICE_LESSONS.map((lesson, idx) => (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => onSelectPracticeStep(idx)}
                      title={lesson.title}
                      className={`h-1.5 w-3.5 rounded-full transition-colors ${
                        idx < practiceLessonIdx
                          ? 'bg-emerald-500'
                          : idx === practiceLessonIdx
                            ? 'bg-sky-400'
                            : 'bg-zinc-800 hover:bg-zinc-700'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-zinc-200">
                {activeLesson.instruction}
              </p>
            </div>
          ) : (() => {
            const completedCount = tasks.filter((t) => t.completed).length;
            const currentIdx = tasks.findIndex((t) => !t.completed);
            const currentTask = currentIdx >= 0 ? tasks[currentIdx] : null;
            const nextTask =
              currentIdx >= 0 && currentIdx + 1 < tasks.length
                ? tasks[currentIdx + 1]
                : null;

            return (
              <div className="space-y-1.5 border-t border-zinc-800/80 pt-2">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  <span>Ahead</span>
                  <span className="font-mono-num text-zinc-300">
                    {completedCount}/{tasks.length} Done
                  </span>
                </div>

                {currentTask ? (
                  <div className="flex items-start gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/85 px-2 py-1.5 text-xs text-zinc-100">
                    <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span className="truncate">{currentTask.title}</span>
                        <span className="font-mono-num text-[11px] text-amber-300 shrink-0">
                          {currentTask.progress}/{currentTask.targetProgress}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400 leading-snug">
                        {currentTask.description}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-lg bg-emerald-950/40 px-2 py-1.5 text-xs text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span className="font-semibold">All Objectives Complete</span>
                  </div>
                )}

                {nextTask && (
                  <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-zinc-400">
                    <span className="truncate">Next: {nextTask.title}</span>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Top-Right: Hidden by Default Behind Compact Toggle Button */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5">
            {gamepadConnected && !rightMenuOpen && (
              <span
                title={gamepadName || 'Gamepad Ready'}
                className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-zinc-950/90 px-2 py-1.5 text-[11px] font-medium text-emerald-300 shadow-lg"
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                Pad
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setRightMenuOpen((prev) => {
                  const next = !prev;
                  if (!next) setShowControls(false);
                  return next;
                });
              }}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-xl transition-colors ${
                rightMenuOpen
                  ? 'border-zinc-700 bg-zinc-900 text-white'
                  : 'border-zinc-800 bg-zinc-950/88 text-zinc-200 hover:bg-zinc-900'
              }`}
              title={rightMenuOpen ? 'Hide Menu' : 'Open Quick Menu'}
            >
              {rightMenuOpen ? (
                <>
                  <X className="h-3.5 w-3.5" />
                  <span>Hide</span>
                </>
              ) : (
                <>
                  <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
                  <span>Menu</span>
                </>
              )}
            </button>
          </div>

          {rightMenuOpen && (
            <>
              {isPractice && (
                <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950/92 p-1 shadow-xl">
                  {(['clear', 'night', 'rain', 'fog', 'snow'] as WeatherType[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onChangeWeather(w)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                        weather === w
                          ? 'bg-zinc-100 text-zinc-950'
                          : 'text-zinc-300 hover:bg-zinc-900'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/92 p-1.5 shadow-xl max-w-md">
                <button
                  type="button"
                  onClick={onCycleCamera}
                  className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-800 transition-colors whitespace-nowrap"
                  title="Switch Camera View (V)"
                >
                  <Camera className="h-3.5 w-3.5 text-amber-400" />
                  <span className="capitalize">{cameraMode}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleMirrors}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    mirrorsEnabled
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                  title="Toggle Rear & Side Mirrors (M)"
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  Mirrors
                </button>

                <button
                  type="button"
                  onClick={onCycleLights}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    telemetry.headlightMode === 'high'
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                      : telemetry.headlightMode === 'low'
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                  title="Cycle Headlights & Fog Lights (L)"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  {lightLabel}
                </button>

                <button
                  type="button"
                  onClick={onToggleWipers}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    telemetry.wipersOn
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                  title="Windshield Wipers (K)"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Wipers
                </button>

                <button
                  type="button"
                  onClick={onOpenGarage}
                  className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-800 transition-colors whitespace-nowrap"
                >
                  <Wrench className="h-3.5 w-3.5 text-sky-400" />
                  Customize
                </button>

                <button
                  type="button"
                  onClick={onOpenMaps}
                  className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400 transition-colors whitespace-nowrap"
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  Maps
                </button>

                <button
                  type="button"
                  onClick={() => setShowControls((v) => !v)}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    gamepadConnected
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
                      : showControls
                        ? 'bg-zinc-800 text-zinc-100 border border-zinc-700'
                        : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                  title="Controller & Keyboard Bindings"
                >
                  <Gamepad2 className="h-3.5 w-3.5" />
                  <span>{gamepadConnected ? 'Pad Ready' : 'Controls'}</span>
                </button>

                <button
                  type="button"
                  onClick={onResetCar}
                  className="rounded-lg bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 transition-colors"
                  title="Reset Car to Start"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={onToggleMute}
                  className="rounded-lg bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 transition-colors"
                  title={muted ? 'Unmute Engine Audio' : 'Mute Engine Audio'}
                >
                  {muted ? (
                    <VolumeX className="h-4 w-4 text-zinc-500" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
              </div>
            </>
          )}

          {rightMenuOpen && showControls && (
            <div className="w-[340px] rounded-xl border border-zinc-700/90 bg-zinc-950/95 p-3.5 text-xs text-zinc-200 shadow-2xl">
              <div className="mb-2.5 flex items-center justify-between border-b border-zinc-800 pb-2">
                <div className="flex items-center gap-2">
                  <Gamepad2
                    className={`h-4 w-4 ${
                      gamepadConnected ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  />
                  <span className="font-semibold text-zinc-100">
                    Controller & Keyboard
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowControls(false)}
                  className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                  aria-label="Close controls overlay"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div
                className={`mb-2.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                  gamepadConnected
                    ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-900/90 text-zinc-400'
                }`}
              >
                {gamepadConnected
                  ? `Connected: ${gamepadName || 'Standard Gamepad'} (Rumble On)`
                  : 'Plug in any Xbox / PlayStation / USB gamepad and press any button'}
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Steer</span>
                  <span className="font-mono-num text-zinc-100">L-Stick / A·D</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Gas / Brake</span>
                  <span className="font-mono-num text-zinc-100">RT·LT / W·S</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Full Clutch</span>
                  <span className="font-mono-num text-zinc-100">LB / L-Shift</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Half-Clutch</span>
                  <span className="font-mono-num text-zinc-100">R-Stick ↓ / F</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Shift Up / Dn</span>
                  <span className="font-mono-num text-zinc-100">B·A / E·Q</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Handbrake</span>
                  <span className="font-mono-num text-zinc-100">X / Space</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Blinkers</span>
                  <span className="font-mono-num text-zinc-100">D-L·R / Z·X</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Hazards</span>
                  <span className="font-mono-num text-zinc-100">D-Up / B</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Lights / Wipers</span>
                  <span className="font-mono-num text-zinc-100">RB·R3 / L·K</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Start/Stop (N)</span>
                  <span className="font-mono-num text-zinc-100">Start / I</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Rapid Accel</span>
                  <span className="font-mono-num text-zinc-100">Hold W / ↑</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Speed Limit Hold</span>
                  <span className="font-mono-num text-zinc-100">2× Press W / ↑</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Camera / Mirrors</span>
                  <span className="font-mono-num text-zinc-100">Y·Sel / V·M</span>
                </div>
              </div>
              <p className="mt-2 border-t border-zinc-800/80 pt-1.5 text-[10px] text-zinc-400 leading-snug">
                Tip: Shift to Neutral (N) and press I to shut off the engine with auto-handbrake. Double-press W/↑ to maintain the active speed limit, or use K (Wipers) & L (Fog Lights) in bad weather.
              </p>
            </div>
          )}

          {rightMenuOpen && (
            <div className="hidden xl:flex items-center gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/80 px-3 py-1 text-[11px] text-zinc-400">
              <Compass className="h-3.5 w-3.5 text-zinc-500" />
              <span>I (N): Engine On/Off</span>
              <span aria-hidden="true">·</span>
              <span>Hold W/↑: Rapid</span>
              <span aria-hidden="true">·</span>
              <span>2× W/↑: Speed Limit</span>
              <span aria-hidden="true">·</span>
              <span>K/L: Wipers/Fog</span>
            </div>
          )}
        </div>
      </div>
    </>
  );
};

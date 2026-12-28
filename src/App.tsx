import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Flag, RotateCcw, TimerOff, Trophy } from 'lucide-react';
import { CockpitHUD } from './components/CockpitHUD';
import { CockpitInteriorOverlay } from './components/CockpitInteriorOverlay';
import { GarageModal } from './components/GarageModal';
import { MapSelectorModal } from './components/MapSelectorModal';
import { PedalsAndShifter } from './components/PedalsAndShifter';
import { PreDriveSetupModal } from './components/PreDriveSetupModal';
import { SimCommandBridge, SimulatorCanvas } from './components/SimulatorCanvas';
import { WindshieldOverlay } from './components/WindshieldOverlay';
import { useTiltSteering } from './hooks/useTiltSteering';
import { audioEngine } from './sim/audio';
import {
  CHASSIS_SPECS,
  DEFAULT_CAR_CONFIG,
  MAP_DEFINITIONS,
  PRACTICE_LESSONS,
  STORAGE_KEY,
} from './sim/constants';
import {
  AccidentCategory,
  AccidentIncident,
  AccidentOutcome,
  ActiveFacilityInfo,
  CameraMode,
  CarCustomization,
  DifficultyId,
  MapTask,
  RoadZone,
  SavedProgress,
  VehicleTelemetry,
  WeatherType,
} from './types/sim';

const NEXT_MAP: Record<DifficultyId, DifficultyId | null> = {
  practice: 'easy',
  easy: 'intercity',
  intercity: 'medium',
  medium: 'hard',
  hard: null,
};

function loadProgress(): SavedProgress {
  const baseUnlocked: DifficultyId[] = ['practice', 'easy', 'intercity'];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedProgress>;
      const unlockedSet = new Set<DifficultyId>([
        ...baseUnlocked,
        ...(parsed.unlockedMaps || []),
      ]);
      return {
        unlockedMaps: Array.from(unlockedSet),
        bestTimes: parsed.bestTimes || {},
        completedPractice: Boolean(parsed.completedPractice),
        carConfig: { ...DEFAULT_CAR_CONFIG, ...(parsed.carConfig || {}) },
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    unlockedMaps: baseUnlocked,
    bestTimes: {},
    completedPractice: false,
    carConfig: DEFAULT_CAR_CONFIG,
  };
}

function buildInitialTasks(mapId: DifficultyId): MapTask[] {
  return MAP_DEFINITIONS[mapId].tasks.map((t) => ({
    ...t,
    progress: 0,
    completed: false,
  }));
}

export default function App() {
  const [progress, setProgress] = useState<SavedProgress>(() => loadProgress());
  const [mapId, setMapId] = useState<DifficultyId>('practice');
  const [weather, setWeather] = useState<WeatherType>(
    MAP_DEFINITIONS.practice.initialWeather
  );
  const [cameraMode, setCameraMode] = useState<CameraMode>('cockpit');
  const [prevDriveCamera, setPrevDriveCamera] = useState<CameraMode>('cockpit');
  const [mirrorsEnabled, setMirrorsEnabled] = useState<boolean>(true);
  const [showGarage, setShowGarage] = useState(false);
  const [showMaps, setShowMaps] = useState(false);
  const [showPreDrive, setShowPreDrive] = useState(true);
  const [muted, setMuted] = useState(false);
  const [gamepadConnected, setGamepadConnected] = useState(false);
  const [gamepadName, setGamepadName] = useState('');
  const tilt = useTiltSteering();

  const [tasks, setTasks] = useState<MapTask[]>(() => buildInitialTasks('practice'));
  const [timeRemainingSec, setTimeRemainingSec] = useState<number>(
    MAP_DEFINITIONS.practice.timeLimitSec
  );
  const [runOutcome, setRunOutcome] = useState<'none' | 'won' | 'lost'>('none');
  const [lossReason, setLossReason] = useState<'timeout' | 'marks_depleted'>('timeout');
  const [completionTimeSec, setCompletionTimeSec] = useState<number>(0);
  const [practiceLessonIdx, setPracticeLessonIdx] = useState<number>(0);
  const [marks, setMarks] = useState<number>(100);
  const [incidents, setIncidents] = useState<AccidentIncident[]>([]);
  const [collisionBanner, setCollisionBanner] = useState<{
    text: string;
    tone: 'minor' | 'injury' | 'fatal';
  } | null>(null);
  const [roadAlertBanner, setRoadAlertBanner] = useState<{
    text: string;
    tone: 'info' | 'warn';
  } | null>(null);
  const [currentZone, setCurrentZone] = useState<RoadZone | null>(
    () => MAP_DEFINITIONS.practice.zones[0] ?? null
  );
  const [activeFacility, setActiveFacility] = useState<ActiveFacilityInfo | null>(null);
  const [upcomingIntersection, setUpcomingIntersection] = useState<{
    name: string;
    signal: 'green' | 'amber' | 'red';
    distMeters: number;
    turnDirection?: 'straight' | 'left' | 'right';
    turnLabel?: string;
  } | null>(null);
  const [diversionPrompt, setDiversionPrompt] = useState<{
    name: string;
    leftLabel: string;
    rightLabel: string;
  } | null>(null);

  const [telemetry, setTelemetry] = useState<VehicleTelemetry>({
    speedKmh: 0,
    rpm: 850,
    redlineRpm: CHASSIS_SPECS[progress.carConfig.chassis].redlineRpm,
    gear: 'N',
    engineRunning: true,
    stalled: false,
    handbrakeLocked: false,
    handbrakeActive: false,
    speedLimitHold: false,
    speedLimitTargetKmh: null,
    accelMode: 'manual',
    clutchBite: 0,
    inBiteZone: false,
    throttle: 0,
    brake: 0,
    clutch: 0,
    steerAngle: 0,
    steeringWheelNorm: 0,
    steeringLockSide: 'none',
    wheelSlip: 0,
    pitchRad: 0,
    rollRad: 0,
    engineShake: 0,
    engineStrainReason: 'none',
    gForceLat: 0,
    gForceLong: 0,
    distanceMeters: 0,
    headlightMode: 'low',
    wipersOn: false,
    wiperPhase: 0,
    windshieldBuildup: 0,
    windshieldKind: 'none',
    blinker: 'off',
    blinkerLit: false,
    fuelPct: 78,
    restPct: 84,
    shiftHint: null,
  });

  const bridgeRef = useRef<SimCommandBridge | null>(null);
  const mapDef = MAP_DEFINITIONS[mapId];

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // ignore storage errors
    }
  }, [progress]);

  useEffect(() => {
    if (
      mapId === 'practice' ||
      showPreDrive ||
      showGarage ||
      showMaps ||
      runOutcome !== 'none'
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setTimeRemainingSec((prev) => {
        if (prev <= 0.25) {
          setRunOutcome('lost');
          audioEngine.playChime('warning');
          return 0;
        }
        const next = prev - 0.25;
        const limit = mapDef.timeLimitSec;
        if (limit > 0 && mapDef.weatherSchedule.length > 1) {
          const elapsedRatio = Math.min(0.999, Math.max(0, (limit - next) / limit));
          const slot = Math.floor(elapsedRatio * mapDef.weatherSchedule.length);
          const scheduledWeather = mapDef.weatherSchedule[slot];
          if (scheduledWeather) {
            setWeather((curr) => (curr === scheduledWeather ? curr : scheduledWeather));
          }
        }
        return next;
      });
    }, 250);

    return () => window.clearInterval(timer);
  }, [mapId, mapDef, showPreDrive, showGarage, showMaps, runOutcome]);

  useEffect(() => {
    if (!collisionBanner) return;
    const t = window.setTimeout(() => setCollisionBanner(null), 1800);
    return () => window.clearTimeout(t);
  }, [collisionBanner]);

  useEffect(() => {
    if (!roadAlertBanner) return;
    const t = window.setTimeout(() => setRoadAlertBanner(null), 3200);
    return () => window.clearTimeout(t);
  }, [roadAlertBanner]);

  const startStage = useCallback((id: DifficultyId) => {
    const def = MAP_DEFINITIONS[id];
    setMapId(id);
    setWeather(def.initialWeather);
    setTasks(buildInitialTasks(id));
    setTimeRemainingSec(def.timeLimitSec);
    setRunOutcome('none');
    setLossReason('timeout');
    setMarks(100);
    setIncidents([]);
    setCollisionBanner(null);
    setCompletionTimeSec(0);
    setShowMaps(false);
    setShowGarage(false);
    setShowPreDrive(false);
    setCameraMode('cockpit');
    setCurrentZone(def.zones[0] ?? null);
    setActiveFacility(null);
    setUpcomingIntersection(null);
    setDiversionPrompt(null);
    setRoadAlertBanner(null);
    if (id === 'practice') {
      setPracticeLessonIdx(0);
    }
    bridgeRef.current?.resetCar();
  }, []);

  const handleTelemetry = useCallback(
    (tel: VehicleTelemetry, gpActive: boolean, gpName: string) => {
      setTelemetry(tel);
      setGamepadConnected(gpActive);
      setGamepadName((prev) => (prev === gpName ? prev : gpName));

      if (mapId === 'practice') {
        setPracticeLessonIdx((curr) => {
          if (curr === 0 && tel.gear === '1') {
            audioEngine.playChime('checkpoint');
            return 1;
          }
          if (curr === 1 && tel.speedKmh >= 25) {
            audioEngine.playChime('checkpoint');
            return 2;
          }
          if (
            curr === 2 &&
            (tel.gear === '3' || tel.gear === '4' || tel.gear === '5') &&
            tel.speedKmh >= 65
          ) {
            audioEngine.playChime('checkpoint');
            return 3;
          }
          if (
            curr === 3 &&
            tel.speedKmh <= 18 &&
            (tel.gear === '1' || tel.gear === '2' || tel.gear === 'N')
          ) {
            audioEngine.playChime('complete');
            setProgress((p) =>
              p.completedPractice ? p : { ...p, completedPractice: true }
            );
            return 4;
          }
          return curr;
        });
      }
    },
    [mapId]
  );

  const handleTaskEvent = useCallback(
    (evt: {
      trackS: number;
      speedKmh: number;
      newOvertakes: number;
      collided: boolean;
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
      diversionAlert: string | null;
      hazardWarning: string | null;
      impactLabel: string | null;
      accidentEvent: {
        category: AccidentCategory;
        outcome: AccidentOutcome;
        label: string;
        speedKmh: number;
        marksDeducted: number;
      } | null;
    }) => {
      setCurrentZone((prev) =>
        prev?.id === evt.currentZone?.id ? prev : evt.currentZone
      );
      setActiveFacility(evt.activeFacility);
      setUpcomingIntersection(evt.upcomingIntersection);
      setDiversionPrompt(evt.diversionPrompt);

      if (evt.diversionAlert) {
        setRoadAlertBanner({ text: evt.diversionAlert, tone: 'info' });
        audioEngine.playChime('checkpoint');
      } else if (evt.hazardWarning) {
        setRoadAlertBanner({ text: evt.hazardWarning, tone: 'warn' });
      }

      if (evt.accidentEvent) {
        const ae = evt.accidentEvent;
        const isHuman = ae.category === 'pedestrian' || ae.category === 'cyclist';
        const outcomeTag = isHuman
          ? ae.outcome === 'fatal'
            ? 'FATAL CASUALTY'
            : ae.outcome === 'injury'
              ? 'SERIOUS INJURY'
              : 'MINOR KNOCKDOWN'
          : ae.category === 'vehicle'
            ? ae.outcome === 'injury'
              ? 'SEVERE TRAFFIC CRASH'
              : 'VEHICLE ACCIDENT'
            : 'MERE PROPERTY ACCIDENT';

        setCollisionBanner({
          text: `${outcomeTag}: ${ae.label} · -${ae.marksDeducted} Marks (${ae.speedKmh} km/h)`,
          tone: ae.outcome,
        });
        setIncidents((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            outcome: ae.outcome,
            category: ae.category,
            label: ae.label,
            marksDeducted: ae.marksDeducted,
            speedKmh: ae.speedKmh,
            timestampSec: Math.round(timeRemainingSec),
          },
        ]);
        setMarks((prevMarks) => {
          const next = Math.max(0, prevMarks - ae.marksDeducted);
          if (next <= 0 && mapId !== 'practice' && runOutcome === 'none') {
            setLossReason('marks_depleted');
            setRunOutcome('lost');
          }
          return next;
        });
      } else if (evt.collided) {
        setCollisionBanner({
          text: evt.impactLabel
            ? `Impact: ${evt.impactLabel}`
            : 'Obstacle Impact — Watch Clearance',
          tone: 'minor',
        });
      }

      if (mapId === 'practice' || runOutcome !== 'none') return;

      setTasks((prevTasks) => {
        let changed = false;
        const nextTasks = prevTasks.map((task, idx) => {
          if (task.completed) return task;
          if (task.requiresPreviousCompleted && idx > 0 && !prevTasks[idx - 1].completed) {
            return task;
          }

          if (task.type === 'checkpoint' && task.trackS !== undefined) {
            const diff = Math.min(
              Math.abs(evt.trackS - task.trackS),
              1 - Math.abs(evt.trackS - task.trackS)
            );
            if (diff < 0.042) {
              changed = true;
              audioEngine.playChime('checkpoint');
              return { ...task, progress: 1, completed: true };
            }
          } else if (task.type === 'city_zone' && task.trackS !== undefined) {
            const diff = Math.min(
              Math.abs(evt.trackS - task.trackS),
              1 - Math.abs(evt.trackS - task.trackS)
            );
            const maxKmh = task.targetSpeedKmh ?? 32;
            if (diff < 0.048) {
              if (evt.speedKmh <= maxKmh) {
                changed = true;
                audioEngine.playChime('checkpoint');
                return { ...task, progress: 1, completed: true };
              } else {
                setCollisionBanner({
                  text: `Slow to 25 km/h City Zone (${evt.speedKmh} km/h now)`,
                  tone: 'minor',
                });
              }
            }
          } else if (task.type === 'speed_zone' && task.targetSpeedKmh !== undefined) {
            const zoneMatches =
              !task.zoneKind || evt.currentZone?.kind === task.zoneKind;
            if (zoneMatches && evt.speedKmh >= task.targetSpeedKmh) {
              changed = true;
              audioEngine.playChime('checkpoint');
              return { ...task, progress: 1, completed: true };
            }
          } else if (task.type === 'overtake' && evt.newOvertakes > 0) {
            changed = true;
            const nextProg = Math.min(
              task.targetProgress,
              task.progress + evt.newOvertakes
            );
            const done = nextProg >= task.targetProgress;
            if (done) audioEngine.playChime('checkpoint');
            return { ...task, progress: nextProg, completed: done };
          } else if (task.type === 'facility_stop') {
            if (
              evt.activeFacility &&
              evt.activeFacility.kind === (task.facilityKind ?? 'fuel') &&
              evt.activeFacility.isStopped
            ) {
              changed = true;
              audioEngine.playChime('checkpoint');
              return { ...task, progress: 1, completed: true };
            }
          } else if (task.type === 'stop_zone' && task.trackS !== undefined) {
            const diff = Math.min(
              Math.abs(evt.trackS - task.trackS),
              1 - Math.abs(evt.trackS - task.trackS)
            );
            if (diff < 0.036 && evt.speedKmh <= 10) {
              changed = true;
              audioEngine.playChime('checkpoint');
              return { ...task, progress: 1, completed: true };
            }
          }
          return task;
        });

        if (changed && nextTasks.every((t) => t.completed)) {
          const limit = MAP_DEFINITIONS[mapId].timeLimitSec;
          const elapsed = Math.max(1, limit - timeRemainingSec);
          setCompletionTimeSec(elapsed);
          setRunOutcome('won');
          audioEngine.playChime('complete');

          const nextId = NEXT_MAP[mapId];
          setProgress((p) => {
            const unlocked = new Set(p.unlockedMaps);
            if (nextId) unlocked.add(nextId);
            const prevBest = p.bestTimes[mapId];
            return {
              ...p,
              unlockedMaps: Array.from(unlocked),
              bestTimes: {
                ...p.bestTimes,
                [mapId]: prevBest !== undefined ? Math.min(prevBest, elapsed) : elapsed,
              },
            };
          });
        }

        return changed ? nextTasks : prevTasks;
      });
    },
    [mapId, runOutcome, timeRemainingSec]
  );

  const handleCycleCamera = useCallback(() => {
    setCameraMode((prev) => {
      if (prev === 'garage') return 'cockpit';
      const order: CameraMode[] = ['cockpit', 'chase', 'hood'];
      const next = order[(order.indexOf(prev) + 1) % order.length];
      setPrevDriveCamera(next);
      return next;
    });
  }, []);

  const handleToggleMirrors = useCallback(() => {
    setMirrorsEnabled((prev) => !prev);
  }, []);

  const handleOpenGarage = useCallback(() => {
    if (cameraMode !== 'garage') {
      setPrevDriveCamera(cameraMode);
    }
    setCameraMode('garage');
    setShowGarage(true);
    setShowMaps(false);
  }, [cameraMode]);

  const handleCloseGarage = useCallback(() => {
    setShowGarage(false);
    setCameraMode(prevDriveCamera === 'garage' ? 'cockpit' : prevDriveCamera);
  }, [prevDriveCamera]);

  const handleCarConfigChange = useCallback((nextConfig: CarCustomization) => {
    setProgress((p) => ({ ...p, carConfig: nextConfig }));
  }, []);

  const handleToggleMute = useCallback(() => {
    audioEngine.init();
    const next = !muted;
    audioEngine.setMuted(next);
    setMuted(next);
  }, [muted]);

  const handleChooseJunctionDirection = useCallback(
    (dir: 'left' | 'straight' | 'right') => {
      if (dir === 'left') {
        if (telemetry.blinker !== 'left') {
          bridgeRef.current?.toggleBlinker('left');
        }
        setRoadAlertBanner({
          text: 'Junction Plan: Turn Left — Left Blinker ON',
          tone: 'info',
        });
      } else if (dir === 'right') {
        if (telemetry.blinker !== 'right') {
          bridgeRef.current?.toggleBlinker('right');
        }
        setRoadAlertBanner({
          text: 'Junction Plan: Turn Right — Right Blinker ON',
          tone: 'info',
        });
      } else {
        if (telemetry.blinker === 'left' || telemetry.blinker === 'right') {
          bridgeRef.current?.toggleBlinker(telemetry.blinker);
        }
        setRoadAlertBanner({
          text: 'Junction Plan: Continue Straight Ahead',
          tone: 'info',
        });
      }
    },
    [telemetry.blinker]
  );

  const nextStageId = NEXT_MAP[mapId];

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-zinc-950">
      <SimulatorCanvas
        mapId={mapId}
        weather={weather}
        cameraMode={cameraMode}
        mirrorsEnabled={mirrorsEnabled}
        carConfig={progress.carConfig}
        paused={showPreDrive || showMaps || runOutcome !== 'none'}
        tiltSteer={tilt.tiltEnabled ? tilt.tiltSteer : 0}
        onTelemetry={handleTelemetry}
        onTaskEvent={handleTaskEvent}
        onCycleCamera={handleCycleCamera}
        onToggleMirrors={handleToggleMirrors}
        bridgeRef={bridgeRef}
      />

      {!showGarage && !showMaps && !showPreDrive && runOutcome === 'none' && (
        <WindshieldOverlay
          buildup={telemetry.windshieldBuildup}
          kind={telemetry.windshieldKind}
          weather={weather}
          wipersOn={telemetry.wipersOn}
          wiperPhase={telemetry.wiperPhase}
          headlightMode={telemetry.headlightMode}
          speedKmh={telemetry.speedKmh}
          cameraMode={cameraMode}
        />
      )}

      {cameraMode === 'cockpit' &&
        !showGarage &&
        !showMaps &&
        !showPreDrive &&
        runOutcome === 'none' && (
          <CockpitInteriorOverlay
            telemetry={telemetry}
            weather={weather}
            currentZone={currentZone}
            onCycleLights={() => bridgeRef.current?.cycleHeadlights()}
            onToggleWipers={() => bridgeRef.current?.toggleWipers()}
            onToggleBlinker={(m) => bridgeRef.current?.toggleBlinker(m)}
            onHorn={() => bridgeRef.current?.honkHorn()}
          />
        )}

      {!showGarage && !showPreDrive && (
        <CockpitHUD
          mapDef={mapDef}
          weather={weather}
          cameraMode={cameraMode}
          mirrorsEnabled={mirrorsEnabled}
          telemetry={telemetry}
          currentZone={currentZone}
          activeFacility={activeFacility}
          upcomingIntersection={upcomingIntersection}
          diversionPrompt={diversionPrompt}
          tasks={tasks}
          timeRemainingSec={timeRemainingSec}
          practiceLessonIdx={practiceLessonIdx}
          muted={muted}
          marks={marks}
          incidents={incidents}
          gamepadConnected={gamepadConnected}
          gamepadName={gamepadName}
          onChangeWeather={setWeather}
          onCycleCamera={handleCycleCamera}
          onToggleMirrors={handleToggleMirrors}
          onOpenGarage={handleOpenGarage}
          onOpenMaps={() => setShowMaps(true)}
          onResetCar={() => startStage(mapId)}
          onCycleLights={() => bridgeRef.current?.cycleHeadlights()}
          onToggleWipers={() => bridgeRef.current?.toggleWipers()}
          onToggleMute={handleToggleMute}
          onSelectPracticeStep={setPracticeLessonIdx}
          onChooseJunctionDirection={handleChooseJunctionDirection}
        />
      )}

      {collisionBanner && (
        <div
          className={`pointer-events-none fixed left-1/2 top-28 z-30 -translate-x-1/2 rounded-xl border px-4 py-2 text-xs font-bold shadow-xl ${
            collisionBanner.tone === 'fatal'
              ? 'border-red-400 bg-red-900/95 text-white'
              : collisionBanner.tone === 'injury'
                ? 'border-orange-500/80 bg-red-950/95 text-red-100'
                : 'border-amber-500/60 bg-amber-950/92 text-amber-100'
          }`}
        >
          {collisionBanner.text}
        </div>
      )}

      {!collisionBanner && roadAlertBanner && (
        <div
          className={`pointer-events-none fixed left-1/2 top-28 z-30 -translate-x-1/2 rounded-xl border px-4 py-2 text-xs font-semibold shadow-xl ${
            roadAlertBanner.tone === 'warn'
              ? 'border-amber-500/60 bg-amber-950/92 text-amber-200'
              : 'border-sky-500/60 bg-sky-950/92 text-sky-100'
          }`}
        >
          {roadAlertBanner.text}
        </div>
      )}

      {mapId === 'practice' &&
        practiceLessonIdx >= PRACTICE_LESSONS.length - 1 &&
        !showGarage &&
        !showMaps && (
          <div className="fixed left-1/2 top-28 z-20 -translate-x-1/2">
            <button
              type="button"
              onClick={() => startStage('easy')}
              className="flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-950/90 px-4 py-2 text-xs font-semibold text-emerald-200 shadow-xl hover:bg-emerald-900 transition-colors whitespace-nowrap"
            >
              <Flag className="h-3.5 w-3.5 text-emerald-400" />
              Drills Complete — Start Easy Challenge
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

      {!collisionBanner && !roadAlertBanner && tilt.tiltMessage && !showGarage && !showMaps && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-30 -translate-x-1/2 rounded-xl border border-sky-500/50 bg-zinc-950/92 px-3.5 py-1.5 text-center text-xs font-medium text-sky-200 shadow-xl max-w-[90vw]">
          {tilt.tiltMessage}
        </div>
      )}

      {!showGarage && !showMaps && !showPreDrive && runOutcome === 'none' && (
        <PedalsAndShifter
          telemetry={telemetry}
          cameraMode={cameraMode}
          clutchAssist={progress.carConfig.clutchAssist}
          gamepadConnected={gamepadConnected}
          tiltEnabled={tilt.tiltEnabled}
          tiltStatus={tilt.tiltStatus}
          tiltAngleDeg={tilt.tiltAngleDeg}
          onToggleClutchAssist={() =>
            handleCarConfigChange({
              ...progress.carConfig,
              clutchAssist: !progress.carConfig.clutchAssist,
            })
          }
          onShiftTo={(g) => bridgeRef.current?.shiftTo(g)}
          onShiftUp={() => bridgeRef.current?.shiftUp()}
          onShiftDown={() => bridgeRef.current?.shiftDown()}
          onToggleBlinker={(m) => bridgeRef.current?.toggleBlinker(m)}
          onTouchPedal={(p, v) => bridgeRef.current?.setTouchPedal(p, v)}
          onTouchSteer={(dir) => bridgeRef.current?.setTouchSteer(dir)}
          onToggleTilt={() => {
            if (tilt.tiltEnabled) {
              tilt.disableTilt();
            } else {
              void tilt.enableTilt();
            }
          }}
          onCalibrateTilt={tilt.calibrateCenter}
          onIgnite={() => bridgeRef.current?.ignite()}
          onToggleHandbrake={() => bridgeRef.current?.toggleHandbrake()}
          onHorn={() => bridgeRef.current?.honkHorn()}
        />
      )}

      {showPreDrive && !showMaps && !showGarage && runOutcome === 'none' && (
        <PreDriveSetupModal
          mapId={mapId}
          weather={weather}
          config={progress.carConfig}
          onChangeConfig={handleCarConfigChange}
          onOpenMaps={() => setShowMaps(true)}
          onStartDrive={() => setShowPreDrive(false)}
        />
      )}

      {showGarage && (
        <GarageModal
          config={progress.carConfig}
          onChange={handleCarConfigChange}
          onClose={handleCloseGarage}
        />
      )}

      {showMaps && (
        <MapSelectorModal
          currentMapId={mapId}
          progress={progress}
          onSelectMap={startStage}
          onChangeSteeringSharpness={(val) =>
            handleCarConfigChange({ ...progress.carConfig, steeringSensitivity: val })
          }
          onClose={() => setShowMaps(false)}
        />
      )}

      {runOutcome !== 'none' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/80 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl">
            {runOutcome === 'won' ? (
              <>
                <div className="flex items-center gap-3 text-emerald-400">
                  <Trophy className="h-7 w-7" />
                  <div>
                    <p className="text-xs font-medium text-emerald-300">
                      {mapDef.difficultyLabel} Stage Cleared
                    </p>
                    <h2 className="font-display text-2xl font-bold text-white">
                      {mapDef.name} Complete
                    </h2>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                  <div>
                    <div className="text-xs text-zinc-400">Time</div>
                    <div className="font-mono-num text-lg font-bold text-white">
                      {completionTimeSec.toFixed(1)}s
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-400">Left</div>
                    <div className="font-mono-num text-lg font-bold text-emerald-400">
                      +{timeRemainingSec.toFixed(1)}s
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-zinc-400">Safety Marks</div>
                    <div
                      className={`font-mono-num text-lg font-bold ${
                        marks >= 80
                          ? 'text-emerald-400'
                          : marks >= 45
                            ? 'text-amber-400'
                            : 'text-red-400'
                      }`}
                    >
                      {marks}/100
                    </div>
                  </div>
                </div>
                {incidents.length > 0 && (
                  <div className="mt-3 rounded-xl border border-red-500/35 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
                    Incidents Recorded: {incidents.filter((i) => i.outcome === 'fatal').length} Fatal ·{' '}
                    {
                      incidents.filter(
                        (i) =>
                          i.outcome === 'injury' &&
                          (i.category === 'pedestrian' || i.category === 'cyclist')
                      ).length
                    }{' '}
                    Injured ·{' '}
                    {
                      incidents.filter(
                        (i) =>
                          i.outcome === 'minor' ||
                          i.category === 'vehicle' ||
                          i.category === 'property'
                      ).length
                    }{' '}
                    Minor/Vehicle Accidents
                  </div>
                )}
                <div className="mt-5 flex flex-col gap-2.5">
                  {nextStageId ? (
                    <button
                      type="button"
                      onClick={() => startStage(nextStageId)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-400 transition-colors"
                    >
                      Advance to {MAP_DEFINITIONS[nextStageId].name} (
                      {MAP_DEFINITIONS[nextStageId].difficultyLabel})
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-950/50 p-3 text-center text-xs font-medium text-amber-200">
                      All Difficulty Stages Mastered!
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => startStage(mapId)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Replay Stage
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRunOutcome('none');
                        setShowMaps(true);
                      }}
                      className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                    >
                      All Maps
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-3 text-red-400">
                  <TimerOff className="h-7 w-7" />
                  <div>
                    <p className="text-xs font-medium text-red-300">
                      {mapDef.difficultyLabel} Stage Failed
                    </p>
                    <h2 className="font-display text-2xl font-bold text-white">
                      {lossReason === 'marks_depleted'
                        ? 'Safety Marks Depleted'
                        : 'Time Expired'}
                    </h2>
                  </div>
                </div>
                <p className="mt-3 text-sm text-zinc-400">
                  {lossReason === 'marks_depleted'
                    ? `Your safety marks dropped to 0/100 on ${mapDef.name} due to collisions and casualties. Watch crosswalks, shoulders, and traffic speeds carefully.`
                    : `You ran out of time on ${mapDef.name}. Retry the run or return to Practice Proving Grounds to tune your car and shifting rhythm.`}
                </p>
                {incidents.length > 0 && (
                  <div className="mt-3 rounded-xl border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
                    <div className="font-semibold text-red-100 mb-1">
                      Incident Report ({marks}/100 Marks Remaining)
                    </div>
                    <div>
                      Fatalities: {incidents.filter((i) => i.outcome === 'fatal').length} ·
                      Serious Injuries:{' '}
                      {
                        incidents.filter(
                          (i) =>
                            i.outcome === 'injury' &&
                            (i.category === 'pedestrian' || i.category === 'cyclist')
                        ).length
                      }{' '}
                      · Knockdowns/Accidents:{' '}
                      {
                        incidents.filter(
                          (i) =>
                            i.outcome === 'minor' ||
                            i.category === 'vehicle' ||
                            i.category === 'property'
                        ).length
                      }
                    </div>
                  </div>
                )}
                <div className="mt-5 flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => startStage(mapId)}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-400"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Retry Stage
                  </button>
                  <button
                    type="button"
                    onClick={() => startStage('practice')}
                    className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 text-sm font-semibold text-zinc-200 hover:bg-zinc-800"
                  >
                    Practice Mode
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

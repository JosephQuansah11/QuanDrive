export type GearValue = 'R' | 'N' | '1' | '2' | '3' | '4' | '5' | '6';

export type WeatherType = 'clear' | 'night' | 'rain' | 'fog' | 'snow';

export type HeadlightMode = 'off' | 'low' | 'high';

export type BlinkerState = 'off' | 'left' | 'right' | 'hazard';

export type CameraMode = 'cockpit' | 'chase' | 'hood' | 'garage';

export type DifficultyId = 'practice' | 'easy' | 'intercity' | 'medium' | 'hard';

export type ZoneKind = 'city_25' | 'city_50' | 'highway';

export interface RoadZone {
  id: string;
  name: string;
  kind: ZoneKind;
  speedLimitKmh: number;
  startS: number; // 0..1
  endS: number; // 0..1
}

export type SignBoardVariant =
  | 'speed_25'
  | 'speed_50'
  | 'highway_speed'
  | 'city_enter'
  | 'highway_gantry';

export interface RoadSignSpec {
  s: number; // 0..1 along track
  side: 'left' | 'right' | 'overhead';
  variant: SignBoardVariant;
  title: string;
  subtitle?: string;
  speedLimit?: number;
}

export type TrafficSignalPhase = 'main_green' | 'main_amber' | 'cross_green' | 'cross_amber';

export type DiversionSurpriseKind =
  | 'bikes'
  | 'pedestrians'
  | 'bridge_work'
  | 'cross_traffic'
  | 'clear';

export interface DiversionSpec {
  id: string;
  name: string;
  startS: number; // split point along main track
  endS: number; // rejoin point along main track
  branchSide: 'left' | 'right';
  lateralOffset: number; // peak lateral offset from main track (m)
  hasBridge?: boolean;
  leftChoiceLabel: string;
  rightChoiceLabel: string;
}

export interface IntersectionSpec {
  id: string;
  name: string;
  s: number;
  hasTrafficLights: boolean;
  hasCrosswalk: boolean;
  turnDirection?: 'straight' | 'left' | 'right';
  turnLabel?: string;
}

export interface BridgeSpec {
  id: string;
  name: string;
  startS: number;
  endS: number;
  overWater: boolean;
}

export interface OverpassSpec {
  id: string;
  name: string;
  s: number;
  clearanceMeters: number;
}

export type FacilityKind = 'parking' | 'bus_stop' | 'fuel' | 'rest';

export interface FacilitySpec {
  id: string;
  name: string;
  kind: FacilityKind;
  s: number;
  side: 'left' | 'right';
}

export interface ActiveFacilityInfo {
  id: string;
  kind: FacilityKind;
  name: string;
  slotLabel?: string;
  isStopped: boolean;
}

export type CarChassisId = 'sport_coupe' | 'rally_awd' | 'gt_supercar' | 'muscle_v8';

export type PaintFinish = 'gloss' | 'matte' | 'metallic_stripe';

export type RimStyle = 'alloy' | 'matte_black' | 'bronze';

export type SpoilerStyle = 'none' | 'lip' | 'gt_wing';

export type TireCompound = 'street' | 'sport' | 'rain' | 'winter';

export type GearRatioPreset = 'short' | 'standard' | 'long';

export interface CarCustomization {
  chassis: CarChassisId;
  paintColor: string;
  stripeColor: string;
  finish: PaintFinish;
  rimStyle: RimStyle;
  spoiler: SpoilerStyle;
  tireCompound: TireCompound;
  gearRatio: GearRatioPreset;
  suspensionStiffness: number; // 0.6 to 1.4
  steeringSensitivity: number; // 0.6 to 1.4
  clutchAssist: boolean;
}

export interface ChassisSpec {
  id: CarChassisId;
  name: string;
  tagline: string;
  drivetrain: 'RWD' | 'AWD';
  massKg: number;
  peakTorqueNm: number;
  redlineRpm: number;
  idleRpm: number;
  maxSteerRad: number;
  dragCoeff: number;
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  trackWidth: number;
  wheelRadius: number;
  engineTimbre: 'inline4' | 'boxer' | 'v10' | 'v8';
}

export interface InputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  clutch: number; // 0..1 (1 = fully pressed / disengaged)
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  accelMode: 'manual' | 'rapid' | 'limit_hold';
  gamepadConnected: boolean;
  gamepadName: string;
}

export interface VehicleTelemetry {
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  gear: GearValue;
  engineRunning: boolean;
  stalled: boolean;
  handbrakeLocked: boolean;
  handbrakeActive: boolean;
  speedLimitHold: boolean;
  speedLimitTargetKmh: number | null;
  accelMode: 'manual' | 'rapid' | 'limit_hold';
  clutchBite: number; // 0..1 engagement
  inBiteZone: boolean;
  throttle: number;
  brake: number;
  clutch: number;
  steerAngle: number; // front wheel radians
  steeringWheelNorm: number; // -1 (full left) .. +1 (full right)
  steeringLockSide: 'none' | 'left' | 'right';
  wheelSlip: number; // 0..1+
  pitchRad: number;
  rollRad: number;
  engineShake: number; // 0..1 chassis/engine shudder intensity
  engineStrainReason: 'none' | 'stalling' | 'overrev';
  gForceLat: number;
  gForceLong: number;
  distanceMeters: number;
  headlightMode: HeadlightMode;
  wipersOn: boolean;
  wiperPhase: number;
  windshieldBuildup: number; // 0..1
  windshieldKind: 'none' | 'rain' | 'snow' | 'fog';
  blinker: BlinkerState;
  blinkerLit: boolean;
  fuelPct: number; // 0..100
  restPct: number; // 0..100
  shiftHint: string | null;
}

export type TaskType =
  | 'checkpoint'
  | 'speed_zone'
  | 'city_zone'
  | 'facility_stop'
  | 'overtake'
  | 'stop_zone';

export interface MapTask {
  id: string;
  title: string;
  description: string;
  type: TaskType;
  targetProgress: number;
  progress: number;
  completed: boolean;
  /** Track normalized s (0..1) where the gate/zone sits, if positional */
  trackS?: number;
  /** Target speed km/h for speed_zone (min) or city_zone (max) */
  targetSpeedKmh?: number;
  /** Required active zone kind (e.g. 'highway') */
  zoneKind?: ZoneKind;
  /** Required facility kind for facility_stop */
  facilityKind?: FacilityKind;
  /** When true, previous task in the array must be completed first */
  requiresPreviousCompleted?: boolean;
}

export interface MapDefinition {
  id: DifficultyId;
  name: string;
  difficultyLabel: string;
  subtitle: string;
  weatherSchedule: WeatherType[];
  initialWeather: WeatherType;
  timeLimitSec: number; // 0 = untimed (practice)
  roadWidth: number;
  trafficCount: number;
  trafficSpeedKmh: number;
  isCircuit: boolean;
  skyColor: string;
  groundColor: string;
  roadColor: string;
  accentColor: string;
  waypoints: [number, number, number][];
  zones: RoadZone[];
  signs: RoadSignSpec[];
  diversions?: DiversionSpec[];
  intersections?: IntersectionSpec[];
  bridges?: BridgeSpec[];
  overpasses?: OverpassSpec[];
  facilities?: FacilitySpec[];
  tasks: Omit<MapTask, 'progress' | 'completed'>[];
}

export interface PracticeLesson {
  id: string;
  step: number;
  title: string;
  instruction: string;
  hint: string;
}

export interface SavedProgress {
  unlockedMaps: DifficultyId[];
  bestTimes: Partial<Record<DifficultyId, number>>;
  completedPractice: boolean;
  carConfig: CarCustomization;
}

export type AccidentOutcome = 'minor' | 'injury' | 'fatal';

export type AccidentCategory = 'pedestrian' | 'cyclist' | 'vehicle' | 'property';

export interface AccidentIncident {
  id: string;
  outcome: AccidentOutcome;
  category: AccidentCategory;
  label: string;
  marksDeducted: number;
  speedKmh: number;
  timestampSec: number;
}

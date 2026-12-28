import React from 'react';
import { RoadZone, VehicleTelemetry, WeatherType } from '../types/sim';

interface CockpitInteriorOverlayProps {
  telemetry: VehicleTelemetry;
  weather: WeatherType;
  currentZone: RoadZone | null;
  onCycleLights: () => void;
  onToggleWipers: () => void;
  onToggleBlinker: (mode: 'left' | 'right' | 'hazard') => void;
  onHorn?: () => void;
}

function makeTicks(
  cx: number,
  cy: number,
  rOuter: number,
  rInnerMajor: number,
  rInnerMinor: number,
  startDeg: number,
  sweepDeg: number,
  majorCount: number,
  minorPerStep: number
) {
  const ticks: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    major: boolean;
    pct: number;
  }[] = [];
  const total = majorCount * minorPerStep;
  for (let i = 0; i <= total; i++) {
    const major = i % minorPerStep === 0;
    const pct = i / total;
    const rad = ((startDeg + pct * sweepDeg - 90) * Math.PI) / 180;
    const rIn = major ? rInnerMajor : rInnerMinor;
    ticks.push({
      x1: cx + Math.cos(rad) * rOuter,
      y1: cy + Math.sin(rad) * rOuter,
      x2: cx + Math.cos(rad) * rIn,
      y2: cy + Math.sin(rad) * rIn,
      major,
      pct,
    });
  }
  return ticks;
}

const RPM_TICKS = makeTicks(290, 224, 96, 78, 86, -138, 276, 6, 4);
const SPD_TICKS = makeTicks(688, 224, 96, 78, 86, -138, 276, 13, 2);

const SPD_LABELS = [0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 230, 260];

export const CockpitInteriorOverlay: React.FC<CockpitInteriorOverlayProps> = ({
  telemetry,
  weather,
  currentZone,
  onCycleLights,
  onToggleWipers,
  onToggleBlinker,
  onHorn,
}) => {
  const wheelDeg = Math.max(-540, Math.min(540, telemetry.steeringWheelNorm * 540));

  // Analog needle angles (-138° .. +138°) matching the photo's chrome twin dials
  const rpmRatio = Math.max(0, Math.min(1.03, telemetry.rpm / Math.max(1000, telemetry.redlineRpm)));
  const rpmAngleDeg = -138 + rpmRatio * 276;

  const spdRatio = Math.max(0, Math.min(1.0, telemetry.speedKmh / 260));
  const spdAngleDeg = -138 + spdRatio * 276;

  // Upper twin mini-gauges: Coolant Temp & Fuel
  const tempAngleDeg = telemetry.engineRunning ? 8 : -78;
  const fuelRatio = Math.max(0, Math.min(1, telemetry.fuelPct / 100));
  const fuelAngleDeg = -78 + fuelRatio * 156;

  const leftBlinkerLit =
    (telemetry.blinker === 'left' || telemetry.blinker === 'hazard') && telemetry.blinkerLit;
  const rightBlinkerLit =
    (telemetry.blinker === 'right' || telemetry.blinker === 'hazard') && telemetry.blinkerLit;

  // Subtle physical cockpit sway & engine shudder synced to car physics
  const dashShiftX = Math.max(-12, Math.min(12, -telemetry.rollRad * 145));
  const dashShiftY = Math.max(
    -10,
    Math.min(12, telemetry.pitchRad * 155 + (telemetry.engineShake > 0.08 ? Math.sin(performance.now() * 0.06) * telemetry.engineShake * 5 : 0))
  );
  const dashTiltDeg = Math.max(-2.2, Math.min(2.2, -telemetry.rollRad * 26));

  const darkCabin = weather === 'night' || weather === 'rain' || weather === 'fog';

  // Sync resting wiper blades with wiperPhase (0..92° upward counter-clockwise sweep)
  const wiperSweepDeg = telemetry.wipersOn
    ? (Math.sin(telemetry.wiperPhase) * 0.5 + 0.5) * 92
    : 0;

  return (
    <div
      aria-hidden="false"
      className="pointer-events-none fixed inset-0 z-[8] overflow-hidden select-none"
    >
      {/* Top-center subtle dotted windshield frit band */}
      <svg
        viewBox="0 0 1200 120"
        preserveAspectRatio="xMidYMin slice"
        className="pointer-events-none absolute inset-x-0 top-0 h-[9%] w-full opacity-80"
      >
        <defs>
          <pattern id="fritDots" width="8" height="8" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="1.35" fill="#18181b" fillOpacity="0.65" />
          </pattern>
        </defs>
        <path
          d="M 420 0 Q 450 56 515 58 L 685 58 Q 750 56 780 0 Z"
          fill="url(#fritDots)"
        />
      </svg>

      {/* Left & Right Sculpted A-Pillars framing the panoramic windshield cleanly (matching reference POV) */}
      <svg
        viewBox="0 0 220 640"
        preserveAspectRatio="none"
        className="pointer-events-none absolute left-0 top-0 h-[76%] w-[8vw] min-w-[26px] max-w-[104px]"
      >
        <defs>
          <linearGradient id="aPillarLeft" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#8a929e" />
            <stop offset="55%" stopColor="#cbd5e1" />
            <stop offset="82%" stopColor="#64748b" />
            <stop offset="100%" stopColor="#121418" />
          </linearGradient>
        </defs>
        <path
          d="M 0 0 L 14 0 L 136 510 Q 158 585 220 622 L 220 640 L 0 640 Z"
          fill="#0e1014"
        />
        <path
          d="M 0 0 L 2 0 L 118 512 Q 140 586 206 626 L 178 640 L 0 640 Z"
          fill="url(#aPillarLeft)"
          opacity={darkCabin ? 0.56 : 0.90}
        />
      </svg>

      <svg
        viewBox="0 0 220 640"
        preserveAspectRatio="none"
        className="pointer-events-none absolute right-0 top-0 h-[76%] w-[8vw] min-w-[26px] max-w-[104px]"
      >
        <defs>
          <linearGradient id="aPillarRight" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0%" stopColor="#8a929e" />
            <stop offset="55%" stopColor="#cbd5e1" />
            <stop offset="82%" stopColor="#64748b" />
            <stop offset="100%" stopColor="#121418" />
          </linearGradient>
        </defs>
        <path
          d="M 220 0 L 206 0 L 84 510 Q 62 585 0 622 L 0 640 L 220 640 Z"
          fill="#0e1014"
        />
        <path
          d="M 220 0 L 218 0 L 102 512 Q 80 586 14 626 L 42 640 L 220 640 Z"
          fill="url(#aPillarRight)"
          opacity={darkCabin ? 0.56 : 0.90}
        />
      </svg>

      {/* Elongated Dual Windshield Wipers mounted behind the dashboard cowl, sweeping UP across the windscreen glass */}
      <svg
        viewBox="0 0 1440 720"
        preserveAspectRatio="xMidYMax slice"
        className="pointer-events-none absolute inset-x-0 top-0 h-[70vh] w-full overflow-hidden opacity-95"
      >
        {/* Left Elongated Articulated Wiper (pivot at bottom-left glass edge, sweeps UP counter-clockwise) */}
        <g
          style={{
            transformOrigin: '165px 690px',
            transform: `rotate(${(-2 - wiperSweepDeg).toFixed(1)}deg)`,
          }}
        >
          <circle cx="165" cy="690" r="10" fill="#090b0f" stroke="#2c313a" strokeWidth="2.5" />
          {/* Swept metal wiper arm reaching right along glass */}
          <path d="M 165 690 L 350 682 L 505 680" fill="none" stroke="#181b21" strokeWidth="8" strokeLinecap="round" />
          {/* Elongated rubber aero blade riding entirely on the glass side of the pivot */}
          <rect x="195" y="672" width="520" height="10" rx="5" fill="#08090c" stroke="#334155" strokeWidth="1.2" />
          <rect x="442" y="668" width="26" height="17" rx="3" fill="#27272a" stroke="#3f3f46" strokeWidth="1" />
        </g>

        {/* Right Elongated Articulated Wiper (pivot at bottom-center glass edge, sweeps UP counter-clockwise) */}
        <g
          style={{
            transformOrigin: '755px 688px',
            transform: `rotate(${(-2 - wiperSweepDeg).toFixed(1)}deg)`,
          }}
        >
          <circle cx="755" cy="688" r="10" fill="#090b0f" stroke="#2c313a" strokeWidth="2.5" />
          <path d="M 755 688 L 945 680 L 1110 678" fill="none" stroke="#181b21" strokeWidth="8" strokeLinecap="round" />
          {/* Elongated rubber aero blade riding entirely on the glass side of the pivot */}
          <rect x="785" y="670" width="540" height="10" rx="5" fill="#08090c" stroke="#334155" strokeWidth="1.2" />
          <rect x="1040" y="666" width="26" height="17" rx="3" fill="#27272a" stroke="#3f3f46" strokeWidth="1" />
        </g>
      </svg>

      {/* Dynamic Suspended Cockpit Dashboard + Cluster + Stalks + Rotating Wheel */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center justify-end"
        style={{
          transform: `translate3d(${dashShiftX.toFixed(1)}px, ${dashShiftY.toFixed(1)}px, 0) rotate(${dashTiltDeg.toFixed(2)}deg)`,
          transformOrigin: '50% 100%',
        }}
      >
        {/* Full-width edge-to-edge sculpted dashboard cowl backing (matches wide reference cabin, hides wiper pivots & edges) */}
        <svg
          viewBox="0 0 1440 280"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[31vh] sm:h-[34vh] lg:h-[36vh] w-full"
        >
          <defs>
            <linearGradient id="wideCowlGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={darkCabin ? '#22262e' : '#3a414a'} />
              <stop offset="18%" stopColor={darkCabin ? '#161920' : '#242930'} />
              <stop offset="52%" stopColor="#12151a" />
              <stop offset="100%" stopColor="#090b0f" />
            </linearGradient>
          </defs>
          <path
            d="M 0 64 Q 260 22 720 18 Q 1180 22 1440 64 L 1440 280 L 0 280 Z"
            fill="url(#wideCowlGrad)"
          />
          <path
            d="M 0 68 Q 260 26 720 22 Q 1180 26 1440 68"
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="2.5"
          />
          {/* Full-width brushed aluminum accent strip spanning across the passenger dashboard */}
          <path
            d="M 480 128 Q 920 122 1410 132"
            fill="none"
            stroke="rgba(203,213,225,0.22)"
            strokeWidth="3.5"
          />
          <path
            d="M 480 132 Q 920 126 1410 136"
            fill="none"
            stroke="rgba(0,0,0,0.65)"
            strokeWidth="2"
          />

          {/* Passenger-side sculpted shelf & glovebox panel (clearly depicting space for right-side passenger) */}
          <g opacity="0.94">
            <rect
              x="965"
              y="156"
              width="300"
              height="96"
              rx="14"
              fill="#0d1015"
              stroke="#2d3540"
              strokeWidth="2.5"
            />
            <path
              d="M 982 168 L 1248 168"
              fill="none"
              stroke="rgba(255,255,255,0.09)"
              strokeWidth="1.5"
            />
            {/* Glovebox latch handle */}
            <rect x="996" y="176" width="56" height="10" rx="4" fill="#334155" stroke="#64748b" strokeWidth="1.2" />
            {/* Passenger airbag subtle dash crest line */}
            <path
              d="M 984 82 Q 1125 74 1265 88"
              fill="none"
              stroke="rgba(255,255,255,0.07)"
              strokeWidth="1.6"
              strokeDasharray="6 6"
            />
            {/* Passenger knee-well shadow line */}
            <path
              d="M 940 256 L 1290 256"
              fill="none"
              stroke="#050608"
              strokeWidth="6"
              opacity="0.72"
            />
          </g>

          {/* Subtle full-width air vent recesses left & right for wide monitor fill */}
          <g opacity="0.9">
            <rect x="26" y="114" width="112" height="68" rx="10" fill="#090b0f" stroke="#2c333e" strokeWidth="2.5" />
            <rect x="36" y="129" width="92" height="4" rx="2" fill="#272c35" />
            <rect x="36" y="146" width="92" height="4" rx="2" fill="#272c35" />
            <rect x="36" y="163" width="92" height="4" rx="2" fill="#272c35" />
            <rect x="1292" y="110" width="122" height="72" rx="10" fill="#090b0f" stroke="#2c333e" strokeWidth="2.5" />
            <rect x="1302" y="126" width="102" height="4" rx="2" fill="#272c35" />
            <rect x="1302" y="144" width="102" height="4" rx="2" fill="#272c35" />
            <rect x="1302" y="162" width="102" height="4" rx="2" fill="#272c35" />
            {/* Center passenger vent */}
            <rect x="1096" y="102" width="122" height="36" rx="8" fill="#090b0f" stroke="#2c333e" strokeWidth="2" />
            <rect x="1106" y="112" width="102" height="3.5" rx="1.5" fill="#272c35" />
            <rect x="1106" y="124" width="102" height="3.5" rx="1.5" fill="#272c35" />
          </g>
        </svg>

        {/* Raised-seat Left-Hand-Drive Cockpit Cluster, Stalks & Wheel — shifted clearly left for right-side passenger space */}
        <div className="relative flex w-full justify-start -translate-x-[8vw] sm:-translate-x-[4vw] lg:-translate-x-[1vw] translate-y-[4vh] sm:translate-y-[5vh]">
          <svg
            viewBox="0 0 1200 500"
            preserveAspectRatio="xMinYMax meet"
            className="block h-[37vh] w-auto max-w-none sm:h-[41vh] lg:h-[44vh] drop-shadow-[0_-10px_28px_rgba(0,0,0,0.65)]"
          >
            <defs>
              {/* Leather / soft-touch grained dashboard */}
              <linearGradient id="dashTopGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={darkCabin ? '#22262e' : '#3a4048'} />
                <stop offset="40%" stopColor={darkCabin ? '#15181e' : '#252930'} />
                <stop offset="100%" stopColor="#0e1014" />
              </linearGradient>
              <linearGradient id="dashMidGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={darkCabin ? '#16191f' : '#24272d'} />
                <stop offset="100%" stopColor="#0b0d10" />
              </linearGradient>
              {/* Chrome ring bezels */}
              <linearGradient id="chromeRing" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#f8fafc" />
                <stop offset="28%" stopColor="#94a3b8" />
                <stop offset="52%" stopColor="#334155" />
                <stop offset="76%" stopColor="#e2e8f0" />
                <stop offset="100%" stopColor="#475569" />
              </linearGradient>
              {/* Dial face radial depth */}
              <radialGradient id="dialFace" cx="50%" cy="46%" r="55%">
                <stop offset="0%" stopColor="#1e2126" />
                <stop offset="72%" stopColor="#121418" />
                <stop offset="100%" stopColor="#08090c" />
              </radialGradient>
              {/* Binnacle cave shadow */}
              <linearGradient id="binnacleShadow" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#050608" />
                <stop offset="100%" stopColor="#14171d" />
              </linearGradient>
              {/* Leather steering wheel rim sheen */}
              <linearGradient id="leatherRim" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={darkCabin ? '#2d323a' : '#4a5058'} />
                <stop offset="32%" stopColor={darkCabin ? '#1d2026' : '#2e3238'} />
                <stop offset="100%" stopColor="#121418" />
              </linearGradient>
              <radialGradient id="airbagHub" cx="50%" cy="32%" r="65%">
                <stop offset="0%" stopColor={darkCabin ? '#262a31' : '#3d424a'} />
                <stop offset="65%" stopColor={darkCabin ? '#171a1f' : '#24272d'} />
                <stop offset="100%" stopColor="#0f1115" />
              </radialGradient>
              <filter id="softGrain" x="0%" y="0%" width="100%" height="100%">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.95"
                  numOctaves="2"
                  result="noise"
                />
                <feColorMatrix
                  type="matrix"
                  values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.065 0"
                  in="noise"
                />
                <feComposite operator="in" in2="SourceGraphic" />
              </filter>
            </defs>

            {/* === DASHBOARD UPPER COWL & SWEEP === */}
            <path
              d="M 0 142 Q 170 72 488 52 Q 715 44 1200 28 L 1200 500 L 0 500 Z"
              fill="url(#dashTopGrad)"
            />
            {/* Sculpted Windshield Defrost Ridge Highlight */}
            <path
              d="M 0 148 Q 220 76 490 58 Q 740 48 1200 34"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="2.5"
            />
            {/* Lower Dashboard Main Sculpted Facade */}
            <path
              d="M 0 215 Q 115 162 215 110 Q 488 54 765 110 Q 950 135 1200 105 L 1200 500 L 0 500 Z"
              fill="url(#dashMidGrad)"
            />
            {/* Subtle grain over dashboard */}
            <path
              d="M 0 142 Q 170 72 488 52 Q 715 44 1200 28 L 1200 500 L 0 500 Z"
              fill="#ffffff"
              filter="url(#softGrain)"
              opacity="0.55"
            />

            {/* Left Dash Air Vent */}
            <g transform="translate(36, 206) skewY(-10)">
              <rect width="128" height="106" rx="12" fill="#090b0f" stroke="#2c313a" strokeWidth="3" />
              {[22, 42, 62, 82].map((ly) => (
                <rect key={ly} x="10" y={ly} width="108" height="5" rx="2" fill="#23272f" />
              ))}
              <rect x="52" y="40" width="22" height="12" rx="3" fill="#475569" />
            </g>

            {/* Right Instrument Vent */}
            <g transform="translate(838, 178) skewY(6)">
              <rect width="114" height="108" rx="12" fill="#090b0f" stroke="#2c313a" strokeWidth="3" />
              {[22, 42, 62, 82].map((ly) => (
                <rect key={ly} x="10" y={ly} width="94" height="5" rx="2" fill="#23272f" />
              ))}
            </g>

            {/* Subtle Center Console Panel on Right Edge */}
            <g transform="translate(970, 148)">
              <path
                d="M 0 28 Q 100 0 230 -8 L 230 360 L 0 360 Z"
                fill="#111419"
                stroke="#2c313a"
                strokeWidth="2.5"
              />
              {/* Media Slot & Control Buttons */}
              <rect x="34" y="42" width="165" height="22" rx="4" fill="#07080b" stroke="#27272a" strokeWidth="2" />
              <g transform="translate(34, 86)">
                <rect x="0" y="0" width="76" height="32" rx="6" fill="#181b21" stroke="#303640" strokeWidth="1.5" />
                <text x="38" y="20" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="600">
                  MODE
                </text>
                <rect x="88" y="0" width="76" height="32" rx="6" fill="#181b21" stroke="#303640" strokeWidth="1.5" />
                <text x="126" y="20" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="600">
                  NAV
                </text>

                <rect x="0" y="44" width="76" height="32" rx="6" fill="#181b21" stroke="#303640" strokeWidth="1.5" />
                <text x="38" y="64" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="600">
                  AUDIO
                </text>
                <rect x="88" y="44" width="76" height="32" rx="6" fill="#181b21" stroke="#303640" strokeWidth="1.5" />
                <text x="126" y="64" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="600">
                  AC / DEF
                </text>
              </g>
              {/* Hazard red button */}
              <rect
                x="118"
                y="212"
                width="54"
                height="28"
                rx="6"
                fill={telemetry.blinker === 'hazard' && telemetry.blinkerLit ? '#ef4444' : '#3f1d24'}
                stroke="#7f1d1d"
                strokeWidth="2"
                className="pointer-events-auto cursor-pointer"
                onClick={() => onToggleBlinker('hazard')}
              />
              <polygon points="145,218 154,234 136,234" fill="none" stroke="#fca5a5" strokeWidth="1.8" />
            </g>

            {/* Unbranded Matte Vent Phone Mount (matching photo silhouette on right vent) */}
            <g transform="translate(862, 128) rotate(5)">
              {/* Side grip arms */}
              <rect x="-12" y="22" width="16" height="34" rx="4" fill="#181b20" stroke="#374151" strokeWidth="1.5" />
              <rect x="68" y="22" width="16" height="34" rx="4" fill="#181b20" stroke="#374151" strokeWidth="1.5" />
              {/* Main cradle pad */}
              <rect
                x="0"
                y="0"
                width="72"
                height="92"
                rx="11"
                fill="#111317"
                stroke="#3f4651"
                strokeWidth="2.5"
              />
              <rect x="7" y="8" width="58" height="72" rx="7" fill="#1b1f26" opacity="0.85" />
              <circle cx="36" cy="24" r="3.5" fill="#4b5563" />
              <line x1="20" y1="84" x2="52" y2="84" stroke="#4b5563" strokeWidth="2.5" strokeLinecap="round" />
            </g>

            {/* === CURVED INSTRUMENT CLUSTER BINNACLE === */}
            <path
              d="M 164 338 Q 162 118 489 96 Q 816 118 814 338 Z"
              fill="url(#binnacleShadow)"
              stroke="#333942"
              strokeWidth="4"
            />
            <path
              d="M 176 320 Q 176 128 489 108 Q 802 128 802 320 Z"
              fill="#07090c"
            />

            {/* Two Small Upper Center Chrome Gauges: Coolant Temp & Fuel */}
            {/* Coolant Temp */}
            <g>
              <circle cx="432" cy="145" r="32" fill="url(#dialFace)" stroke="url(#chromeRing)" strokeWidth="5" />
              <path d="M 412 161 A 24 24 0 1 1 452 161" fill="none" stroke="#64748b" strokeWidth="2" />
              <path d="M 447 132 A 24 24 0 0 1 454 156" fill="none" stroke="#ef4444" strokeWidth="2.5" />
              <text x="432" y="135" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontWeight="700">
                °C
              </text>
              <g transform={`rotate(${tempAngleDeg.toFixed(1)} 432 145)`}>
                <line x1="432" y1="145" x2="432" y2="121" stroke="#ef4444" strokeWidth="2.4" strokeLinecap="round" />
              </g>
              <circle cx="432" cy="145" r="4" fill="#1f2937" stroke="#94a3b8" strokeWidth="1.2" />
            </g>

            {/* Fuel Level */}
            <g>
              <circle cx="546" cy="145" r="32" fill="url(#dialFace)" stroke="url(#chromeRing)" strokeWidth="5" />
              <path d="M 526 161 A 24 24 0 1 1 566 161" fill="none" stroke="#64748b" strokeWidth="2" />
              <path d="M 524 156 A 24 24 0 0 1 530 132" fill="none" stroke="#ef4444" strokeWidth="2.5" />
              <text x="546" y="135" textAnchor="middle" fill={telemetry.fuelPct < 20 ? '#f87171' : '#cbd5e1'} fontSize="8.5" fontWeight="700">
                FUEL
              </text>
              <g transform={`rotate(${fuelAngleDeg.toFixed(1)} 546 145)`}>
                <line x1="546" y1="145" x2="546" y2="121" stroke="#ef4444" strokeWidth="2.4" strokeLinecap="round" />
              </g>
              <circle cx="546" cy="145" r="4" fill="#1f2937" stroke="#94a3b8" strokeWidth="1.2" />
            </g>

            {/* Center Digital Info Display (Gear, Speed Limit, Blinkers, Warnings) */}
            <g>
              <rect
                x="442"
                y="188"
                width="94"
                height="96"
                rx="8"
                fill="#0b1117"
                stroke="#2f3a46"
                strokeWidth="2.5"
              />
              {/* Blinker arrow triangles */}
              <polygon
                points="452,202 464,195 464,209"
                fill={leftBlinkerLit ? '#22c55e' : '#1e293b'}
              />
              <polygon
                points="526,202 514,195 514,209"
                fill={rightBlinkerLit ? '#22c55e' : '#1e293b'}
              />
              {/* Active Gear */}
              <text
                x="489"
                y="246"
                textAnchor="middle"
                fill={
                  telemetry.stalled
                    ? '#f87171'
                    : telemetry.gear === 'R'
                      ? '#f87171'
                      : telemetry.gear === 'N'
                        ? '#38bdf8'
                        : '#fbbf24'
                }
                fontSize="42"
                fontFamily="monospace"
                fontWeight="800"
              >
                {telemetry.gear}
              </text>
              {/* Sub status strip */}
              <text
                x="489"
                y="270"
                textAnchor="middle"
                fill={telemetry.handbrakeLocked ? '#f87171' : '#94a3b8'}
                fontSize="10.5"
                fontWeight="700"
              >
                {telemetry.handbrakeLocked
                  ? '(P) BRAKE'
                  : telemetry.speedLimitHold && telemetry.speedLimitTargetKmh
                    ? `LIM ${telemetry.speedLimitTargetKmh}`
                    : currentZone
                      ? `MAX ${currentZone.speedLimitKmh}`
                      : telemetry.engineRunning
                        ? 'READY'
                        : 'OFF'}
              </text>
            </g>

            {/* === LEFT CHROME DIAL: TACHOMETER (RPM x1000) === */}
            <g>
              <circle cx="290" cy="224" r="108" fill="url(#dialFace)" stroke="url(#chromeRing)" strokeWidth="10" />
              <circle cx="290" cy="224" r="101" fill="none" stroke="#1e293b" strokeWidth="2" />
              {/* Subtle redline arc */}
              <path
                d="M 366 168 A 94 94 0 0 1 360 288"
                fill="none"
                stroke="#dc2626"
                strokeWidth="7"
                opacity="0.72"
              />
              {RPM_TICKS.map((t, idx) => (
                <line
                  key={idx}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.pct >= 0.82 ? '#ef4444' : t.major ? '#f1f5f9' : '#94a3b8'}
                  strokeWidth={t.major ? 3.2 : 1.5}
                />
              ))}
              {[0, 10, 20, 30, 40, 50, 60].map((num, idx) => {
                const rad = ((-138 + (idx / 6) * 276 - 90) * Math.PI) / 180;
                const rx = 290 + Math.cos(rad) * 62;
                const ry = 224 + Math.sin(rad) * 62 + 5;
                return (
                  <text
                    key={num}
                    x={rx}
                    y={ry}
                    textAnchor="middle"
                    fill={num >= 50 ? '#fca5a5' : '#e2e8f0'}
                    fontSize="16"
                    fontWeight="700"
                  >
                    {num}
                  </text>
                );
              })}
              <text x="290" y="280" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="600">
                x100 RPM
              </text>
              {/* Live Sweeping Red RPM Needle */}
              <g transform={`rotate(${rpmAngleDeg.toFixed(1)} 290 224)`}>
                <polygon points="286,238 294,238 291.5,134 288.5,134" fill="#ef4444" />
              </g>
              <circle cx="290" cy="224" r="14" fill="#18181b" stroke="#64748b" strokeWidth="2.5" />
            </g>

            {/* === RIGHT CHROME DIAL: SPEEDOMETER (0 - 260 KM/H) === */}
            <g>
              <circle cx="688" cy="224" r="108" fill="url(#dialFace)" stroke="url(#chromeRing)" strokeWidth="10" />
              <circle cx="688" cy="224" r="101" fill="none" stroke="#1e293b" strokeWidth="2" />
              {SPD_TICKS.map((t, idx) => (
                <line
                  key={idx}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.major ? '#f1f5f9' : '#94a3b8'}
                  strokeWidth={t.major ? 3.2 : 1.5}
                />
              ))}
              {SPD_LABELS.map((num, idx) => {
                const rad = ((-138 + (idx / (SPD_LABELS.length - 1)) * 276 - 90) * Math.PI) / 180;
                const rx = 688 + Math.cos(rad) * 63;
                const ry = 224 + Math.sin(rad) * 63 + 4;
                return (
                  <text
                    key={num}
                    x={rx}
                    y={ry}
                    textAnchor="middle"
                    fill={currentZone && num === currentZone.speedLimitKmh ? '#fde047' : '#e2e8f0'}
                    fontSize={num >= 100 ? '12.5' : '13.5'}
                    fontWeight="700"
                  >
                    {num}
                  </text>
                );
              })}
              <text x="688" y="280" textAnchor="middle" fill="#94a3b8" fontSize="11.5" fontWeight="700">
                km/h
              </text>
              {/* Live Sweeping Red Speedometer Needle */}
              <g transform={`rotate(${spdAngleDeg.toFixed(1)} 688 224)`}>
                <polygon points="684,238 692,238 689.5,132 686.5,132" fill="#ef4444" />
              </g>
              <circle cx="688" cy="224" r="14" fill="#18181b" stroke="#64748b" strokeWidth="2.5" />
            </g>

            {/* === CLICKABLE LEFT & RIGHT COLUMN STALKS (Lights/Blinkers & Wipers) === */}
            {/* Left Stalk: Headlights & Turn Signals */}
            <g
              onClick={onCycleLights}
              className="pointer-events-auto cursor-pointer"
              aria-label="Cycle headlights (L)"
            >
              <path
                d="M 195 270 L 385 316 L 380 356 L 185 322 Q 168 310 174 288 Q 178 270 195 270 Z"
                fill="#1f2329"
                stroke="#3a404a"
                strokeWidth="2.5"
              />
              <text x="238" y="305" fill={telemetry.headlightMode !== 'off' ? '#fde047' : '#cbd5e1'} fontSize="13" fontWeight="700">
                {telemetry.headlightMode === 'high' ? 'HI+FOG' : telemetry.headlightMode === 'low' ? 'LOW' : 'LIGHTS'}
              </text>
              <text x="238" y="324" fill="#94a3b8" fontSize="10.5" fontWeight="600">
                [L] · TAP
              </text>
            </g>

            {/* Right Stalk: Wipers */}
            <g
              onClick={onToggleWipers}
              className="pointer-events-auto cursor-pointer"
              aria-label="Toggle wipers (K)"
            >
              <path
                d="M 782 272 L 594 316 L 598 356 L 792 322 Q 810 310 804 288 Q 800 270 782 272 Z"
                fill="#1f2329"
                stroke="#3a404a"
                strokeWidth="2.5"
              />
              <text x="720" y="305" fill={telemetry.wipersOn ? '#38bdf8' : '#cbd5e1'} fontSize="13" fontWeight="700" textAnchor="middle">
                {telemetry.wipersOn ? 'WIPERS ON' : 'WIPERS'}
              </text>
              <text x="720" y="324" fill="#94a3b8" fontSize="10.5" fontWeight="600" textAnchor="middle">
                [K] · TAP
              </text>
            </g>

            {/* Steering Column Shroud behind Wheel */}
            <rect x="380" y="294" width="218" height="190" rx="48" fill="#181b21" stroke="#2d323a" strokeWidth="3" />

            {/* === ROTATING THICK LEATHER 3-SPOKE STEERING WHEEL (±540°) === */}
            <g
              style={{
                transformOrigin: '489px 402px',
                transform: `rotate(${wheelDeg.toFixed(1)}deg)`,
                transition: 'transform 32ms linear',
              }}
            >
              {/* Sculpted Lower & Side Spokes */}
              <path
                d="M 220 356 L 372 346 L 392 430 L 245 456 Q 214 415 220 356 Z"
                fill="url(#leatherRim)"
                stroke="#0f1115"
                strokeWidth="3"
              />
              <path
                d="M 758 356 L 606 346 L 586 430 L 733 456 Q 764 415 758 356 Z"
                fill="url(#leatherRim)"
                stroke="#0f1115"
                strokeWidth="3"
              />
              {/* Bottom Brushed Silver Trim Accent */}
              <path
                d="M 416 485 L 562 485 L 592 615 L 386 615 Z"
                fill="#1d2128"
                stroke="#4b5563"
                strokeWidth="2.5"
              />
              {/* Steering Wheel Subtle Top Center Marker & Outer Thick Leather Ring */}
              <circle
                cx="489"
                cy="402"
                r="268"
                fill="none"
                stroke="#0a0c0f"
                strokeWidth="62"
              />
              <circle
                cx="489"
                cy="402"
                r="268"
                fill="none"
                stroke="url(#leatherRim)"
                strokeWidth="52"
              />
              {/* Top specular leather highlight along wheel crest */}
              <path
                d="M 294 218 A 268 268 0 0 1 684 218"
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="6"
                strokeLinecap="round"
              />
              {/* Subtle amber/silver center stripe at 12 o'clock so lock/rotation reads clearly */}
              <rect x="484" y="114" width="10" height="38" rx="3" fill="#f59e0b" opacity="0.82" />

              {/* Center Airbag Hub */}
              <path
                d="M 380 342 Q 489 312 598 342 Q 618 424 584 494 Q 489 524 394 494 Q 360 424 380 342 Z"
                fill="url(#airbagHub)"
                stroke="#0d0f13"
                strokeWidth="4"
              />
              {/* Recessed Stitch Crease inside hub */}
              <path
                d="M 398 358 Q 489 334 580 358"
                fill="none"
                stroke="rgba(255,255,255,0.09)"
                strokeWidth="2"
              />

              {/* Metallic Center Emblem / Clickable Horn Pad */}
              <g
                transform="translate(489, 412)"
                className="pointer-events-auto cursor-pointer"
                onClick={() => onHorn?.()}
              >
                <title>Honk Horn (H)</title>
                <circle r="44" fill="transparent" />
                <circle r="40" fill="none" stroke="url(#chromeRing)" strokeWidth="6.5" />
                <circle r="33" fill="#181b21" stroke="#090b0f" strokeWidth="2" />
                <path
                  d="M -26 6 L 26 -6 L 4 -22 L 16 -2 L 26 6 L -26 14 L -4 2 L -16 -2 Z"
                  fill="url(#chromeRing)"
                />
                <text
                  x="0"
                  y="-20"
                  textAnchor="middle"
                  fill="#e2e8f0"
                  fontSize="9"
                  fontWeight="800"
                  letterSpacing="1.6"
                >
                  APEX
                </text>
              </g>
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
};

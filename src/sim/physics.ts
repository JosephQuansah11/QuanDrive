import {
  BASE_GEAR_RATIOS,
  CHASSIS_SPECS,
  FINAL_DRIVE_MULTIPLIER,
  GEAR_ORDER,
  TIRE_GRIP_TABLE,
  WEATHER_PHYSICS,
} from './constants';
import {
  BlinkerState,
  CarCustomization,
  GearValue,
  HeadlightMode,
  InputState,
  VehicleTelemetry,
  WeatherType,
} from '../types/sim';

export interface VehiclePhysicsState {
  x: number;
  y: number;
  z: number;
  heading: number; // radians, 0 = -Z forward
  vx: number; // world X velocity m/s
  vz: number; // world Z velocity m/s
  yawRate: number; // rad/s
  rpm: number;
  gear: GearValue;
  engineRunning: boolean;
  stalled: boolean;
  stallTimer: number;
  autoClutchTimer: number;
  steerWheelNorm: number; // -1 (full left) .. +1 (full right), integrated over hold duration
  steerAngle: number; // front wheel radians
  steeringLockSide: 'none' | 'left' | 'right';
  wheelRotation: number;
  pitchRad: number;
  rollRad: number;
  engineShake: number; // 0..1 shudder intensity
  engineStrainReason: 'none' | 'stalling' | 'overrev';
  shakePhase: number;
  shakeY: number;
  shakeRoll: number;
  shakePitch: number;
  gForceLat: number;
  gForceLong: number;
  wheelSlip: number;
  distanceMeters: number;
  headlightMode: HeadlightMode;
  wipersOn: boolean;
  wiperPhase: number;
  blinker: BlinkerState;
  blinkerTimer: number;
  blinkerLit: boolean;
  peakSteerDuringBlinker: number;
  shiftHint: string | null;
  shiftHintTimer: number;
  fuelPct: number;
  restPct: number;
  impactTimer: number;
  impactIntensity: number;
  impactPitchKick: number;
  impactRollKick: number;
}

export function createInitialPhysicsState(
  x = 0,
  y = 0,
  z = 0,
  heading = 0
): VehiclePhysicsState {
  return {
    x,
    y,
    z,
    heading,
    vx: 0,
    vz: 0,
    yawRate: 0,
    rpm: 850,
    gear: 'N',
    engineRunning: true,
    stalled: false,
    stallTimer: 0,
    autoClutchTimer: 0,
    steerWheelNorm: 0,
    steerAngle: 0,
    steeringLockSide: 'none',
    wheelRotation: 0,
    pitchRad: 0,
    rollRad: 0,
    engineShake: 0,
    engineStrainReason: 'none',
    shakePhase: 0,
    shakeY: 0,
    shakeRoll: 0,
    shakePitch: 0,
    gForceLat: 0,
    gForceLong: 0,
    wheelSlip: 0,
    distanceMeters: 0,
    headlightMode: 'low',
    wipersOn: false,
    wiperPhase: 0,
    blinker: 'off',
    blinkerTimer: 0,
    blinkerLit: false,
    peakSteerDuringBlinker: 0,
    shiftHint: null,
    shiftHintTimer: 0,
    fuelPct: 78,
    restPct: 84,
    impactTimer: 0,
    impactIntensity: 0,
    impactPitchKick: 0,
    impactRollKick: 0,
  };
}

export function applyCollisionImpact(
  state: VehiclePhysicsState,
  impulseX: number,
  impulseZ: number,
  severity: number,
  yawKick = 0,
  speedDamp = 0.52
) {
  const clampedSev = Math.max(0.15, Math.min(1.0, severity));
  state.vx = state.vx * speedDamp + impulseX;
  state.vz = state.vz * speedDamp + impulseZ;
  state.yawRate += yawKick;

  // Compute local directional shock so front hits pitch forward and side hits roll sideways
  const fwdX = -Math.sin(state.heading);
  const fwdZ = -Math.cos(state.heading);
  const rightX = Math.cos(state.heading);
  const rightZ = -Math.sin(state.heading);
  const impFwd = impulseX * fwdX + impulseZ * fwdZ;
  const impRight = impulseX * rightX + impulseZ * rightZ;

  state.impactTimer = Math.max(state.impactTimer, 0.34 + clampedSev * 0.25);
  state.impactIntensity = Math.max(state.impactIntensity, clampedSev);
  state.impactPitchKick += Math.max(-0.09, Math.min(0.09, impFwd * 0.008));
  state.impactRollKick += Math.max(-0.11, Math.min(0.11, -impRight * 0.01));

  // Heavy high-speed head-on impact can stall a manual-gear engine!
  if (clampedSev > 0.72 && state.gear !== 'N') {
    state.rpm = Math.max(250, state.rpm * 0.45);
    if (state.rpm < 480) {
      state.stalled = true;
      state.engineRunning = false;
      state.shiftHint = 'Collision Stalled Engine! Press I to Restart';
      state.shiftHintTimer = 3.2;
    }
  }
}

function getTorqueCurveFactor(rpm: number, idleRpm: number, redlineRpm: number): number {
  const norm = Math.max(0, Math.min(1.05, (rpm - idleRpm) / (redlineRpm - idleRpm)));
  const peak = 1.0 - 0.55 * Math.pow((norm - 0.62) / 0.62, 2);
  const redlineCut = norm > 0.98 ? Math.max(0.05, 1 - (norm - 0.98) * 18) : 1;
  return Math.max(0.45, peak) * redlineCut;
}

export function attemptGearShift(
  state: VehiclePhysicsState,
  targetGear: GearValue,
  clutchInput: number,
  config: CarCustomization
): { shifted: boolean; clean: boolean; message: string | null } {
  if (state.gear === targetGear) {
    return { shifted: false, clean: true, message: null };
  }

  const speedMs = Math.hypot(state.vx, state.vz);
  const forwardSpeed =
    -Math.sin(state.heading) * state.vx - Math.cos(state.heading) * state.vz;

  if (targetGear === 'R' && forwardSpeed > 3.5) {
    state.shiftHint = 'Slow down before engaging Reverse';
    state.shiftHintTimer = 2.0;
    return { shifted: false, clean: false, message: state.shiftHint };
  }

  if (config.clutchAssist) {
    state.gear = targetGear;
    state.autoClutchTimer = 0.22;
    return { shifted: true, clean: true, message: null };
  }

  const clutchPressed = clutchInput >= 0.35;
  if (!clutchPressed && targetGear !== 'N' && speedMs > 0.6) {
    state.shiftHint = 'Hold Clutch (Shift / C / F) to shift gears!';
    state.shiftHintTimer = 2.0;
    return { shifted: false, clean: false, message: state.shiftHint };
  }

  if (!clutchPressed && targetGear !== 'N' && speedMs <= 0.6) {
    state.shiftHint = 'Press Clutch (Shift / C) before selecting gear';
    state.shiftHintTimer = 2.2;
    return { shifted: false, clean: false, message: state.shiftHint };
  }

  state.gear = targetGear;
  state.shiftHint = null;
  state.shiftHintTimer = 0;
  return { shifted: true, clean: true, message: null };
}

export function shiftUp(
  state: VehiclePhysicsState,
  clutchInput: number,
  config: CarCustomization
) {
  const idx = GEAR_ORDER.indexOf(state.gear);
  if (idx < GEAR_ORDER.length - 1) {
    return attemptGearShift(state, GEAR_ORDER[idx + 1], clutchInput, config);
  }
  return { shifted: false, clean: true, message: null };
}

export function shiftDown(
  state: VehiclePhysicsState,
  clutchInput: number,
  config: CarCustomization
) {
  const idx = GEAR_ORDER.indexOf(state.gear);
  if (idx > 0) {
    return attemptGearShift(state, GEAR_ORDER[idx - 1], clutchInput, config);
  }
  return { shifted: false, clean: true, message: null };
}

export function igniteEngine(state: VehiclePhysicsState, config: CarCustomization) {
  if (state.fuelPct <= 0.1) {
    state.shiftHint = 'Tank Empty! Pull into a Fuel Station or Reset';
    state.shiftHintTimer = 3.2;
    return;
  }
  const spec = CHASSIS_SPECS[config.chassis];
  state.engineRunning = true;
  state.stalled = false;
  state.stallTimer = 0;
  state.rpm = spec.idleRpm + 450;
  state.engineShake = 0;
  state.engineStrainReason = 'none';
  state.shiftHint = null;
}

export function toggleBlinker(state: VehiclePhysicsState, mode: 'left' | 'right' | 'hazard') {
  if (state.blinker === mode) {
    state.blinker = 'off';
    state.blinkerLit = false;
  } else {
    state.blinker = mode;
    state.blinkerTimer = 0;
    state.blinkerLit = true;
    state.peakSteerDuringBlinker = 0;
  }
}

export function stepVehiclePhysics(
  state: VehiclePhysicsState,
  input: InputState,
  config: CarCustomization,
  weather: WeatherType,
  dt: number
): {
  blinkerTransition: boolean;
  blinkerNowLit: boolean;
  steeringLockJustHit: boolean;
} {
  const spec = CHASSIS_SPECS[config.chassis];
  const weatherMod = WEATHER_PHYSICS[weather];
  const tireWeatherMult = TIRE_GRIP_TABLE[config.tireCompound][weather];
  const totalGrip = Math.max(0.35, weatherMod.grip * tireWeatherMult);

  if (state.shiftHintTimer > 0) {
    state.shiftHintTimer = Math.max(0, state.shiftHintTimer - dt);
    if (state.shiftHintTimer === 0) state.shiftHint = null;
  }

  if (state.autoClutchTimer > 0) {
    state.autoClutchTimer = Math.max(0, state.autoClutchTimer - dt);
  }

  // Blinker relay timing (~1.8Hz) & auto-cancel after sharp turn
  let blinkerTransition = false;
  if (state.blinker !== 'off') {
    state.blinkerTimer += dt;
    if (state.blinkerTimer >= 0.38) {
      state.blinkerTimer = 0;
      state.blinkerLit = !state.blinkerLit;
      blinkerTransition = true;
    }
    if (state.blinker === 'left' || state.blinker === 'right') {
      const absSteer = Math.abs(state.steerAngle);
      if (absSteer > state.peakSteerDuringBlinker) {
        state.peakSteerDuringBlinker = absSteer;
      }
      if (state.peakSteerDuringBlinker > 0.22 && absSteer < 0.05) {
        state.blinker = 'off';
        state.blinkerLit = false;
      }
    }
  } else {
    state.blinkerLit = false;
  }

  // Effective clutch depression
  let effectiveClutch = input.clutch;
  if (config.clutchAssist) {
    const speedMsCur = Math.hypot(state.vx, state.vz);
    if (state.autoClutchTimer > 0) {
      effectiveClutch = 1.0;
    } else if (state.gear !== 'N' && speedMsCur < 3.5 && input.throttle < 0.08) {
      effectiveClutch = 0.55;
    } else {
      effectiveClutch = Math.max(input.clutch, 0);
    }
  }

  const clutchEngage =
    state.gear === 'N'
      ? 0
      : Math.max(0, Math.min(1, (0.78 - effectiveClutch) / 0.56));

  const inHalfClutchBite =
    state.gear !== 'N' && effectiveClutch >= 0.24 && effectiveClutch <= 0.74;

  const fwdX = -Math.sin(state.heading);
  const fwdZ = -Math.cos(state.heading);
  const rightX = Math.cos(state.heading);
  const rightZ = -Math.sin(state.heading);

  const vForward = state.vx * fwdX + state.vz * fwdZ;
  const vLateral = state.vx * rightX + state.vz * rightZ;
  const speedMs = Math.hypot(vForward, vLateral);

  // Progressive Duration-Based Steering Integration (-1..+1 = ±540° steering wheel)
  const prevLockSide = state.steeringLockSide;
  const steerTurnRate = 1.05 * config.steeringSensitivity; // ~0.95s center-to-full-lock

  if (Math.abs(input.steer) > 0.04) {
    state.steerWheelNorm = Math.max(
      -1,
      Math.min(1, state.steerWheelNorm + input.steer * steerTurnRate * dt)
    );
  } else {
    // Realistic caster self-centering proportional to forward/reverse rolling speed
    const selfCenterRate =
      speedMs > 0.5 ? Math.min(1.5, 0.2 + speedMs * 0.075) : 0.08;
    if (Math.abs(state.steerWheelNorm) > 0.005) {
      const step = selfCenterRate * dt;
      if (Math.abs(state.steerWheelNorm) <= step) {
        state.steerWheelNorm = 0;
      } else {
        state.steerWheelNorm -= Math.sign(state.steerWheelNorm) * step;
      }
    } else {
      state.steerWheelNorm = 0;
    }
  }

  if (state.steerWheelNorm <= -0.992) {
    state.steeringLockSide = 'left';
  } else if (state.steerWheelNorm >= 0.992) {
    state.steeringLockSide = 'right';
  } else {
    state.steeringLockSide = 'none';
  }

  const steeringLockJustHit =
    state.steeringLockSide !== 'none' && prevLockSide === 'none';

  const targetSteerAngle =
    (-state.steerWheelNorm * spec.maxSteerRad) / (1 + speedMs * 0.015);
  state.steerAngle += (targetSteerAngle - state.steerAngle) * Math.min(1, 14 * dt);

  const gearRatio = BASE_GEAR_RATIOS[state.gear];
  const finalDrive = FINAL_DRIVE_MULTIPLIER[config.gearRatio];
  const totalRatio = gearRatio * finalDrive;

  const coupledEngineRpm =
    state.gear === 'N'
      ? spec.idleRpm
      : Math.max(0, (vForward / spec.wheelRadius) * (60 / (2 * Math.PI)) * totalRatio);

  if (state.stalled && effectiveClutch > 0.45 && input.throttle > 0.25) {
    igniteEngine(state, config);
  }

  let driveTorqueWheel = 0;
  let targetShake = 0;
  let strainReason: 'none' | 'stalling' | 'overrev' = 'none';

  if (state.engineRunning && !state.stalled) {
    const torqueFactor = getTorqueCurveFactor(state.rpm, spec.idleRpm, spec.redlineRpm);

    const idleCreepTargetMs =
      state.gear === 'R' ? -2.8 : state.gear === '1' ? 3.4 : state.gear === '2' ? 5.2 : 2.0;

    const needsIdleCreep =
      state.gear !== 'N' &&
      inHalfClutchBite &&
      input.brake < 0.1 &&
      !input.handbrake &&
      (state.gear === 'R' ? vForward > idleCreepTargetMs : vForward < idleCreepTargetMs);

    const engineBrakeRatio =
      Math.abs(vForward) > Math.abs(idleCreepTargetMs) + 0.8 && input.throttle < 0.04
        ? -0.14 * (1 - input.throttle)
        : 0;

    const idleGovernorBoost = needsIdleCreep
      ? Math.max(0.28, (spec.idleRpm - state.rpm + 350) / 800)
      : 0;

    const netThrottleFactor = Math.max(
      engineBrakeRatio,
      input.throttle * 0.96 + idleGovernorBoost
    );

    const engineTorque = spec.peakTorqueNm * torqueFactor * netThrottleFactor;

    const freeRevTarget =
      spec.idleRpm + input.throttle * (spec.redlineRpm - spec.idleRpm + 240);

    const flywheelRate = input.throttle > 0.05 ? 6.5 : 3.2;
    let nextRpm = state.rpm + (freeRevTarget - state.rpm) * Math.min(1, flywheelRate * dt);

    if (state.gear !== 'N' && clutchEngage > 0.02) {
      const minCushionRpm = inHalfClutchBite ? spec.idleRpm * 0.78 : 120;
      const targetCoupled = Math.max(minCushionRpm, coupledEngineRpm);
      const couplingStrength = clutchEngage * (inHalfClutchBite ? 0.55 : 0.88);
      nextRpm = nextRpm * (1 - couplingStrength) + targetCoupled * couplingStrength;

      const slipBoost = Math.max(0, Math.min(1.15, (state.rpm - coupledEngineRpm) / 2200));
      const effectiveEngineTorque =
        input.throttle > 0.05
          ? Math.max(engineTorque, spec.peakTorqueNm * 0.45 * slipBoost * input.throttle)
          : engineTorque;

      driveTorqueWheel = effectiveEngineTorque * totalRatio * clutchEngage * 0.94;
    }

    if (nextRpm > spec.redlineRpm) {
      nextRpm = spec.redlineRpm - 140;
    }
    state.rpm = Math.max(250, nextRpm);

    // Detect exceeding the right operating RPM/Gear range!
    // 1) Low-RPM Bogging / About-to-Stall range (too high gear, or dropping clutch without throttle)
    const isHighGearBog =
      state.gear !== 'N' &&
      state.gear !== '1' &&
      state.gear !== 'R' &&
      clutchEngage > 0.45 &&
      state.rpm < 1200;
    const isLaunchBog =
      (state.gear === '1' || state.gear === 'R') &&
      clutchEngage > 0.74 &&
      state.rpm < 920 &&
      input.throttle < 0.2;

    if (isHighGearBog || isLaunchBog) {
      const bogDepth = isHighGearBog
        ? Math.max(0, Math.min(1, (1200 - state.rpm) / 680))
        : Math.max(0, Math.min(1, (920 - state.rpm) / 480));
      targetShake = Math.max(targetShake, bogDepth * Math.min(1, clutchEngage * 1.15));
      if (targetShake > 0.15) {
        strainReason = 'stalling';
      }
    }

    // 2) Over-Rev / Redline range (exceeding upper RPM range or harsh downshift)
    if (state.rpm > spec.redlineRpm * 0.89 || coupledEngineRpm > spec.redlineRpm * 0.96) {
      const overDepth = Math.max(
        (state.rpm - spec.redlineRpm * 0.89) / (spec.redlineRpm * 0.11),
        (coupledEngineRpm - spec.redlineRpm * 0.96) / (spec.redlineRpm * 0.12)
      );
      const clampedOver = Math.max(0, Math.min(1, overDepth));
      if (clampedOver > targetShake) {
        targetShake = clampedOver;
        strainReason = 'overrev';
      }
    }

    // Fuel consumption based on throttle + engine RPM (noticeable, realistic range)
    const burnRate = 0.04 + (state.rpm / spec.redlineRpm) * 0.12 + input.throttle * 0.18;
    state.fuelPct = Math.max(0, state.fuelPct - burnRate * dt);
    if (state.fuelPct <= 0) {
      state.engineRunning = false;
      state.stalled = true;
      state.shiftHint = 'Out of Fuel! Coast to a Fuel Station or Reset';
      state.shiftHintTimer = 4.0;
    }

    // Stall if clutched out too deep without enough RPM
    if (
      state.gear !== 'N' &&
      clutchEngage > 0.78 &&
      state.rpm < 450 &&
      input.throttle < 0.16
    ) {
      state.stallTimer += dt;
      if (state.stallTimer > 0.45) {
        state.stalled = true;
        state.engineRunning = false;
        state.rpm = 0;
        state.shiftHint = 'Engine Stalled! Hold Clutch (Shift / F) + I to restart';
        state.shiftHintTimer = 4.0;
      }
    } else {
      state.stallTimer = 0;
    }
  } else {
    state.rpm = Math.max(0, state.rpm - 2400 * dt);
  }

  // Smooth engine shudder + physical collision impact shock oscillations
  state.engineShake += (targetShake - state.engineShake) * Math.min(1, 10 * dt);
  state.engineStrainReason = state.engineShake > 0.1 ? strainReason : 'none';

  if (state.impactTimer > 0) {
    state.impactTimer = Math.max(0, state.impactTimer - dt);
    state.impactIntensity *= Math.exp(-5.2 * dt);
    state.impactPitchKick *= Math.exp(-7.5 * dt);
    state.impactRollKick *= Math.exp(-7.5 * dt);
  } else {
    state.impactIntensity = 0;
    state.impactPitchKick = 0;
    state.impactRollKick = 0;
  }

  const impactAmp = state.impactTimer > 0 ? state.impactIntensity : 0;
  if (state.engineShake > 0.04 || impactAmp > 0.02) {
    state.shakePhase += dt * (impactAmp > 0.1 ? 52 : state.engineStrainReason === 'stalling' ? 32 : 58);
    const amp = state.engineShake;
    const irregular = Math.sin(state.shakePhase) * 0.65 + Math.sin(state.shakePhase * 2.37) * 0.35;
    state.shakeY = irregular * amp * 0.038 + Math.sin(state.shakePhase * 1.3) * impactAmp * 0.07;
    state.shakeRoll =
      Math.cos(state.shakePhase * 1.43) * amp * 0.028 +
      state.impactRollKick +
      Math.sin(state.shakePhase * 1.6) * impactAmp * 0.045;
    state.shakePitch =
      Math.sin(state.shakePhase * 1.91) * amp * 0.022 +
      state.impactPitchKick +
      Math.cos(state.shakePhase * 1.8) * impactAmp * 0.035;
  } else {
    state.shakeY *= 0.8;
    state.shakeRoll *= 0.8;
    state.shakePitch *= 0.8;
  }

  // Longitudinal forces
  const driveForce = driveTorqueWheel / spec.wheelRadius;
  const maxTireLongForce =
    spec.massKg * 9.81 * totalGrip * (spec.drivetrain === 'AWD' ? 1.12 : 0.98);
  const clampedDriveForce = Math.max(-maxTireLongForce, Math.min(maxTireLongForce, driveForce));

  const maxBrakeForce = spec.massKg * 11.2 * totalGrip;
  const brakeMagnitude =
    input.brake * maxBrakeForce + (input.handbrake ? maxBrakeForce * 0.75 : 0);

  let brakeForce = 0;
  if (Math.abs(vForward) > 0.12) {
    brakeForce = -Math.sign(vForward) * brakeMagnitude;
  }

  const spoilerDrag =
    config.spoiler === 'gt_wing' ? 0.04 : config.spoiler === 'lip' ? 0.015 : 0;
  const downforce =
    (config.spoiler === 'gt_wing' ? 1.45 : config.spoiler === 'lip' ? 0.55 : 0.15) *
    vForward *
    Math.abs(vForward);
  const aeroDrag =
    -0.5 *
    1.225 *
    (spec.dragCoeff + spoilerDrag) *
    2.25 *
    weatherMod.dragMultiplier *
    vForward *
    Math.abs(vForward);

  const rollingRes = Math.abs(vForward) > 0.05 ? -Math.sign(vForward) * spec.massKg * 0.12 : 0;

  const totalLongForce = clampedDriveForce + brakeForce + aeroDrag + rollingRes;
  const axLocal = totalLongForce / spec.massKg;

  let nextVForward = vForward + axLocal * dt;

  if (
    (input.brake > 0.1 || input.handbrake) &&
    Math.abs(vForward) < 0.8 &&
    Math.abs(clampedDriveForce) < brakeMagnitude * 0.8
  ) {
    nextVForward = 0;
  }

  const cornerStiffness =
    (spec.drivetrain === 'AWD' ? 9.5 : 8.6) *
    totalGrip *
    (0.85 + config.suspensionStiffness * 0.15) *
    (input.handbrake ? 0.38 : 1.0);

  let nextVLateral = vLateral;
  let nextHeading = state.heading;

  if (speedMs > 0.18) {
    const turnRadiusFactor = Math.tan(state.steerAngle) / spec.wheelbase;
    const targetYawRate = nextVForward * turnRadiusFactor;

    const maxLatAccel = 9.81 * totalGrip * 1.12;
    const maxYawRate = maxLatAccel / Math.max(4.5, Math.abs(nextVForward));
    const clampedYawRate = Math.max(-maxYawRate, Math.min(maxYawRate, targetYawRate));

    state.yawRate += (clampedYawRate - state.yawRate) * Math.min(1, 10 * dt);
    nextHeading += state.yawRate * dt;

    const latDecay = Math.exp(-cornerStiffness * dt);
    const centrifugalSlide =
      (nextVForward * state.yawRate * 0.12) / Math.max(0.4, totalGrip);
    nextVLateral = (vLateral + centrifugalSlide * dt) * latDecay;
  } else {
    state.yawRate *= 0.8;
    nextVLateral *= 0.7;
  }

  const nFwdX = -Math.sin(nextHeading);
  const nFwdZ = -Math.cos(nextHeading);
  const nRightX = Math.cos(nextHeading);
  const nRightZ = -Math.sin(nextHeading);

  state.vx = nFwdX * nextVForward + nRightX * nextVLateral;
  state.vz = nFwdZ * nextVForward + nRightZ * nextVLateral;
  state.heading = nextHeading;

  state.x += state.vx * dt;
  state.z += state.vz * dt;
  state.distanceMeters += Math.hypot(state.vx, state.vz) * dt;
  state.wheelRotation += (nextVForward / spec.wheelRadius) * dt;

  const latSlip = Math.min(1.5, Math.abs(nextVLateral) / 6.5);
  const powerSlip = Math.abs(driveForce) > maxTireLongForce * 0.92 ? 0.45 : 0;
  state.wheelSlip = Math.max(latSlip, powerSlip, input.handbrake && speedMs > 3 ? 0.8 : 0);

  const longAccel = (nextVForward - vForward) / Math.max(0.001, dt);
  const latAccel = nextVForward * state.yawRate;
  state.gForceLong = longAccel / 9.81;
  state.gForceLat = latAccel / 9.81;

  const suspSoftness = 1.0 / config.suspensionStiffness;
  const targetPitch = Math.max(
    -0.045,
    Math.min(0.045, -state.gForceLong * 0.032 * suspSoftness)
  );
  const targetRoll = Math.max(
    -0.065,
    Math.min(0.065, state.gForceLat * 0.045 * suspSoftness)
  );

  state.pitchRad += (targetPitch - state.pitchRad) * Math.min(1, 9 * dt);
  state.rollRad += (targetRoll - state.rollRad) * Math.min(1, 9 * dt);

  if (state.wipersOn) {
    state.wiperPhase += dt * 3.8;
  } else if (state.wiperPhase > 0.01) {
    state.wiperPhase = Math.max(0, state.wiperPhase - dt * 4);
  }

  if (speedMs > 1.0) {
    state.restPct = Math.max(5, state.restPct - 0.16 * dt);
  }

  void downforce;
  return {
    blinkerTransition,
    blinkerNowLit: state.blinkerLit,
    steeringLockJustHit,
  };
}

export function extractTelemetry(
  state: VehiclePhysicsState,
  input: InputState,
  config: CarCustomization
): VehicleTelemetry {
  const spec = CHASSIS_SPECS[config.chassis];
  const speedMs = Math.hypot(state.vx, state.vz);
  const clutchBite =
    state.gear === 'N'
      ? 0
      : Math.max(0, Math.min(1, (0.78 - input.clutch) / 0.56));
  const inBiteZone =
    state.gear !== 'N' && input.clutch >= 0.24 && input.clutch <= 0.74;

  return {
    speedKmh: Math.round(speedMs * 3.6),
    rpm: Math.round(state.rpm),
    redlineRpm: spec.redlineRpm,
    gear: state.gear,
    engineRunning: state.engineRunning,
    stalled: state.stalled,
    clutchBite,
    inBiteZone,
    throttle: input.throttle,
    brake: input.brake,
    clutch: input.clutch,
    steerAngle: state.steerAngle,
    steeringWheelNorm: state.steerWheelNorm,
    steeringLockSide: state.steeringLockSide,
    wheelSlip: state.wheelSlip,
    pitchRad: state.pitchRad,
    rollRad: state.rollRad,
    engineShake: state.engineShake,
    engineStrainReason: state.engineStrainReason,
    gForceLat: state.gForceLat,
    gForceLong: state.gForceLong,
    distanceMeters: state.distanceMeters,
    headlightMode: state.headlightMode,
    wipersOn: state.wipersOn,
    blinker: state.blinker,
    blinkerLit: state.blinkerLit,
    fuelPct: Math.round(state.fuelPct),
    restPct: Math.round(state.restPct),
    shiftHint: state.shiftHint,
  };
}

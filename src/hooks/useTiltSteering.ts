import { useCallback, useEffect, useRef, useState } from 'react';

interface DeviceOrientationEventiOS extends DeviceOrientationEvent {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export interface TiltSteeringState {
  tiltEnabled: boolean;
  tiltSupported: boolean;
  tiltSteer: number; // -1 (left) .. +1 (right)
  tiltAngleDeg: number;
  tiltStatus: 'off' | 'active' | 'waiting' | 'denied' | 'unsupported';
  tiltMessage: string | null;
  enableTilt: () => Promise<void>;
  disableTilt: () => void;
  calibrateCenter: () => void;
}

function getScreenAngle(): number {
  if (typeof window === 'undefined') return 0;
  const sAngle = window.screen?.orientation?.angle;
  if (typeof sAngle === 'number') return sAngle;
  const wAngle = (window as Window & { orientation?: number }).orientation;
  return typeof wAngle === 'number' ? wAngle : 0;
}

function extractRollDeg(e: DeviceOrientationEvent): number | null {
  const angle = ((getScreenAngle() % 360) + 360) % 360;
  // In landscape orientations, beta tracks left/right phone tilting relative to horizon
  if (angle === 90) {
    return typeof e.beta === 'number' ? e.beta : null;
  }
  if (angle === 270) {
    return typeof e.beta === 'number' ? -e.beta : null;
  }
  // In portrait or upside-down portrait, gamma tracks left/right tilt
  if (angle === 180) {
    return typeof e.gamma === 'number' ? -e.gamma : null;
  }
  return typeof e.gamma === 'number' ? e.gamma : null;
}

export function useTiltSteering(): TiltSteeringState {
  const [tiltEnabled, setTiltEnabled] = useState(false);
  const [tiltStatus, setTiltStatus] = useState<TiltSteeringState['tiltStatus']>('off');
  const [tiltSteer, setTiltSteer] = useState(0);
  const [tiltAngleDeg, setTiltAngleDeg] = useState(0);
  const [tiltMessage, setTiltMessage] = useState<string | null>(null);

  const tiltSupported =
    typeof window !== 'undefined' && typeof window.DeviceOrientationEvent !== 'undefined';

  const zeroOffsetRef = useRef<number | null>(null);
  const lastRawRollRef = useRef<number | null>(null);
  const smoothSteerRef = useRef<number>(0);
  const lastEmitRef = useRef<number>(0);

  const calibrateCenter = useCallback(() => {
    if (lastRawRollRef.current !== null) {
      zeroOffsetRef.current = lastRawRollRef.current;
      smoothSteerRef.current = 0;
      setTiltSteer(0);
      setTiltAngleDeg(0);
      setTiltMessage('Center calibrated');
      window.setTimeout(() => setTiltMessage(null), 1600);
    } else {
      zeroOffsetRef.current = null;
    }
  }, []);

  const disableTilt = useCallback(() => {
    setTiltEnabled(false);
    setTiltStatus('off');
    setTiltSteer(0);
    setTiltAngleDeg(0);
    setTiltMessage(null);
    smoothSteerRef.current = 0;
    zeroOffsetRef.current = null;
  }, []);

  const enableTilt = useCallback(async () => {
    if (!tiltSupported) {
      setTiltStatus('unsupported');
      setTiltMessage('Tilt sensor unavailable — use Left/Right buttons');
      return;
    }

    try {
      const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventiOS;
      if (typeof ctor.requestPermission === 'function') {
        const res = await ctor.requestPermission();
        if (res !== 'granted') {
          setTiltStatus('denied');
          setTiltMessage('Motion permission denied — allow in browser settings');
          return;
        }
      }
      zeroOffsetRef.current = null;
      smoothSteerRef.current = 0;
      setTiltEnabled(true);
      setTiltStatus('waiting');
      setTiltMessage('Hold phone naturally and tilt left/right');
    } catch {
      setTiltStatus('denied');
      setTiltMessage('Could not access motion sensor — use Left/Right buttons');
    }
  }, [tiltSupported]);

  useEffect(() => {
    if (!tiltEnabled) return;

    let gotReading = false;
    const waitTimer = window.setTimeout(() => {
      if (!gotReading) {
        setTiltStatus('unsupported');
        setTiltMessage('No tilt sensor detected — use Left/Right touch pads');
      }
    }, 2200);

    const onOrientation = (e: DeviceOrientationEvent) => {
      const raw = extractRollDeg(e);
      if (raw === null || Number.isNaN(raw)) return;
      gotReading = true;
      lastRawRollRef.current = raw;

      if (zeroOffsetRef.current === null) {
        zeroOffsetRef.current = raw;
        setTiltStatus('active');
        setTiltMessage('Tilt active · tap Center to re-zero');
        window.setTimeout(() => setTiltMessage(null), 2200);
      }

      const rel = Math.max(-45, Math.min(45, raw - zeroOffsetRef.current));
      const deadzone = 2.6;
      const maxTilt = 26;

      let target = 0;
      if (Math.abs(rel) > deadzone) {
        const mag = Math.min(1, (Math.abs(rel) - deadzone) / (maxTilt - deadzone));
        target = Math.sign(rel) * Math.pow(mag, 1.15);
      }

      // Low-pass smoothing for calm, steady mobile steering
      smoothSteerRef.current += (target - smoothSteerRef.current) * 0.28;
      if (Math.abs(smoothSteerRef.current) < 0.008) smoothSteerRef.current = 0;

      const now = performance.now();
      if (now - lastEmitRef.current > 24) {
        lastEmitRef.current = now;
        setTiltSteer(smoothSteerRef.current);
        setTiltAngleDeg(Math.round(rel));
      }
    };

    const onOrientChange = () => {
      zeroOffsetRef.current = null;
      smoothSteerRef.current = 0;
    };

    window.addEventListener('deviceorientation', onOrientation, true);
    window.addEventListener('orientationchange', onOrientChange);
    return () => {
      window.clearTimeout(waitTimer);
      window.removeEventListener('deviceorientation', onOrientation, true);
      window.removeEventListener('orientationchange', onOrientChange);
    };
  }, [tiltEnabled]);

  return {
    tiltEnabled,
    tiltSupported,
    tiltSteer,
    tiltAngleDeg,
    tiltStatus,
    tiltMessage,
    enableTilt,
    disableTilt,
    calibrateCenter,
  };
}

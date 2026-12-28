import React, { useEffect, useRef } from 'react';
import { CameraMode, HeadlightMode, WeatherType } from '../types/sim';

interface WindshieldOverlayProps {
  buildup: number; // 0..1
  kind: 'none' | 'rain' | 'snow' | 'fog';
  weather: WeatherType;
  wipersOn: boolean;
  wiperPhase: number;
  headlightMode: HeadlightMode;
  speedKmh: number;
  cameraMode: CameraMode;
}

interface DropSeed {
  nx: number; // 0..1
  ny: number; // 0..1
  radius: number;
  dripRate: number;
  alpha: number;
  phase: number;
  streakLen: number;
  lobeAngle: number;
}

const DROP_COUNT = 240;

function createDropSeeds(): DropSeed[] {
  const seeds: DropSeed[] = [];
  for (let i = 0; i < DROP_COUNT; i++) {
    // Deterministic pseudo-random distribution so pattern stays consistent across resizes
    const s1 = Math.sin((i + 1) * 12.9898) * 43758.5453;
    const s2 = Math.sin((i + 1) * 78.233) * 24634.6345;
    const s3 = Math.sin((i + 1) * 39.425) * 17931.1234;
    const r1 = s1 - Math.floor(s1);
    const r2 = s2 - Math.floor(s2);
    const r3 = s3 - Math.floor(s3);
    seeds.push({
      nx: r1,
      ny: r2,
      radius: 2.2 + r3 * 6.4,
      dripRate: r3 > 0.62 ? 0.018 + r3 * 0.045 : 0.002,
      alpha: 0.38 + r3 * 0.45,
      phase: r1 * Math.PI * 2,
      streakLen: r3 > 0.62 ? 12 + r3 * 28 : 0,
      lobeAngle: r2 * Math.PI * 2,
    });
  }
  return seeds;
}

export const WindshieldOverlay: React.FC<WindshieldOverlayProps> = ({
  buildup,
  kind,
  weather,
  wipersOn,
  wiperPhase,
  headlightMode,
  speedKmh,
  cameraMode,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const seedsRef = useRef<DropSeed[] | null>(null);
  if (!seedsRef.current) {
    seedsRef.current = createDropSeeds();
  }

  const latestRef = useRef({
    buildup,
    kind,
    weather,
    wipersOn,
    wiperPhase,
    headlightMode,
    speedKmh,
    cameraMode,
  });
  latestRef.current = {
    buildup,
    kind,
    weather,
    wipersOn,
    wiperPhase,
    headlightMode,
    speedKmh,
    cameraMode,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastDrawMs = 0;
    let driftClock = 0;
    let clearedPreviously = false;

    const drawFrame = (nowMs: number) => {
      rafId = requestAnimationFrame(drawFrame);
      if (nowMs - lastDrawMs < 30) return; // ~33fps crisp windshield glass overlay
      const dt = lastDrawMs > 0 ? Math.min(0.1, (nowMs - lastDrawMs) / 1000) : 0.033;
      lastDrawMs = nowMs;

      const s = latestRef.current;
      const w = window.innerWidth;
      const h = window.innerHeight;

      const activeView = s.cameraMode === 'cockpit' || s.cameraMode === 'hood';
      const camOpacity = s.cameraMode === 'cockpit' ? 1.0 : 0.45;
      const effectiveBuildup = activeView ? s.buildup * camOpacity : 0;

      if (effectiveBuildup < 0.015 || s.kind === 'none') {
        if (!clearedPreviously) {
          ctx.clearRect(0, 0, w, h);
          clearedPreviously = true;
        }
        return;
      }
      clearedPreviously = false;

      driftClock += dt * (1 + Math.min(2.2, s.speedKmh / 45));
      ctx.clearRect(0, 0, w, h);

      const seeds = seedsRef.current!;
      const intensity = Math.min(1, effectiveBuildup);

      // Subtle atmospheric film across the windshield perimeter / whole glass
      if (s.kind === 'fog') {
        const fogGrad = ctx.createRadialGradient(
          w * 0.5,
          h * 0.48,
          Math.min(w, h) * 0.14,
          w * 0.5,
          h * 0.5,
          Math.max(w, h) * 0.72
        );
        const coreAlpha = Math.min(0.56, intensity * 0.58);
        const edgeAlpha = Math.min(0.76, intensity * 0.78);
        fogGrad.addColorStop(0, `rgba(218, 226, 236, ${coreAlpha.toFixed(3)})`);
        fogGrad.addColorStop(1, `rgba(186, 198, 214, ${edgeAlpha.toFixed(3)})`);
        ctx.fillStyle = fogGrad;
        ctx.fillRect(0, 0, w, h);
      } else if (s.kind === 'snow') {
        const frostGrad = ctx.createRadialGradient(
          w * 0.5,
          h * 0.48,
          Math.min(w, h) * (0.48 - intensity * 0.24),
          w * 0.5,
          h * 0.5,
          Math.max(w, h) * 0.74
        );
        frostGrad.addColorStop(0, `rgba(235, 245, 255, ${(intensity * 0.24).toFixed(3)})`);
        frostGrad.addColorStop(0.68, `rgba(226, 238, 252, ${(intensity * 0.46).toFixed(3)})`);
        frostGrad.addColorStop(1, `rgba(241, 245, 249, ${Math.min(0.84, intensity * 0.84).toFixed(3)})`);
        ctx.fillStyle = frostGrad;
        ctx.fillRect(0, 0, w, h);
      } else if (s.kind === 'rain' && intensity > 0.25) {
        const rainFilm = ctx.createRadialGradient(
          w * 0.5,
          h * 0.5,
          Math.min(w, h) * 0.28,
          w * 0.5,
          h * 0.5,
          Math.max(w, h) * 0.75
        );
        rainFilm.addColorStop(0, `rgba(148, 178, 206, ${((intensity - 0.2) * 0.14).toFixed(3)})`);
        rainFilm.addColorStop(1, `rgba(100, 130, 165, ${((intensity - 0.2) * 0.34).toFixed(3)})`);
        ctx.fillStyle = rainFilm;
        ctx.fillRect(0, 0, w, h);
      }

      // Draw individual droplets / snow crystals / condensation beads
      const visibleCount = Math.max(12, Math.floor(DROP_COUNT * Math.pow(intensity, 0.85)));

      for (let i = 0; i < visibleCount; i++) {
        const d = seeds[i];
        const x = d.nx * w;
        const speedPull =
          s.kind === 'rain'
            ? (driftClock * d.dripRate) % 1
            : s.kind === 'snow'
              ? (driftClock * d.dripRate * 0.25) % 1
              : 0;
        const y = ((d.ny + speedPull) % 1) * h;
        const r = d.radius * (0.65 + intensity * 0.55);
        const alpha = d.alpha * Math.min(1, intensity * 1.15);

        if (s.kind === 'rain') {
          // Wet trickle trail behind moving droplets
          if (d.streakLen > 0) {
            const trailH = d.streakLen * (0.5 + intensity * 0.9);
            ctx.beginPath();
            ctx.moveTo(x, y - trailH);
            ctx.lineTo(x, y);
            ctx.strokeStyle = `rgba(210, 232, 255, ${(alpha * 0.42).toFixed(3)})`;
            ctx.lineWidth = Math.max(1, r * 0.34);
            ctx.lineCap = 'round';
            ctx.stroke();
          }

          // Refraction bead + lower meniscus shadow + specular glint
          ctx.beginPath();
          ctx.ellipse(x, y, r * 0.88, r * 1.06, 0, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(186, 220, 250, ${(alpha * 0.48).toFixed(3)})`;
          ctx.fill();
          ctx.lineWidth = 1.0;
          ctx.strokeStyle = `rgba(15, 30, 52, ${(alpha * 0.42).toFixed(3)})`;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(x - r * 0.28, y - r * 0.32, Math.max(0.8, r * 0.26), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.9, alpha * 0.95).toFixed(3)})`;
          ctx.fill();
        } else if (s.kind === 'snow') {
          // Soft icy snow flake + frozen crystal center
          ctx.beginPath();
          ctx.arc(x, y, r * 1.15, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(241, 247, 255, ${(alpha * 0.72).toFixed(3)})`;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(
            x + Math.cos(d.lobeAngle) * r * 0.55,
            y + Math.sin(d.lobeAngle) * r * 0.55,
            r * 0.75,
            0,
            Math.PI * 2
          );
          ctx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.65).toFixed(3)})`;
          ctx.fill();
        } else if (s.kind === 'fog') {
          // Dense micro-condensation mist patches
          const mistR = r * 2.4;
          ctx.beginPath();
          ctx.arc(x, y, mistR, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(226, 234, 244, ${(alpha * 0.24).toFixed(3)})`;
          ctx.fill();
        }
      }

      // Synchronized Wiper Arc Clearing when wipers are active in cockpit view
      if (s.wipersOn && s.cameraMode === 'cockpit') {
        const sweep = Math.sin(s.wiperPhase) * 0.5 + 0.5;
        const startAngle = (-2 * Math.PI) / 180;
        const endAngle = ((-2 - sweep * 92) * Math.PI) / 180;
        const hBox = h * 0.70;
        const scale = Math.max(w / 1440, hBox / 720);
        const offsetX = (w - 1440 * scale) * 0.5;
        const offsetY = hBox - 720 * scale;

        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        const clearAlpha = Math.min(0.95, 0.78 + sweep * 0.17);
        ctx.fillStyle = `rgba(0, 0, 0, ${clearAlpha.toFixed(2)})`;

        // Left & right windscreen wiper upward swept fans matching CockpitInteriorOverlay blades
        for (const wiper of [
          { basePx: 165, basePy: 690, radius: 555 },
          { basePx: 755, basePy: 688, radius: 575 },
        ]) {
          const px = offsetX + wiper.basePx * scale;
          const py = offsetY + wiper.basePy * scale;
          const r = wiper.radius * scale;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.arc(px, py, r, startAngle, endAngle - 0.08, true);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[6]"
    />
  );
};

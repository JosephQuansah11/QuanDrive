import * as THREE from 'three';
import { DifficultyId, FacilityKind, RoadSignSpec } from '../types/sim';

export function createRoadTexture(
  maxAnisotropy: number,
  difficulty: DifficultyId
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Base asphalt
  const baseHex =
    difficulty === 'medium'
      ? '#1b1e23'
      : difficulty === 'hard'
        ? '#262b33'
        : difficulty === 'intercity'
          ? '#22262d'
          : '#27292e';
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  // Aggregate stone speckle
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 32 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire wear tracks in lanes
  ctx.fillStyle = 'rgba(10, 10, 14, 0.16)';
  ctx.fillRect(105, 0, 36, 512);
  ctx.fillRect(175, 0, 36, 512);
  ctx.fillRect(300, 0, 36, 512);
  ctx.fillRect(370, 0, 36, 512);

  // Outer solid white shoulder lines
  ctx.fillStyle = '#e4e4e7';
  ctx.fillRect(16, 0, 10, 512);
  ctx.fillRect(486, 0, 10, 512);

  // Center lane markings
  if (difficulty === 'hard') {
    // Double yellow mountain center line
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(247, 0, 6, 512);
    ctx.fillRect(259, 0, 6, 512);
  } else {
    // Dashed center divider
    ctx.fillStyle =
      difficulty === 'easy' || difficulty === 'intercity' ? '#fbbf24' : '#f4f4f5';
    for (let y = 16; y < 512; y += 96) {
      ctx.fillRect(251, y, 10, 48);
    }
  }

  // Snow patches on edges for hard alpine pass
  if (difficulty === 'hard') {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.fillRect(0, 0, 16, 512);
    ctx.fillRect(496, 0, 16, 512);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createGroundTexture(
  maxAnisotropy: number,
  difficulty: DifficultyId
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (difficulty === 'hard') {
    ctx.fillStyle = '#cbd5e1';
  } else if (difficulty === 'medium') {
    ctx.fillStyle = '#1e293b';
  } else if (difficulty === 'intercity') {
    ctx.fillStyle = '#334d1d';
  } else if (difficulty === 'easy') {
    ctx.fillStyle = '#3f6212';
  } else {
    ctx.fillStyle = '#365314';
  }
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    if (difficulty === 'hard') {
      const v = 185 + Math.floor(Math.random() * 60);
      ctx.fillStyle = `rgba(${v},${v + 5},${v + 12},0.45)`;
    } else if (difficulty === 'medium') {
      const v = 26 + Math.floor(Math.random() * 24);
      ctx.fillStyle = `rgba(${v},${v + 6},${v + 14},0.5)`;
    } else {
      const g = 75 + Math.floor(Math.random() * 48);
      ctx.fillStyle = `rgba(48,${g},22,0.35)`;
    }
    ctx.fillRect(x, y, 4, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 128, 12, 64, 128, 96);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.38)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDashClusterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, 512, 192);

  // Subtle metallic ring bezels for Tach & Speedo
  const drawDial = (cx: number, cy: number, r: number, label: string, accent: string) => {
    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, Math.PI * 1.65, Math.PI * 2.25);
    ctx.stroke();

    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
      const x1 = cx + Math.cos(a) * (r - 14);
      const y1 = cy + Math.sin(a) * (r - 14);
      const x2 = cx + Math.cos(a) * (r - 4);
      const y2 = cy + Math.sin(a) * (r - 4);
      ctx.strokeStyle = i >= 7 ? '#ef4444' : '#a1a1aa';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    ctx.fillStyle = '#71717a';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + 34);
  };

  drawDial(128, 98, 66, 'RPM x1000', '#f59e0b');
  drawDial(384, 98, 66, 'KM/H', '#38bdf8');

  // Center digital info strip
  ctx.fillStyle = '#18181b';
  ctx.fillRect(216, 44, 80, 104);
  ctx.strokeStyle = '#3f3f46';
  ctx.lineWidth = 2;
  ctx.strokeRect(216, 44, 80, 104);
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TELEMETRY', 256, 72);
  ctx.fillStyle = '#e4e4e7';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('APEX', 256, 112);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCarbonTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#27272a';
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      ctx.fillRect(x, y, 4, 4);
      ctx.fillRect(x + 4, y + 4, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

export function createWeatherParticleTexture(type: 'rain' | 'snow'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 32, 64);

  if (type === 'rain') {
    const grad = ctx.createLinearGradient(16, 0, 16, 64);
    grad.addColorStop(0, 'rgba(200, 230, 255, 0)');
    grad.addColorStop(0.5, 'rgba(210, 235, 255, 0.85)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.2)');
    ctx.fillStyle = grad;
    ctx.fillRect(14, 2, 4, 60);
  } else {
    const grad = ctx.createRadialGradient(16, 32, 2, 16, 32, 14);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.6, 'rgba(226, 232, 240, 0.5)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(16, 32, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRoadSignTexture(
  spec: RoadSignSpec,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const isWide = spec.variant === 'highway_gantry' || spec.variant === 'city_enter';
  const canvas = document.createElement('canvas');
  canvas.width = isWide ? 640 : 320;
  canvas.height = isWide ? 280 : 400;
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;

  const drawRoundedRect = (
    x: number,
    y: number,
    rw: number,
    rh: number,
    r: number,
    fill: string,
    stroke?: string,
    lineW = 6
  ) => {
    ctx.beginPath();
    ctx.roundRect(x, y, rw, rh, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineW;
      ctx.stroke();
    }
  };

  if (spec.variant === 'speed_25' || spec.variant === 'speed_50') {
    const is25 = spec.variant === 'speed_25';
    const limit = spec.speedLimit ?? (is25 ? 25 : 50);

    drawRoundedRect(6, 6, w - 12, h - 12, 22, '#f8fafc', '#18181b', 8);
    // Top amber/slate city zone header
    drawRoundedRect(
      18,
      18,
      w - 36,
      74,
      12,
      is25 ? '#f59e0b' : '#0284c7'
    );
    ctx.fillStyle = is25 ? '#18181b' : '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(spec.title.toUpperCase(), w / 2, 66);

    // Regulatory red circle
    ctx.beginPath();
    ctx.arc(w / 2, 206, 90, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#dc2626';
    ctx.stroke();

    ctx.fillStyle = '#09090b';
    ctx.font = 'bold 104px monospace';
    ctx.fillText(String(limit), w / 2, 240);

    ctx.fillStyle = '#27272a';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(spec.subtitle || 'KM/H CITY ZONE', w / 2, 355);
  } else if (spec.variant === 'highway_speed') {
    const limit = spec.speedLimit ?? 100;
    drawRoundedRect(6, 6, w - 12, h - 12, 22, '#065f46', '#ecfdf5', 8);
    drawRoundedRect(20, 20, w - 40, 72, 12, '#047857');
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(spec.title.toUpperCase(), w / 2, 66);

    // White highway regulatory panel
    drawRoundedRect(46, 114, w - 92, 184, 18, '#f8fafc', '#0f172a', 6);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('SPEED LIMIT', w / 2, 152);
    ctx.fillStyle = '#09090b';
    ctx.font = 'bold 112px monospace';
    ctx.fillText(String(limit), w / 2, 258);
    ctx.fillStyle = '#047857';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('KM/H', w / 2, 286);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(spec.subtitle || 'HIGHWAY ZONE', w / 2, 356);
  } else if (spec.variant === 'city_enter') {
    drawRoundedRect(8, 8, w - 16, h - 16, 20, '#1e3a8a', '#e0f2fe', 8);
    drawRoundedRect(24, 22, w - 48, 52, 10, '#f59e0b');
    ctx.fillStyle = '#09090b';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CITY BOUNDARY', w / 2, 58);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(spec.title.toUpperCase(), w / 2, 146);

    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(spec.subtitle || '25 KM/H SPEED ZONE', w / 2, 218);
  } else {
    // highway_gantry overhead board
    drawRoundedRect(8, 8, w - 16, h - 16, 20, '#064e3b', '#f8fafc', 8);
    // Interstate / Route shield
    drawRoundedRect(28, 28, 128, 70, 12, '#1d4ed8', '#ffffff', 4);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('I-95', 92, 74);

    // Speed badge if provided
    if (spec.speedLimit) {
      drawRoundedRect(w - 156, 28, 128, 70, 12, '#f8fafc', '#dc2626', 6);
      ctx.fillStyle = '#09090b';
      ctx.font = 'bold 38px monospace';
      ctx.fillText(`${spec.speedLimit}`, w - 92, 76);
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText(spec.title.toUpperCase(), w / 2, 156);

    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(spec.subtitle || 'AHEAD ⬆', w / 2, 224);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createPavementMarkTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(251, 191, 36, 0.92)';
  ctx.font = 'bold 96px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 118);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('ZONE', 128, 186);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createForkDiversionSignTexture(
  leftLabel: string,
  rightLabel: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 280;
  const ctx = canvas.getContext('2d')!;

  ctx.beginPath();
  ctx.roundRect(6, 6, 628, 268, 20);
  ctx.fillStyle = '#064e3b';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#f8fafc';
  ctx.stroke();

  // Amber Diversion Header
  ctx.beginPath();
  ctx.roundRect(22, 20, 596, 56, 10);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.fillStyle = '#09090b';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DIVERSION AHEAD · CHOOSE YOUR DIRECTION', 320, 57);

  // Center Divider
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(318, 92, 4, 162);

  // Left Panel
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText('↖ LEFT', 165, 146);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 25px sans-serif';
  ctx.fillText(leftLabel.toUpperCase(), 165, 195);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('? HAZARDS UNKNOWN', 165, 234);

  // Right Panel
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText('RIGHT ↗', 475, 146);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 25px sans-serif';
  ctx.fillText(rightLabel.toUpperCase(), 475, 195);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('? HAZARDS UNKNOWN', 475, 234);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createFacilitySignTexture(
  kind: FacilityKind,
  title: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const bg =
    kind === 'fuel'
      ? '#0f172a'
      : kind === 'rest'
        ? '#14532d'
        : kind === 'parking'
          ? '#1e3a8a'
          : '#78350f';
  const badgeColor =
    kind === 'fuel'
      ? '#ef4444'
      : kind === 'rest'
        ? '#22c55e'
        : kind === 'parking'
          ? '#38bdf8'
          : '#fbbf24';
  const code =
    kind === 'fuel'
      ? 'FUEL'
      : kind === 'rest'
        ? 'REST'
        : kind === 'parking'
          ? 'P'
          : 'BUS';

  ctx.beginPath();
  ctx.roundRect(6, 6, 372, 244, 18);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#f8fafc';
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(24, 24, 118, 96, 14);
  ctx.fillStyle = badgeColor;
  ctx.fill();
  ctx.fillStyle = kind === 'fuel' || kind === 'rest' ? '#ffffff' : '#09090b';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(code, 83, 86);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    kind === 'fuel'
      ? '24H FUEL'
      : kind === 'rest'
        ? 'REST AREA'
        : kind === 'parking'
          ? 'PARKING'
          : 'BUS STOP',
    160,
    72
  );
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(
    kind === 'fuel'
      ? 'TANK REFILL'
      : kind === 'rest'
        ? 'COFFEE & BREAK'
        : kind === 'parking'
          ? '4 OPEN SLOTS'
          : 'PASSENGER BAY',
    160,
    104
  );

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(title.toUpperCase().slice(0, 22), 192, 188);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('PULL IN & STOP TO USE', 192, 224);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createParkingLotTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#20242b';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle asphalt grain
  for (let i = 0; i < 2400; i++) {
    const v = 28 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v},${v + 4})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 256, 2, 2);
  }

  // 4 Parking bays across width
  const slots = ['P1', 'P2', 'P3', 'P4'];
  const slotW = 512 / slots.length;
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  for (let i = 0; i <= slots.length; i++) {
    const x = i === 0 ? 6 : i === slots.length ? 506 : i * slotW;
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, 240);
    ctx.stroke();
  }
  // Back wheel stop bar
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(10, 228, 492, 14);

  slots.forEach((label, idx) => {
    const cx = idx * slotW + slotW / 2;
    ctx.fillStyle =
      idx === 1 || idx === 2 ? 'rgba(56, 189, 248, 0.85)' : 'rgba(248, 250, 252, 0.75)';
    ctx.font = 'bold 44px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, 138);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBusBayTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1f242c';
  ctx.fillRect(0, 0, 512, 192);

  // Yellow dashed border
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 8;
  ctx.setLineDash([28, 16]);
  ctx.strokeRect(10, 12, 492, 168);
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BUS STOP', 256, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCrosswalkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  for (let x = 10; x < 246; x += 34) {
    ctx.fillRect(x, 12, 18, 104);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRoadArrowTexture(
  kind: 'straight' | 'left' | 'right',
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 512);

  // Subtle dark halo outline makes arrows crisp against both dry and wet asphalt
  const paintColor =
    kind === 'straight' ? 'rgba(248, 250, 252, 0.92)' : 'rgba(253, 224, 71, 0.96)';

  ctx.save();
  if (kind === 'right') {
    ctx.translate(256, 0);
    ctx.scale(-1, 1);
  }

  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';

  if (kind === 'straight') {
    // Straight vertical arrow pointing toward top (-Z)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
    ctx.fillRect(102, 198, 52, 276);
    ctx.beginPath();
    ctx.moveTo(128, 30);
    ctx.lineTo(220, 212);
    ctx.lineTo(36, 212);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = paintColor;
    ctx.fillRect(108, 198, 40, 266);
    ctx.beginPath();
    ctx.moveTo(128, 44);
    ctx.lineTo(208, 206);
    ctx.lineTo(48, 206);
    ctx.closePath();
    ctx.fill();
  } else {
    // Curved 90-degree left turn arrow (mirrored for right turn)
    // Dark outline shadow pass
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.44)';
    ctx.lineWidth = 52;
    ctx.beginPath();
    ctx.moveTo(164, 468);
    ctx.lineTo(164, 240);
    ctx.quadraticCurveTo(164, 152, 86, 152);
    ctx.stroke();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.44)';
    ctx.beginPath();
    ctx.moveTo(12, 152);
    ctx.lineTo(116, 62);
    ctx.lineTo(116, 242);
    ctx.closePath();
    ctx.fill();

    // Bright painted arrow pass
    ctx.strokeStyle = paintColor;
    ctx.lineWidth = 40;
    ctx.beginPath();
    ctx.moveTo(164, 460);
    ctx.lineTo(164, 240);
    ctx.quadraticCurveTo(164, 152, 92, 152);
    ctx.stroke();

    ctx.fillStyle = paintColor;
    ctx.beginPath();
    ctx.moveTo(22, 152);
    ctx.lineTo(110, 74);
    ctx.lineTo(110, 230);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createTurnSignTexture(
  direction: 'left' | 'right',
  label: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.beginPath();
  ctx.roundRect(8, 8, 496, 240, 20);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#09090b';
  ctx.stroke();

  // Inner black border accent
  ctx.beginPath();
  ctx.roundRect(22, 22, 468, 212, 14);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#18181b';
  ctx.stroke();

  ctx.fillStyle = '#09090b';
  ctx.textAlign = 'center';
  ctx.font = 'bold 40px sans-serif';
  const headingText = direction === 'left' ? '↰ TURN LEFT' : 'TURN RIGHT ↱';
  ctx.fillText(headingText, 256, 98);

  ctx.font = 'bold 30px sans-serif';
  ctx.fillText((label || 'CROSSROAD AHEAD').toUpperCase().slice(0, 24), 256, 158);

  ctx.font = 'bold 22px monospace';
  ctx.fillStyle = '#27272a';
  ctx.fillText(
    direction === 'left' ? 'SIGNAL [Z] · SLOW DOWN' : 'SIGNAL [X] · SLOW DOWN',
    256,
    206
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

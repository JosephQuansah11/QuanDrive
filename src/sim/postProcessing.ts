import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { WeatherType } from '../types/sim';

// Lightweight single-pass radial velocity motion blur driven by car speed.
// Keeps the central road ahead crisp while streaking peripheral edges at high speed.
const MotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSpeedNorm: { value: 0.0 },
    uCenter: { value: new THREE.Vector2(0.5, 0.44) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSpeedNorm;
    uniform vec2 uCenter;
    varying vec2 vUv;

    void main() {
      if (uSpeedNorm <= 0.005) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      vec2 dir = vUv - uCenter;
      float dist = length(dir);
      // Preserve a clean focal window straight down the lane ahead
      float edgeMask = smoothstep(0.18, 0.72, dist);
      vec2 stepVec = dir * (uSpeedNorm * 0.018 * edgeMask);

      vec3 accum = texture2D(tDiffuse, vUv).rgb * 0.28;
      accum += texture2D(tDiffuse, clamp(vUv - stepVec * 0.35, 0.001, 0.999)).rgb * 0.20;
      accum += texture2D(tDiffuse, clamp(vUv - stepVec * 0.70, 0.001, 0.999)).rgb * 0.16;
      accum += texture2D(tDiffuse, clamp(vUv - stepVec * 1.05, 0.001, 0.999)).rgb * 0.11;
      accum += texture2D(tDiffuse, clamp(vUv + stepVec * 0.35, 0.001, 0.999)).rgb * 0.14;
      accum += texture2D(tDiffuse, clamp(vUv + stepVec * 0.70, 0.001, 0.999)).rgb * 0.11;

      gl_FragColor = vec4(accum, 1.0);
    }
  `,
};

// Per-weather cinematic color grading (exposure, S-curve contrast, saturation, split-toning & vignette)
const ColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uExposure: { value: 1.02 },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.08 },
    uTintShadows: { value: new THREE.Vector3(0.96, 0.99, 1.04) },
    uTintHighlights: { value: new THREE.Vector3(1.04, 1.01, 0.96) },
    uVignette: { value: 0.22 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uExposure;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uTintShadows;
    uniform vec3 uTintHighlights;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = max(texel.rgb * uExposure, vec3(0.0));

      // Luminance for split-toning & saturation control
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));

      // Warm highlights / cool shadows split tone
      vec3 tone = mix(uTintShadows, uTintHighlights, smoothstep(0.08, 0.78, luma));
      col *= tone;

      // Gentle contrast curve anchored around mid-grey
      col = (col - 0.18) * uContrast + 0.18;
      col = max(col, vec3(0.0));

      // Saturation adjustment
      float newLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(newLuma), col, uSaturation);

      // Subtle optical lens vignette
      vec2 p = vUv - 0.5;
      float vig = 1.0 - dot(p, p) * uVignette * 2.1;
      col *= clamp(vig, 0.62, 1.0);

      gl_FragColor = vec4(col, texel.a);
    }
  `,
};

interface GradePreset {
  exposure: number;
  contrast: number;
  saturation: number;
  shadow: [number, number, number];
  highlight: [number, number, number];
  vignette: number;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
}

const GRADE_PRESETS: Record<WeatherType, GradePreset> = {
  clear: {
    exposure: 1.02,
    contrast: 1.05,
    saturation: 1.12,
    shadow: [0.95, 0.99, 1.05],
    highlight: [1.05, 1.01, 0.95],
    vignette: 0.18,
    bloomStrength: 0.22,
    bloomThreshold: 0.9,
    bloomRadius: 0.38,
  },
  night: {
    exposure: 1.14,
    contrast: 1.14,
    saturation: 1.18,
    shadow: [0.88, 0.94, 1.12],
    highlight: [1.14, 1.02, 0.86],
    vignette: 0.32,
    bloomStrength: 0.68,
    bloomThreshold: 0.76,
    bloomRadius: 0.52,
  },
  rain: {
    exposure: 1.0,
    contrast: 1.1,
    saturation: 0.92,
    shadow: [0.9, 0.97, 1.08],
    highlight: [0.97, 1.02, 1.06],
    vignette: 0.28,
    bloomStrength: 0.42,
    bloomThreshold: 0.82,
    bloomRadius: 0.48,
  },
  fog: {
    exposure: 1.0,
    contrast: 0.96,
    saturation: 0.82,
    shadow: [0.94, 0.98, 1.04],
    highlight: [1.02, 1.02, 1.0],
    vignette: 0.24,
    bloomStrength: 0.38,
    bloomThreshold: 0.84,
    bloomRadius: 0.55,
  },
  snow: {
    exposure: 0.96,
    contrast: 1.04,
    saturation: 0.9,
    shadow: [0.92, 0.98, 1.1],
    highlight: [1.02, 1.04, 1.08],
    vignette: 0.2,
    bloomStrength: 0.28,
    bloomThreshold: 0.92,
    bloomRadius: 0.42,
  },
};

export interface PostProcessingPipeline {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  motionBlurPass: ShaderPass;
  colorGradePass: ShaderPass;
  outputPass: OutputPass;
  update: (weather: WeatherType, speedKmh: number, dt: number) => void;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  render: () => void;
  dispose: () => void;
}

export function createPostProcessingPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number
): PostProcessingPipeline {
  const safeW = Math.max(2, width);
  const safeH = Math.max(2, height);

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Half-resolution bloom target keeps frame times fast while producing soft cinematic halos
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(safeW / 2)), Math.max(1, Math.floor(safeH / 2))),
    0.25,
    0.42,
    0.88
  );
  composer.addPass(bloomPass);

  const motionBlurPass = new ShaderPass(MotionBlurShader);
  composer.addPass(motionBlurPass);

  const colorGradePass = new ShaderPass(ColorGradeShader);
  composer.addPass(colorGradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  let smoothSpeedNorm = 0;

  const update = (weather: WeatherType, speedKmh: number, dt: number) => {
    const preset = GRADE_PRESETS[weather];
    const blend = Math.min(1, dt * 4.5);

    const gU = colorGradePass.uniforms;
    gU.uExposure.value += (preset.exposure - gU.uExposure.value) * blend;
    gU.uContrast.value += (preset.contrast - gU.uContrast.value) * blend;
    gU.uSaturation.value += (preset.saturation - gU.uSaturation.value) * blend;
    gU.uVignette.value += (preset.vignette - gU.uVignette.value) * blend;

    const sh = gU.uTintShadows.value as THREE.Vector3;
    sh.x += (preset.shadow[0] - sh.x) * blend;
    sh.y += (preset.shadow[1] - sh.y) * blend;
    sh.z += (preset.shadow[2] - sh.z) * blend;

    const hi = gU.uTintHighlights.value as THREE.Vector3;
    hi.x += (preset.highlight[0] - hi.x) * blend;
    hi.y += (preset.highlight[1] - hi.y) * blend;
    hi.z += (preset.highlight[2] - hi.z) * blend;

    bloomPass.strength += (preset.bloomStrength - bloomPass.strength) * blend;
    bloomPass.threshold += (preset.bloomThreshold - bloomPass.threshold) * blend;
    bloomPass.radius += (preset.bloomRadius - bloomPass.radius) * blend;

    // Gentle speed blur starting above 32 km/h so slow learner maneuvers stay crystal sharp
    const targetSpeedNorm = Math.max(0, Math.min(1, (speedKmh - 32) / 118));
    smoothSpeedNorm += (targetSpeedNorm - smoothSpeedNorm) * Math.min(1, dt * 8);
    motionBlurPass.uniforms.uSpeedNorm.value = smoothSpeedNorm;
  };

  const setSize = (w: number, h: number, pixelRatio: number) => {
    const sw = Math.max(2, w);
    const sh = Math.max(2, h);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(sw, sh);
    bloomPass.resolution.set(Math.max(1, Math.floor(sw / 2)), Math.max(1, Math.floor(sh / 2)));
  };

  const render = () => {
    composer.render();
  };

  const dispose = () => {
    bloomPass.dispose();
    motionBlurPass.material.dispose();
    colorGradePass.material.dispose();
    outputPass.dispose();
    composer.dispose();
  };

  return {
    composer,
    bloomPass,
    motionBlurPass,
    colorGradePass,
    outputPass,
    update,
    setSize,
    render,
    dispose,
  };
}

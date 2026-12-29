import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { audioEngine } from '../sim/audio';
import { buildPlayerCar, PlayerCarRig } from '../sim/carBuilder';
import {
  applyCollisionImpact,
  attemptGearShift,
  createInitialPhysicsState,
  extractTelemetry,
  shiftDown,
  shiftUp,
  stepVehiclePhysics,
  toggleBlinker,
  toggleHandbrakeLock,
  toggleIgnition,
  VehiclePhysicsState,
} from '../sim/physics';
import { CHASSIS_SPECS, MAP_DEFINITIONS } from '../sim/constants';
import {
  createPostProcessingPipeline,
  PostProcessingPipeline,
} from '../sim/postProcessing';
import { buildWorld, getZoneAtS, WorldContext } from '../sim/worldBuilder';
import {
  AccidentCategory,
  AccidentOutcome,
  ActiveFacilityInfo,
  CameraMode,
  CarCustomization,
  DifficultyId,
  GearValue,
  HeadlightMode,
  InputState,
  RoadZone,
  VehicleTelemetry,
  WeatherType,
} from '../types/sim';

export interface SimCommandBridge {
  shiftTo: (gear: GearValue) => void;
  shiftUp: () => void;
  shiftDown: () => void;
  ignite: () => void;
  toggleHandbrake: () => void;
  resetCar: () => void;
  cycleHeadlights: () => void;
  toggleWipers: () => void;
  toggleBlinker: (mode: 'left' | 'right' | 'hazard') => void;
  setTouchPedal: (pedal: 'clutch' | 'brake' | 'throttle', value: number) => void;
  setTouchSteer: (dir: -1 | 0 | 1) => void;
  honkHorn: () => void;
}

export interface MirrorLayout {
  rear: { left: number; top: number; width: number; height: number };
  left: { left: number; top: number; width: number; height: number };
  right: { left: number; top: number; width: number; height: number };
}

export function computeMirrorLayout(vw: number, vh: number): MirrorLayout {
  const isMobile = vw < 640;
  const rearW = isMobile
    ? Math.min(180, Math.max(120, Math.round(vw * 0.42)))
    : Math.min(252, Math.max(150, Math.round(vw * 0.21)));
  const rearH = isMobile ? 48 : 70;
  const sideW = isMobile
    ? Math.min(108, Math.max(76, Math.round(vw * 0.23)))
    : Math.min(162, Math.max(110, Math.round(vw * 0.13)));
  const sideH = isMobile ? 58 : 92;
  const sideTop = isMobile
    ? Math.max(118, Math.round(vh * 0.23))
    : Math.max(180, vh - 224 - sideH);

  return {
    rear: {
      left: Math.round((vw - rearW) / 2),
      top: isMobile ? 10 : 14,
      width: rearW,
      height: rearH,
    },
    left: {
      left: isMobile ? 10 : 16,
      top: sideTop,
      width: sideW,
      height: sideH,
    },
    right: {
      left: vw - (isMobile ? 10 : 16) - sideW,
      top: sideTop,
      width: sideW,
      height: sideH,
    },
  };
}

interface SimulatorCanvasProps {
  mapId: DifficultyId;
  weather: WeatherType;
  cameraMode: CameraMode;
  mirrorsEnabled: boolean;
  carConfig: CarCustomization;
  paused: boolean;
  tiltSteer?: number;
  onTelemetry: (telemetry: VehicleTelemetry, gamepadActive: boolean, gamepadName: string) => void;
  onTaskEvent: (event: {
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
  }) => void;
  onCycleCamera: () => void;
  onToggleMirrors: () => void;
  bridgeRef: React.MutableRefObject<SimCommandBridge | null>;
}

// Pre-allocated reusable math objects (zero GC in render loop)
const _camTargetPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _carWorldPos = new THREE.Vector3();
const _fwdVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);

const HEADLIGHT_CYCLE: HeadlightMode[] = ['off', 'low', 'high'];

export const SimulatorCanvas: React.FC<SimulatorCanvasProps> = ({
  mapId,
  weather,
  cameraMode,
  mirrorsEnabled,
  carConfig,
  paused,
  tiltSteer = 0,
  onTelemetry,
  onTaskEvent,
  onCycleCamera,
  onToggleMirrors,
  bridgeRef,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const weatherRef = useRef(weather);
  const cameraModeRef = useRef(cameraMode);
  const mirrorsEnabledRef = useRef(mirrorsEnabled);
  const carConfigRef = useRef(carConfig);
  const pausedRef = useRef(paused);
  const mapIdRef = useRef(mapId);
  const tiltSteerRef = useRef(tiltSteer);
  const onTelemetryRef = useRef(onTelemetry);
  const onTaskEventRef = useRef(onTaskEvent);
  const onCycleCameraRef = useRef(onCycleCamera);
  const onToggleMirrorsRef = useRef(onToggleMirrors);

  weatherRef.current = weather;
  cameraModeRef.current = cameraMode;
  mirrorsEnabledRef.current = mirrorsEnabled;
  carConfigRef.current = carConfig;
  pausedRef.current = paused;
  mapIdRef.current = mapId;
  tiltSteerRef.current = tiltSteer;
  onTelemetryRef.current = onTelemetry;
  onTaskEventRef.current = onTaskEvent;
  onCycleCameraRef.current = onCycleCamera;
  onToggleMirrorsRef.current = onToggleMirrors;

  const sceneRefs = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    camera: THREE.PerspectiveCamera;
    mirrorCamRear: THREE.PerspectiveCamera;
    mirrorCamSide: THREE.PerspectiveCamera;
    rearRT: THREE.WebGLRenderTarget;
    leftRT: THREE.WebGLRenderTarget;
    rightRT: THREE.WebGLRenderTarget;
    orthoScene: THREE.Scene;
    orthoCamera: THREE.OrthographicCamera;
    rearQuad: THREE.Mesh;
    leftQuad: THREE.Mesh;
    rightQuad: THREE.Mesh;
    sunLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    world: WorldContext | null;
    carRig: PlayerCarRig | null;
    postProcess: PostProcessingPipeline | null;
    physics: VehiclePhysicsState;
    isSoftwareGl: boolean;
    maxAnisotropy: number;
    garageOrbitAngle: number;
  } | null>(null);

  const keysRef = useRef<Set<string>>(new Set());
  const touchPedalsRef = useRef<{ clutch: number; brake: number; throttle: number }>({
    clutch: 0,
    brake: 0,
    throttle: 0,
  });
  const touchSteerRef = useRef<number>(0);
  const inputRef = useRef<InputState>({
    throttle: 0,
    brake: 0,
    clutch: 0,
    steer: 0,
    handbrake: false,
    accelMode: 'manual',
    gamepadConnected: false,
    gamepadName: '',
  });
  const prevGamepadBtnsRef = useRef<boolean[]>([]);
  const currentTrackSRef = useRef<number>(0);
  const accelHoldTimeRef = useRef<number>(0);
  const lastAccelTapMsRef = useRef<number>(0);
  const justDoubleTappedRef = useRef<boolean>(false);
  const spaceConsumedForUnlockRef = useRef<boolean>(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    const w0 = container.clientWidth;
    const h0 = Math.max(1, container.clientHeight);

    const camera = new THREE.PerspectiveCamera(68, w0 / h0, 0.15, 1400);

    // Mirror Cameras & RenderTargets (horizontally flipped via UV repeat.x = -1)
    const mirrorCamRear = new THREE.PerspectiveCamera(58, 252 / 70, 0.3, 450);
    const mirrorCamSide = new THREE.PerspectiveCamera(50, 162 / 92, 0.3, 350);

    const makeRT = (rw: number, rh: number) => {
      const rt = new THREE.WebGLRenderTarget(rw, rh, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      rt.texture.wrapS = THREE.RepeatWrapping;
      rt.texture.repeat.x = -1;
      rt.texture.offset.x = 1;
      return rt;
    };

    const rearRT = makeRT(320, 90);
    const leftRT = makeRT(200, 114);
    const rightRT = makeRT(200, 114);

    const orthoScene = new THREE.Scene();
    const orthoCamera = new THREE.OrthographicCamera(0, w0, h0, 0, -10, 10);

    const makeMirrorQuad = (rt: THREE.WebGLRenderTarget) => {
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({
        map: rt.texture,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      orthoScene.add(mesh);
      return mesh;
    };

    const rearQuad = makeMirrorQuad(rearRT);
    const leftQuad = makeMirrorQuad(leftRT);
    const rightQuad = makeMirrorQuad(rightRT);

    const positionMirrorQuads = (vw: number, vh: number) => {
      const layout = computeMirrorLayout(vw, vh);
      orthoCamera.left = 0;
      orthoCamera.right = vw;
      orthoCamera.top = vh;
      orthoCamera.bottom = 0;
      orthoCamera.updateProjectionMatrix();

      const applyBox = (
        mesh: THREE.Mesh,
        box: { left: number; top: number; width: number; height: number }
      ) => {
        mesh.scale.set(box.width, box.height, 1);
        mesh.position.set(
          box.left + box.width / 2,
          vh - box.top - box.height / 2,
          0
        );
      };
      applyBox(rearQuad, layout.rear);
      applyBox(leftQuad, layout.left);
      applyBox(rightQuad, layout.right);
    };
    positionMirrorQuads(w0, h0);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x3f6212, 0.85);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 2.0);
    sunLight.position.set(60, 110, 45);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 260;
    const d = 65;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const initialMap = MAP_DEFINITIONS[mapIdRef.current];
    const world = buildWorld(scene, initialMap, maxAnisotropy, isSoftwareGl);
    const startSample = world.samples[0];
    const startYaw = Math.atan2(-startSample.tangent.x, -startSample.tangent.z);
    const physics = createInitialPhysicsState(
      startSample.point.x + startSample.right.x * (world.roadWidth * 0.22),
      startSample.point.y,
      startSample.point.z + startSample.right.z * (world.roadWidth * 0.22),
      startYaw
    );
    physics.wipersOn = false;
    physics.headlightMode = weatherRef.current === 'night' ? 'high' : 'low';
    currentTrackSRef.current = startSample.s;

    const carRig = buildPlayerCar(carConfigRef.current, isSoftwareGl);
    scene.add(carRig.root);
    world.applyWeather(weatherRef.current, scene, sunLight, hemiLight, initialMap);
    world.updateReflections(
      weatherRef.current,
      startSample.point.x,
      startSample.point.y,
      startSample.point.z,
      startSample.tangent.x,
      startSample.tangent.z
    );

    // Post-processing (UnrealBloomPass, speed motion blur, weather color grade, ACES OutputPass) on GPU
    const postProcess = !isSoftwareGl
      ? createPostProcessingPipeline(renderer, scene, camera, w0, h0)
      : null;

    sceneRefs.current = {
      scene,
      renderer,
      camera,
      mirrorCamRear,
      mirrorCamSide,
      rearRT,
      leftRT,
      rightRT,
      orthoScene,
      orthoCamera,
      rearQuad,
      leftQuad,
      rightQuad,
      sunLight,
      hemiLight,
      world,
      carRig,
      postProcess,
      physics,
      isSoftwareGl,
      maxAnisotropy,
      garageOrbitAngle: 0.65,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    bridgeRef.current = {
      shiftTo: (gear) => {
        audioEngine.init();
        const refs = sceneRefs.current;
        if (!refs) return;
        const res = attemptGearShift(
          refs.physics,
          gear,
          inputRef.current.clutch,
          carConfigRef.current
        );
        if (res.shifted || !res.clean) audioEngine.playShiftClunk(res.clean);
      },
      shiftUp: () => {
        audioEngine.init();
        const refs = sceneRefs.current;
        if (!refs) return;
        const res = shiftUp(refs.physics, inputRef.current.clutch, carConfigRef.current);
        if (res.shifted || !res.clean) audioEngine.playShiftClunk(res.clean);
      },
      shiftDown: () => {
        audioEngine.init();
        const refs = sceneRefs.current;
        if (!refs) return;
        const res = shiftDown(refs.physics, inputRef.current.clutch, carConfigRef.current);
        if (res.shifted || !res.clean) audioEngine.playShiftClunk(res.clean);
      },
      ignite: () => {
        audioEngine.init();
        const refs = sceneRefs.current;
        if (!refs) return;
        const action = toggleIgnition(refs.physics, carConfigRef.current);
        if (action === 'started') {
          audioEngine.playStarter();
        } else if (action === 'stopped') {
          audioEngine.playEngineStop();
          audioEngine.playHandbrakeClick(true);
        } else if (action === 'blocked_not_neutral') {
          audioEngine.playShiftClunk(false);
        }
      },
      toggleHandbrake: () => {
        audioEngine.init();
        const refs = sceneRefs.current;
        if (!refs) return;
        const engaged = toggleHandbrakeLock(refs.physics);
        audioEngine.playHandbrakeClick(engaged);
      },
      resetCar: () => {
        const refs = sceneRefs.current;
        if (!refs || !refs.world) return;
        refs.world.resetActors();
        const s0 = refs.world.samples[0];
        const yaw = Math.atan2(-s0.tangent.x, -s0.tangent.z);
        refs.physics = createInitialPhysicsState(
          s0.point.x + s0.right.x * (refs.world.roadWidth * 0.22),
          s0.point.y,
          s0.point.z + s0.right.z * (refs.world.roadWidth * 0.22),
          yaw
        );
        refs.physics.wipersOn = false;
        refs.physics.headlightMode = weatherRef.current === 'night' ? 'high' : 'low';
        currentTrackSRef.current = s0.s;
        accelHoldTimeRef.current = 0;
        lastAccelTapMsRef.current = 0;
        justDoubleTappedRef.current = false;
      },
      cycleHeadlights: () => {
        const refs = sceneRefs.current;
        if (!refs) return;
        const idx = HEADLIGHT_CYCLE.indexOf(refs.physics.headlightMode);
        refs.physics.headlightMode = HEADLIGHT_CYCLE[(idx + 1) % HEADLIGHT_CYCLE.length];
      },
      toggleWipers: () => {
        const refs = sceneRefs.current;
        if (refs) refs.physics.wipersOn = !refs.physics.wipersOn;
      },
      toggleBlinker: (mode) => {
        audioEngine.init();
        const refs = sceneRefs.current;
        if (!refs) return;
        toggleBlinker(refs.physics, mode);
        if (refs.physics.blinker !== 'off') {
          audioEngine.playBlinkerTick(true);
        }
      },
      setTouchPedal: (pedal, value) => {
        audioEngine.init();
        touchPedalsRef.current[pedal] = Math.max(0, Math.min(1, value));
      },
      setTouchSteer: (dir) => {
        audioEngine.init();
        touchSteerRef.current = dir;
      },
      honkHorn: () => {
        audioEngine.init();
        const refs = sceneRefs.current;
        if (!refs || !refs.world) return;
        audioEngine.playPlayerHorn();
        triggerGamepadRumble(0.12, 0.16, 130);
        const yielded = refs.world.triggerPlayerHorn(
          refs.physics.x,
          refs.physics.z,
          refs.physics.heading
        );
        if (yielded > 0) {
          const activeMap = MAP_DEFINITIONS[mapIdRef.current];
          const closest = refs.world.getClosestSample(
            refs.physics.x,
            refs.physics.z,
            Math.hypot(refs.physics.vx, refs.physics.vz)
          );
          onTaskEventRef.current({
            trackS: closest.sample.s,
            speedKmh: Math.round(Math.hypot(refs.physics.vx, refs.physics.vz) * 3.6),
            newOvertakes: 0,
            collided: false,
            currentZone: getZoneAtS(activeMap.zones, closest.sample.s),
            activeFacility: closest.activeFacility,
            upcomingIntersection: closest.upcomingIntersection,
            diversionPrompt: closest.diversionPrompt,
            diversionAlert: `Horn — ${yielded} pedestrian${yielded === 1 ? '' : 's'} stepped aside!`,
            hazardWarning: null,
            impactLabel: null,
            accidentEvent: null,
          });
        }
      },
    };

    const handleResize = () => {
      if (!container || !sceneRefs.current) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      sceneRefs.current.camera.aspect = w / h;
      sceneRefs.current.camera.updateProjectionMatrix();
      sceneRefs.current.renderer.setSize(w, h);
      sceneRefs.current.postProcess?.setSize(
        w,
        h,
        sceneRefs.current.renderer.getPixelRatio()
      );
      positionMirrorQuads(w, h);
    };
    window.addEventListener('resize', handleResize);

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      audioEngine.init();
      const code = e.code;

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }

      if (!e.repeat) {
        const refs = sceneRefs.current;
        if (refs) {
          if (code === 'KeyE') {
            const res = shiftUp(refs.physics, inputRef.current.clutch, carConfigRef.current);
            if (res.shifted || !res.clean) audioEngine.playShiftClunk(res.clean);
          } else if (code === 'KeyQ') {
            const res = shiftDown(refs.physics, inputRef.current.clutch, carConfigRef.current);
            if (res.shifted || !res.clean) audioEngine.playShiftClunk(res.clean);
          } else if (code === 'KeyR') {
            const res = attemptGearShift(
              refs.physics,
              'R',
              inputRef.current.clutch,
              carConfigRef.current
            );
            if (res.shifted || !res.clean) audioEngine.playShiftClunk(res.clean);
          } else if (code === 'KeyN') {
            const res = attemptGearShift(
              refs.physics,
              'N',
              inputRef.current.clutch,
              carConfigRef.current
            );
            if (res.shifted || !res.clean) audioEngine.playShiftClunk(res.clean);
          } else if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].includes(code)) {
            const g = code.replace('Digit', '') as GearValue;
            const res = attemptGearShift(
              refs.physics,
              g,
              inputRef.current.clutch,
              carConfigRef.current
            );
            if (res.shifted || !res.clean) audioEngine.playShiftClunk(res.clean);
          } else if (code === 'KeyV') {
            onCycleCameraRef.current();
          } else if (code === 'KeyM') {
            onToggleMirrorsRef.current();
          } else if (code === 'KeyI') {
            const action = toggleIgnition(refs.physics, carConfigRef.current);
            if (action === 'started') {
              audioEngine.playStarter();
            } else if (action === 'stopped') {
              audioEngine.playEngineStop();
              audioEngine.playHandbrakeClick(true);
            } else if (action === 'blocked_not_neutral') {
              audioEngine.playShiftClunk(false);
            }
          } else if (code === 'Space') {
            const speedMsCur = Math.hypot(refs.physics.vx, refs.physics.vz);
            if (refs.physics.handbrakeLocked) {
              refs.physics.handbrakeLocked = false;
              refs.physics.shiftHint = 'Handbrake Released';
              refs.physics.shiftHintTimer = 1.6;
              spaceConsumedForUnlockRef.current = true;
              audioEngine.playHandbrakeClick(false);
            } else if (speedMsCur < 2.4 || refs.physics.gear === 'N') {
              refs.physics.handbrakeLocked = true;
              refs.physics.speedLimitHold = false;
              refs.physics.speedLimitTargetKmh = null;
              refs.physics.shiftHint = 'Handbrake Engaged (Press Space to Release)';
              refs.physics.shiftHintTimer = 1.8;
              audioEngine.playHandbrakeClick(true);
            }
          } else if (code === 'KeyW' || code === 'ArrowUp') {
            const nowMs = performance.now();
            if (lastAccelTapMsRef.current > 0 && nowMs - lastAccelTapMsRef.current <= 380) {
              lastAccelTapMsRef.current = 0;
              justDoubleTappedRef.current = true;
              if (!refs.physics.engineRunning || refs.physics.stalled) {
                refs.physics.shiftHint = 'Start Engine (I) before maintaining speed limit';
                refs.physics.shiftHintTimer = 2.4;
              } else if (refs.physics.handbrakeLocked) {
                refs.physics.shiftHint = 'Release Handbrake (Space) before Speed Limit Hold';
                refs.physics.shiftHintTimer = 2.4;
              } else if (refs.physics.gear === 'N' || refs.physics.gear === 'R') {
                refs.physics.shiftHint = 'Shift into Gear (1-6) to maintain speed limit';
                refs.physics.shiftHintTimer = 2.4;
              } else if (refs.physics.speedLimitHold) {
                refs.physics.speedLimitHold = false;
                refs.physics.speedLimitTargetKmh = null;
                refs.physics.shiftHint = 'Speed Limit Hold Off';
                refs.physics.shiftHintTimer = 1.8;
                audioEngine.playBlinkerTick(false);
              } else {
                const curZone = getZoneAtS(
                  MAP_DEFINITIONS[mapIdRef.current].zones,
                  currentTrackSRef.current
                );
                const curSpeedKmh = Math.round(
                  Math.hypot(refs.physics.vx, refs.physics.vz) * 3.6
                );
                const limitKmh = curZone ? curZone.speedLimitKmh : Math.max(25, curSpeedKmh);
                refs.physics.speedLimitHold = true;
                refs.physics.speedLimitTargetKmh = limitKmh;
                refs.physics.shiftHint = `Maintaining ${limitKmh} km/h Speed Limit (Brake or Double-Tap W/↑ to Cancel)`;
                refs.physics.shiftHintTimer = 2.8;
                audioEngine.playChime('checkpoint');
              }
            } else {
              lastAccelTapMsRef.current = nowMs;
              justDoubleTappedRef.current = false;
            }
          } else if (code === 'KeyL') {
            const idx = HEADLIGHT_CYCLE.indexOf(refs.physics.headlightMode);
            refs.physics.headlightMode = HEADLIGHT_CYCLE[(idx + 1) % HEADLIGHT_CYCLE.length];
          } else if (code === 'KeyK') {
            refs.physics.wipersOn = !refs.physics.wipersOn;
          } else if (code === 'KeyZ') {
            toggleBlinker(refs.physics, 'left');
            if (refs.physics.blinker !== 'off') audioEngine.playBlinkerTick(true);
          } else if (code === 'KeyX') {
            toggleBlinker(refs.physics, 'right');
            if (refs.physics.blinker !== 'off') audioEngine.playBlinkerTick(true);
          } else if (code === 'KeyB') {
            toggleBlinker(refs.physics, 'hazard');
            if (refs.physics.blinker !== 'off') audioEngine.playBlinkerTick(true);
          } else if (code === 'KeyH') {
            bridgeRef.current?.honkHorn();
          }
        }
      }
      keysRef.current.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      if (e.code === 'Space') {
        spaceConsumedForUnlockRef.current = false;
      }
      if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        if (!keysRef.current.has('KeyW') && !keysRef.current.has('ArrowUp')) {
          accelHoldTimeRef.current = 0;
          justDoubleTappedRef.current = false;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let frameId = 0;
    let lastTime = performance.now();
    let hudAccumulator = 0;
    let taskAccumulator = 0;
    let mirrorFrameCount = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function triggerGamepadRumble(weakMag: number, strongMag: number, durationMs: number) {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (let i = 0; i < pads.length; i++) {
        const gp = pads[i];
        const act = (
          gp as Gamepad & {
            vibrationActuator?: {
              playEffect?: (
                type: string,
                params: {
                  startDelay: number;
                  duration: number;
                  weakMagnitude: number;
                  strongMagnitude: number;
                }
              ) => Promise<string>;
            };
          }
        )?.vibrationActuator;
        if (gp && act?.playEffect) {
          try {
            void act.playEffect('dual-rumble', {
              startDelay: 0,
              duration: durationMs,
              weakMagnitude: Math.max(0, Math.min(1, weakMag)),
              strongMagnitude: Math.max(0, Math.min(1, strongMag)),
            });
          } catch {
            // ignore unsupported controllers
          }
          break;
        }
      }
    }

    const onGamepadConnected = () => {
      audioEngine.init();
    };
    window.addEventListener('gamepadconnected', onGamepadConnected);

    function pollInputs(dt: number) {
      const keys = keysRef.current;
      const touch = touchPedalsRef.current;
      const inp = inputRef.current;
      const refs = sceneRefs.current;

      const accelKeyHeld = keys.has('KeyW') || keys.has('ArrowUp');
      let kThrottle = 0;
      let accelMode: 'manual' | 'rapid' | 'limit_hold' = 'manual';

      if (accelKeyHeld) {
        accelHoldTimeRef.current += dt;
        const holdT = accelHoldTimeRef.current;
        if (justDoubleTappedRef.current && holdT < 0.48) {
          kThrottle = 0;
        } else if (holdT < 0.42) {
          // Gentle initial progressive build-up on tap / brief press
          kThrottle = 0.14 + (holdT / 0.42) * 0.28;
        } else {
          // Long-press triggers rapid acceleration surge!
          if (refs?.physics.speedLimitHold) {
            refs.physics.speedLimitHold = false;
            refs.physics.speedLimitTargetKmh = null;
          }
          const rapidT = Math.min(1, (holdT - 0.42) / 0.34);
          kThrottle = 0.42 + rapidT * 0.58;
          accelMode = 'rapid';
        }
      } else {
        accelHoldTimeRef.current = 0;
      }

      let kBrake = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
      // Full Clutch (Shift / C) = 1.0; Half-Clutch Bite Hold (F) = 0.50!
      let kClutch =
        keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyC')
          ? 1.0
          : keys.has('KeyF')
            ? 0.5
            : 0;

      let kSteer = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) kSteer -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) kSteer += 1;
      if (touchSteerRef.current !== 0) {
        kSteer = touchSteerRef.current;
      } else if (Math.abs(kSteer) < 0.01 && Math.abs(tiltSteerRef.current) > 0.01) {
        kSteer = tiltSteerRef.current;
      }
      let handbrake =
        (keys.has('Space') && !spaceConsumedForUnlockRef.current) ||
        Boolean(refs?.physics.handbrakeLocked);

      let gpConnected = false;
      let gpName = '';
      const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (let i = 0; i < gamepads.length; i++) {
        const gp = gamepads[i];
        if (!gp || !gp.connected) continue;
        gpConnected = true;
        gpName = gp.id;

        if (gp.buttons.some((b) => b.pressed || b.value > 0.1)) {
          audioEngine.init();
        }

        const rawSteer = gp.axes[0] || 0;
        const axisSteer =
          Math.abs(rawSteer) > 0.08
            ? Math.sign(rawSteer) * ((Math.abs(rawSteer) - 0.08) / 0.92)
            : 0;
        if (Math.abs(axisSteer) > 0.01) kSteer = axisSteer;

        const r2Btn = gp.buttons[7]?.value ?? 0;
        const l2Btn = gp.buttons[6]?.value ?? 0;
        const axisGas =
          gp.mapping !== 'standard' && (gp.axes[5] ?? -1) > -0.9 ? (gp.axes[5] + 1) / 2 : 0;
        const axisBrk =
          gp.mapping !== 'standard' && (gp.axes[2] ?? -1) > -0.9 ? (gp.axes[2] + 1) / 2 : 0;
        const r2 = Math.max(r2Btn, axisGas);
        const l2 = Math.max(l2Btn, axisBrk);

        const l1 = gp.buttons[4]?.pressed ? 1 : 0;
        const rStickY = gp.axes[3] ?? 0;
        const analogClutch = rStickY > 0.12 ? Math.min(1, (rStickY - 0.12) / 0.88) : 0;
        const dpadBite = gp.buttons[13]?.pressed ? 0.5 : 0;

        if (r2 > 0.04) {
          kThrottle = Math.max(kThrottle, r2);
          if (r2 > 0.82) accelMode = 'rapid';
        }
        if (l2 > 0.04) kBrake = Math.max(kBrake, l2);
        kClutch = Math.max(kClutch, l1, analogClutch, dpadBite);

        const prev = prevGamepadBtnsRef.current;
        const instantClutch = Math.max(kClutch, inp.clutch);
        if (refs) {
          if (gp.buttons[2]?.pressed && !prev[2]) {
            const speedCur = Math.hypot(refs.physics.vx, refs.physics.vz);
            if (refs.physics.handbrakeLocked || speedCur < 2.4 || refs.physics.gear === 'N') {
              const engaged = toggleHandbrakeLock(refs.physics);
              audioEngine.playHandbrakeClick(engaged);
            }
          }
          if (gp.buttons[2]?.pressed && !refs.physics.handbrakeLocked) {
            handbrake = true;
          }
          if (gp.buttons[1]?.pressed && !prev[1]) {
            const res = shiftUp(refs.physics, instantClutch, carConfigRef.current);
            if (res.shifted || !res.clean) audioEngine.playShiftClunk(res.clean);
          }
          if (gp.buttons[0]?.pressed && !prev[0]) {
            const res = shiftDown(refs.physics, instantClutch, carConfigRef.current);
            if (res.shifted || !res.clean) audioEngine.playShiftClunk(res.clean);
          }
          if (gp.buttons[3]?.pressed && !prev[3]) {
            onCycleCameraRef.current();
          }
          if (gp.buttons[5]?.pressed && !prev[5]) {
            const idx = HEADLIGHT_CYCLE.indexOf(refs.physics.headlightMode);
            refs.physics.headlightMode = HEADLIGHT_CYCLE[(idx + 1) % HEADLIGHT_CYCLE.length];
          }
          if (gp.buttons[8]?.pressed && !prev[8]) {
            onToggleMirrorsRef.current();
          }
          if (gp.buttons[9]?.pressed && !prev[9]) {
            const action = toggleIgnition(refs.physics, carConfigRef.current);
            if (action === 'started') audioEngine.playStarter();
            else if (action === 'stopped') {
              audioEngine.playEngineStop();
              audioEngine.playHandbrakeClick(true);
            } else if (action === 'blocked_not_neutral') {
              audioEngine.playShiftClunk(false);
            }
          }
          if (gp.buttons[10]?.pressed && !prev[10]) {
            bridgeRef.current?.honkHorn();
          }
          if (gp.buttons[11]?.pressed && !prev[11]) {
            refs.physics.wipersOn = !refs.physics.wipersOn;
          }
          if (gp.buttons[12]?.pressed && !prev[12]) {
            toggleBlinker(refs.physics, 'hazard');
            audioEngine.playBlinkerTick(refs.physics.blinker !== 'off');
          }
          if (gp.buttons[14]?.pressed && !prev[14]) {
            toggleBlinker(refs.physics, 'left');
            audioEngine.playBlinkerTick(refs.physics.blinker !== 'off');
          }
          if (gp.buttons[15]?.pressed && !prev[15]) {
            toggleBlinker(refs.physics, 'right');
            audioEngine.playBlinkerTick(refs.physics.blinker !== 'off');
          }
        }
        prevGamepadBtnsRef.current = gp.buttons.map((b) => b.pressed);
        break;
      }

      let targetThrottle = Math.max(kThrottle, touch.throttle);
      let targetBrake = Math.max(kBrake, touch.brake);
      const targetClutch = Math.max(kClutch, touch.clutch);

      if (
        refs?.physics.speedLimitHold &&
        targetBrake < 0.08 &&
        !handbrake &&
        refs.physics.engineRunning &&
        !refs.physics.stalled &&
        refs.physics.gear !== 'N' &&
        refs.physics.gear !== 'R'
      ) {
        const curZone = getZoneAtS(
          MAP_DEFINITIONS[mapIdRef.current].zones,
          currentTrackSRef.current
        );
        const targetKmh = curZone
          ? curZone.speedLimitKmh
          : (refs.physics.speedLimitTargetKmh ?? 50);
        refs.physics.speedLimitTargetKmh = targetKmh;
        const targetMs = targetKmh / 3.6;
        const curMs = Math.hypot(refs.physics.vx, refs.physics.vz);
        const err = targetMs - curMs;

        if (err > 0.12) {
          targetThrottle = Math.max(0.08, Math.min(0.65, err * 0.24));
        } else if (err >= -0.45) {
          targetThrottle = Math.max(0, Math.min(0.24, 0.07 + err * 0.18));
        } else {
          targetThrottle = 0;
          targetBrake = Math.max(targetBrake, Math.min(0.55, (-err - 0.45) * 0.12));
        }
        accelMode = 'limit_hold';

        const spec = CHASSIS_SPECS[carConfigRef.current.chassis];
        if (
          err > 3.8 &&
          refs.physics.rpm > spec.redlineRpm * 0.84 &&
          refs.physics.shiftHintTimer <= 0.15
        ) {
          refs.physics.shiftHint = `Upshift (E) to reach ${targetKmh} km/h limit`;
          refs.physics.shiftHintTimer = 2.0;
        }
      }

      const pedalRate =
        accelMode === 'rapid' ? Math.min(1, 16 * dt) : Math.min(1, 7.5 * dt);
      inp.throttle += (targetThrottle - inp.throttle) * pedalRate;
      inp.brake += (targetBrake - inp.brake) * Math.min(1, 14 * dt);
      const clutchRate =
        targetClutch > inp.clutch ? Math.min(1, 20 * dt) : Math.min(1, 5.5 * dt);
      inp.clutch += (targetClutch - inp.clutch) * clutchRate;
      inp.steer = kSteer;
      inp.handbrake = handbrake;
      inp.accelMode = accelMode;
      inp.gamepadConnected = gpConnected;
      inp.gamepadName = gpName;
    }

    function renderMirrors(
      carRig: PlayerCarRig,
      physics: VehiclePhysicsState,
      sceneObj: THREE.Scene
    ) {
      const refs = sceneRefs.current;
      if (!refs) return;

      const prevShadowAuto = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;

      _fwdVec.set(-Math.sin(physics.heading), 0, -Math.cos(physics.heading));
      _rightVec.set(Math.cos(physics.heading), 0, -Math.sin(physics.heading));

      // 1. Center Rearview Mirror (hide player car so rear view is clear)
      const prevVis = carRig.root.visible;
      carRig.root.visible = false;
      carRig.rearMirrorAnchor.getWorldPosition(_camTargetPos);
      _camLookAt.copy(_camTargetPos).addScaledVector(_fwdVec, -35);
      refs.mirrorCamRear.position.copy(_camTargetPos);
      refs.mirrorCamRear.lookAt(_camLookAt);
      renderer.setRenderTarget(refs.rearRT);
      renderer.render(sceneObj, refs.mirrorCamRear);
      carRig.root.visible = prevVis;

      // 2. Left Side Mirror (angled slightly outward to cover blind spot + lane)
      carRig.leftMirrorAnchor.getWorldPosition(_camTargetPos);
      _camLookAt
        .copy(_camTargetPos)
        .addScaledVector(_fwdVec, -30)
        .addScaledVector(_rightVec, -4.5);
      refs.mirrorCamSide.position.copy(_camTargetPos);
      refs.mirrorCamSide.lookAt(_camLookAt);
      renderer.setRenderTarget(refs.leftRT);
      renderer.render(sceneObj, refs.mirrorCamSide);

      // 3. Right Side Mirror (angled slightly outward to cover right lane)
      carRig.rightMirrorAnchor.getWorldPosition(_camTargetPos);
      _camLookAt
        .copy(_camTargetPos)
        .addScaledVector(_fwdVec, -30)
        .addScaledVector(_rightVec, 4.5);
      refs.mirrorCamSide.position.copy(_camTargetPos);
      refs.mirrorCamSide.lookAt(_camLookAt);
      renderer.setRenderTarget(refs.rightRT);
      renderer.render(sceneObj, refs.mirrorCamSide);

      renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = prevShadowAuto;
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const refs = sceneRefs.current;
      if (refs && refs.world && refs.carRig) {
        const { world, carRig, physics, sunLight } = refs;
        pollInputs(rawDt);

        if (!pausedRef.current && cameraModeRef.current !== 'garage') {
          const subSteps = 2;
          const subDt = rawDt / subSteps;
          let blinkerTransition = false;
          let blinkerNowLit = false;
          let lockHit = false;

          for (let s = 0; s < subSteps; s++) {
            const stepRes = stepVehiclePhysics(
              physics,
              inputRef.current,
              carConfigRef.current,
              weatherRef.current,
              subDt
            );
            if (stepRes.blinkerTransition) {
              blinkerTransition = true;
              blinkerNowLit = stepRes.blinkerNowLit;
            }
            if (stepRes.steeringLockJustHit) {
              lockHit = true;
            }
          }

          if (blinkerTransition) {
            audioEngine.playBlinkerTick(blinkerNowLit);
          }
          if (lockHit) {
            audioEngine.playSteeringLockBump();
            triggerGamepadRumble(0.35, 0.15, 70);
          }

          const closest = world.getClosestSample(physics.x, physics.z);
          currentTrackSRef.current = closest.sample.s;
          physics.y += (closest.sample.point.y - physics.y) * Math.min(1, 16 * rawDt);

          let barrierImpactLabel: string | null = null;
          let barrierCollided = false;

          // Asymmetric lateral containment + real Guardrail Impact shock when slamming edge fast
          if (closest.lateralDist > closest.maxRightOffset) {
            const excess = closest.lateralDist - closest.maxRightOffset;
            physics.x -= closest.sample.right.x * excess;
            physics.z -= closest.sample.right.z * excess;
            const vn =
              physics.vx * closest.sample.right.x + physics.vz * closest.sample.right.z;
            if (vn > 0) {
              if (vn > 2.2) {
                const sev = Math.min(1.0, vn / 14);
                applyCollisionImpact(
                  physics,
                  -closest.sample.right.x * vn * 1.35,
                  -closest.sample.right.z * vn * 1.35,
                  sev,
                  -0.45 * sev,
                  0.78
                );
                audioEngine.playImpact(sev, 'metal');
                triggerGamepadRumble(sev * 0.7, sev, 160);
                barrierCollided = true;
                barrierImpactLabel = 'Guardrail Barrier';
              } else {
                physics.vx -= closest.sample.right.x * vn * 1.25;
                physics.vz -= closest.sample.right.z * vn * 1.25;
              }
            }
          } else if (closest.lateralDist < -closest.maxLeftOffset) {
            const excess = -closest.lateralDist - closest.maxLeftOffset;
            physics.x += closest.sample.right.x * excess;
            physics.z += closest.sample.right.z * excess;
            const vn =
              physics.vx * closest.sample.right.x + physics.vz * closest.sample.right.z;
            if (vn < 0) {
              if (-vn > 2.2) {
                const sev = Math.min(1.0, -vn / 14);
                applyCollisionImpact(
                  physics,
                  -closest.sample.right.x * vn * 1.35,
                  -closest.sample.right.z * vn * 1.35,
                  sev,
                  0.45 * sev,
                  0.78
                );
                audioEngine.playImpact(sev, 'metal');
                triggerGamepadRumble(sev * 0.7, sev, 160);
                barrierCollided = true;
                barrierImpactLabel = 'Guardrail Barrier';
              } else {
                physics.vx -= closest.sample.right.x * vn * 1.25;
                physics.vz -= closest.sample.right.z * vn * 1.25;
              }
            }
          }

          const speedMs = Math.hypot(physics.vx, physics.vz);
          const speedKmh = Math.round(speedMs * 3.6);
          const activeFacility = closest.activeFacility
            ? { ...closest.activeFacility, isStopped: speedKmh <= 5 }
            : null;

          // Refuel at 24H Fuel Stations or recover driver stamina at Rest Areas when stopped
          if (activeFacility?.isStopped) {
            if (activeFacility.kind === 'fuel') {
              physics.fuelPct = Math.min(100, physics.fuelPct + 24 * rawDt);
            } else if (activeFacility.kind === 'rest') {
              physics.restPct = Math.min(100, physics.restPct + 26 * rawDt);
            }
          }

          const trafficRes = world.updateTraffic(
            rawDt,
            physics.x,
            physics.z,
            physics.heading,
            closest.sample.s,
            physics.vx,
            physics.vz,
            closest.onBranchId
          );
          if (trafficRes.collided) {
            applyCollisionImpact(
              physics,
              trafficRes.collisionImpulseX,
              trafficRes.collisionImpulseZ,
              trafficRes.collisionSeverity,
              trafficRes.collisionYawTorque,
              trafficRes.impactSurface === 'cone' ? 0.92 : 0.48
            );
            audioEngine.playImpact(trafficRes.collisionSeverity, trafficRes.impactSurface);
            triggerGamepadRumble(
              trafficRes.collisionSeverity * 0.85,
              trafficRes.collisionSeverity,
              trafficRes.impactSurface === 'cone' ? 90 : 210
            );
          }

          if (
            trafficRes.accidentEvent &&
            (trafficRes.accidentEvent.category === 'pedestrian' ||
              trafficRes.accidentEvent.category === 'cyclist')
          ) {
            audioEngine.playCasualtyAlert(trafficRes.accidentEvent.outcome);
          }

          if (trafficRes.hornEvent) {
            audioEngine.playTrafficHorn(
              trafficRes.hornEvent.volume,
              trafficRes.hornEvent.pitch,
              trafficRes.hornEvent.pattern
            );
            triggerGamepadRumble(0.14, 0.2, trafficRes.hornEvent.pattern === 'long' ? 240 : 120);
          }

          const anyCollided = trafficRes.collided || barrierCollided;
          const impactLabel = trafficRes.impactLabel || barrierImpactLabel;
          const combinedHazardWarning =
            trafficRes.hazardWarning || trafficRes.hornEvent?.message || null;
          const accidentEvent =
            trafficRes.accidentEvent ||
            (barrierCollided && speedKmh >= 18
              ? {
                  category: 'property' as AccidentCategory,
                  outcome: 'minor' as AccidentOutcome,
                  label: 'Guardrail Barrier',
                  speedKmh,
                  marksDeducted: 5,
                }
              : null);

          world.updateWeatherParticles(
            weatherRef.current,
            physics.x,
            physics.y,
            physics.z,
            rawDt
          );
          world.updateReflections(
            weatherRef.current,
            closest.sample.point.x,
            closest.sample.point.y,
            closest.sample.point.z,
            closest.sample.tangent.x,
            closest.sample.tangent.z
          );

          taskAccumulator += rawDt;
          hudAccumulator += rawDt;
          if (
            taskAccumulator >= 0.08 ||
            trafficRes.newOvertakes > 0 ||
            anyCollided ||
            Boolean(accidentEvent) ||
            Boolean(trafficRes.diversionAlert) ||
            Boolean(combinedHazardWarning)
          ) {
            taskAccumulator = 0;
            const activeMap = MAP_DEFINITIONS[mapIdRef.current];
            const currentZone = getZoneAtS(activeMap.zones, closest.sample.s);
            onTaskEventRef.current({
              trackS: closest.sample.s,
              speedKmh,
              newOvertakes: trafficRes.newOvertakes,
              collided: anyCollided,
              currentZone,
              activeFacility,
              upcomingIntersection: closest.upcomingIntersection,
              diversionPrompt: closest.diversionPrompt,
              diversionAlert: trafficRes.diversionAlert,
              hazardWarning: combinedHazardWarning,
              impactLabel,
              accidentEvent,
            });
          }
        } else {
          hudAccumulator += rawDt;
        }

        // Sync 3D Car Rig transforms (including shaky engine strain shudder)
        carRig.root.position.set(physics.x, physics.y, physics.z);
        carRig.root.rotation.set(0, physics.heading, 0);
        carRig.chassisGroup.position.y = physics.shakeY;
        carRig.chassisGroup.rotation.set(
          physics.pitchRad + physics.shakePitch,
          0,
          physics.rollRad + physics.shakeRoll
        );

        carRig.wheelPivots.flSteer.rotation.y = physics.steerAngle;
        carRig.wheelPivots.frSteer.rotation.y = physics.steerAngle;
        carRig.wheelPivots.flSpin.rotation.x = -physics.wheelRotation;
        carRig.wheelPivots.frSpin.rotation.x = -physics.wheelRotation;
        carRig.wheelPivots.rlSpin.rotation.x = -physics.wheelRotation;
        carRig.wheelPivots.rrSpin.rotation.x = -physics.wheelRotation;

        // Multi-turn 3D steering wheel (±540° = ±3π rad) + subtle shake/lock vibration
        const wheelJitter =
          physics.engineShake > 0.1
            ? Math.sin(physics.shakePhase * 1.7) * physics.engineShake * 0.09
            : 0;
        carRig.steeringWheel.rotation.z =
          -physics.steerWheelNorm * Math.PI * 3 + wheelJitter;

        const sweep = physics.wipersOn
          ? (Math.sin(physics.wiperPhase) * 0.5 + 0.5) * 1.15
          : 0;
        carRig.wiperLeft.rotation.z = sweep;
        carRig.wiperRight.rotation.z = sweep;

        // 3-Mode Headlights & Fog Lamps
        const darkEnv =
          weatherRef.current === 'night' ||
          weatherRef.current === 'fog' ||
          weatherRef.current === 'rain';

        if (physics.headlightMode === 'off') {
          carRig.headlightLeft.intensity = 0;
          carRig.headlightRight.intensity = 0;
          carRig.headlightBulbMat.emissiveIntensity = 0.1;
          carRig.fogLightLeft.intensity = 0;
          carRig.fogLightRight.intensity = 0;
          carRig.fogBulbMat.emissiveIntensity = 0.1;
        } else if (physics.headlightMode === 'low') {
          const beamInt = darkEnv ? 52 : 24;
          carRig.headlightLeft.intensity = beamInt;
          carRig.headlightRight.intensity = beamInt;
          carRig.headlightLeft.distance = 95;
          carRig.headlightRight.distance = 95;
          carRig.headlightLeft.target.position.z = -30;
          carRig.headlightRight.target.position.z = -30;
          carRig.headlightBulbMat.emissiveIntensity = 2.4;
          carRig.fogLightLeft.intensity = darkEnv ? 18 : 0;
          carRig.fogLightRight.intensity = darkEnv ? 18 : 0;
          carRig.fogBulbMat.emissiveIntensity = darkEnv ? 1.5 : 0.2;
        } else {
          // High Beams + Full Fog Lamps
          const hiInt = darkEnv ? 95 : 44;
          carRig.headlightLeft.intensity = hiInt;
          carRig.headlightRight.intensity = hiInt;
          carRig.headlightLeft.distance = 170;
          carRig.headlightRight.distance = 170;
          carRig.headlightLeft.target.position.z = -58;
          carRig.headlightRight.target.position.z = -58;
          carRig.headlightBulbMat.emissiveIntensity = 3.8;
          carRig.fogLightLeft.intensity = darkEnv ? 46 : 24;
          carRig.fogLightRight.intensity = darkEnv ? 46 : 24;
          carRig.fogBulbMat.emissiveIntensity = 3.2;
        }

        // Taillights & Turn Signal Blinkers
        carRig.taillightMaterial.emissiveIntensity =
          inputRef.current.brake > 0.05 || inputRef.current.handbrake
            ? 3.4
            : physics.headlightMode !== 'off'
              ? 1.15
              : 0.45;

        const leftActive =
          (physics.blinker === 'left' || physics.blinker === 'hazard') && physics.blinkerLit;
        const rightActive =
          (physics.blinker === 'right' || physics.blinker === 'hazard') && physics.blinkerLit;
        carRig.leftBlinkerMat.emissiveIntensity = leftActive ? 3.8 : 0.1;
        carRig.rightBlinkerMat.emissiveIntensity = rightActive ? 3.8 : 0.1;

        const isCockpit = cameraModeRef.current === 'cockpit';
        carRig.exteriorHideInCockpit.forEach((obj) => {
          obj.visible = !isCockpit;
        });

        sunLight.position.set(physics.x + 55, physics.y + 95, physics.z + 40);
        sunLight.target.position.set(physics.x, physics.y, physics.z);
        sunLight.target.updateMatrixWorld();

        const speedKmh = Math.hypot(physics.vx, physics.vz) * 3.6;
        const hwyFactor = Math.max(0, speedKmh - 70);
        const targetFov = isCockpit
          ? 64 + Math.min(2, speedKmh * 0.02) + Math.min(8, hwyFactor * 0.08)
          : 60 + Math.min(2, speedKmh * 0.02) + Math.min(9, hwyFactor * 0.09);
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, 6 * rawDt);
          camera.updateProjectionMatrix();
        }

        if (cameraModeRef.current === 'cockpit') {
          carRig.cockpitAnchor.getWorldPosition(_camTargetPos);
          camera.position.copy(_camTargetPos);
          const cosH = Math.cos(physics.heading);
          const sinH = Math.sin(physics.heading);
          _fwdVec.set(-sinH, 0, -cosH);
          _camLookAt
            .copy(_camTargetPos)
            .addScaledVector(_fwdVec, 24)
            .addScaledVector(_upVec, -1.18 + (physics.pitchRad + physics.shakePitch) * 6);
          // Shift vanishing point closer to the left-side driver view above the steering wheel
          _camLookAt.x += cosH * 2.0;
          _camLookAt.z -= sinH * 2.0;
          camera.lookAt(_camLookAt);
          camera.rotateZ(-(physics.rollRad + physics.shakeRoll) * 0.65);
        } else if (cameraModeRef.current === 'hood') {
          carRig.hoodAnchor.getWorldPosition(_camTargetPos);
          camera.position.copy(_camTargetPos);
          _fwdVec.set(-Math.sin(physics.heading), 0, -Math.cos(physics.heading));
          _camLookAt.copy(_camTargetPos).addScaledVector(_fwdVec, 24);
          camera.lookAt(_camLookAt);
        } else if (cameraModeRef.current === 'garage') {
          refs.garageOrbitAngle += rawDt * 0.35;
          carRig.root.getWorldPosition(_carWorldPos);
          const radius = 5.4;
          _camTargetPos.set(
            _carWorldPos.x + Math.cos(refs.garageOrbitAngle) * radius,
            _carWorldPos.y + 1.9,
            _carWorldPos.z + Math.sin(refs.garageOrbitAngle) * radius
          );
          camera.position.lerp(_camTargetPos, Math.min(1, 6 * rawDt));
          _camLookAt.set(_carWorldPos.x, _carWorldPos.y + 0.72, _carWorldPos.z);
          camera.lookAt(_camLookAt);
        } else {
          carRig.chaseAnchor.getWorldPosition(_camTargetPos);
          carRig.root.getWorldPosition(_carWorldPos);
          camera.position.lerp(_camTargetPos, Math.min(1, 9.5 * rawDt));
          _fwdVec.set(-Math.sin(physics.heading), 0, -Math.cos(physics.heading));
          _camLookAt
            .copy(_carWorldPos)
            .addScaledVector(_fwdVec, 6)
            .addScaledVector(_upVec, 1.0);
          camera.lookAt(_camLookAt);
        }

        audioEngine.update({
          rpm: physics.rpm,
          redline: extractTelemetry(physics, inputRef.current, carConfigRef.current).redlineRpm,
          throttle: inputRef.current.throttle,
          engineRunning: physics.engineRunning,
          chassis: carConfigRef.current.chassis,
          slip: physics.wheelSlip,
          speedKmh,
          isRaining: weatherRef.current === 'rain',
          engineShake: physics.engineShake,
          strainReason: physics.engineStrainReason,
        });

        if (hudAccumulator >= 0.045) {
          hudAccumulator = 0;
          onTelemetryRef.current(
            extractTelemetry(physics, inputRef.current, carConfigRef.current),
            inputRef.current.gamepadConnected,
            inputRef.current.gamepadName
          );
        }

        const showMirrors =
          mirrorsEnabledRef.current &&
          cameraModeRef.current !== 'garage' &&
          !pausedRef.current;

        if (showMirrors) {
          mirrorFrameCount++;
          if (!isSoftwareGl || mirrorFrameCount % 2 === 1) {
            renderMirrors(carRig, physics, scene);
          }
        }

        renderer.setRenderTarget(null);
        if (refs.postProcess) {
          refs.postProcess.update(weatherRef.current, speedKmh, rawDt);
          refs.postProcess.render();
        } else {
          renderer.render(scene, camera);
        }

        if (showMirrors) {
          const prevAutoClear = renderer.autoClear;
          renderer.autoClear = false;
          renderer.clearDepth();
          renderer.render(refs.orthoScene, refs.orthoCamera);
          renderer.autoClear = prevAutoClear;
        }
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('gamepadconnected', onGamepadConnected);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      rearRT.dispose();
      leftRT.dispose();
      rightRT.dispose();
      sceneRefs.current?.postProcess?.dispose();
      sceneRefs.current?.carRig?.dispose();
      sceneRefs.current?.world?.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      sceneRefs.current = null;
    };
  }, [bridgeRef]);

  // Rebuild Car when visual/chassis customization changes
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    if (refs.carRig) {
      refs.scene.remove(refs.carRig.root);
      refs.carRig.dispose();
    }
    const nextCar = buildPlayerCar(carConfig, refs.isSoftwareGl);
    refs.scene.add(nextCar.root);
    refs.carRig = nextCar;
  }, [
    carConfig.chassis,
    carConfig.paintColor,
    carConfig.stripeColor,
    carConfig.finish,
    carConfig.rimStyle,
    carConfig.spoiler,
  ]);

  // Rebuild World when Map changes
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    if (refs.world) {
      refs.world.dispose();
    }
    const mapDef = MAP_DEFINITIONS[mapId];
    const nextWorld = buildWorld(refs.scene, mapDef, refs.maxAnisotropy, refs.isSoftwareGl);
    refs.world = nextWorld;

    const s0 = nextWorld.samples[0];
    const yaw = Math.atan2(-s0.tangent.x, -s0.tangent.z);
    refs.physics = createInitialPhysicsState(
      s0.point.x + s0.right.x * (nextWorld.roadWidth * 0.22),
      s0.point.y,
      s0.point.z + s0.right.z * (nextWorld.roadWidth * 0.22),
      yaw
    );
    refs.physics.wipersOn = false;
    refs.physics.headlightMode = weather === 'night' ? 'high' : 'low';
    currentTrackSRef.current = s0.s;
    accelHoldTimeRef.current = 0;
    lastAccelTapMsRef.current = 0;
    justDoubleTappedRef.current = false;
    nextWorld.applyWeather(weather, refs.scene, refs.sunLight, refs.hemiLight, mapDef);
    nextWorld.updateReflections(
      weather,
      s0.point.x,
      s0.point.y,
      s0.point.z,
      s0.tangent.x,
      s0.tangent.z
    );
  }, [mapId]);

  // Update Weather dynamically (lights auto-engage for Night, while Rain/Snow/Fog test proper tool use!)
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs || !refs.world) return;
    const mapDef = MAP_DEFINITIONS[mapId];
    refs.world.applyWeather(weather, refs.scene, refs.sunLight, refs.hemiLight, mapDef);
    const closest = refs.world.getClosestSample(refs.physics.x, refs.physics.z);
    refs.world.updateReflections(
      weather,
      closest.sample.point.x,
      closest.sample.point.y,
      closest.sample.point.z,
      closest.sample.tangent.x,
      closest.sample.tangent.z
    );
    if (weather === 'night') {
      refs.physics.headlightMode = 'high';
    }
  }, [weather, mapId]);

  return <div ref={mountRef} className="w-full h-full relative" />;
};

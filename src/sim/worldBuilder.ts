import * as THREE from 'three';
import { WEATHER_PHYSICS } from './constants';
import {
  buildCyclistRig,
  buildPedestrianRig,
  buildTrafficCar,
  CyclistRig,
  PedestrianRig,
  TrafficCarRig,
} from './carBuilder';
import { Reflector } from 'three/addons/objects/Reflector.js';
import {
  createBuildingFacadeTextures,
  createBusBayTexture,
  createConcretePBRTextures,
  createContactShadowTexture,
  createCrosswalkTexture,
  createFacilitySignTexture,
  createForkDiversionSignTexture,
  createGroundPBRTextures,
  createLightPoolTexture,
  createParkingLotTexture,
  createPavementMarkTexture,
  createRoadArrowTexture,
  createRoadPBRTextures,
  createRoadSignTexture,
  createTurnSignTexture,
  createUnderpassShadowTexture,
  createWeatherParticleTexture,
} from './textures';
import {
  AccidentCategory,
  AccidentOutcome,
  ActiveFacilityInfo,
  DiversionSurpriseKind,
  FacilityKind,
  MapDefinition,
  RoadZone,
  TrafficSignalPhase,
  WeatherType,
} from '../types/sim';

export function getZoneAtS(zones: RoadZone[], s: number): RoadZone | null {
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (z.startS <= z.endS) {
      if (s >= z.startS && s <= z.endS) return z;
    } else {
      if (s >= z.startS || s <= z.endS) return z;
    }
  }
  return null;
}

export interface TrackSample {
  s: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
}

export interface TrafficAgent {
  rig: TrafficCarRig;
  s: number;
  laneOffset: number;
  direction: 1 | -1;
  baseSpeedMs: number;
  currentSpeedMs: number;
  worldPos: THREE.Vector3;
  heading: number;
  overtakenByPlayer: boolean;
  wasAheadOfPlayer: boolean;
  variant: 'sedan' | 'suv' | 'van' | 'bus';
  hornPitch: number;
  hornCooldown: number;
  obstructTimer: number;
  overtakeOffset: number;
  isOvertaking: boolean;
}

export interface GateMarker {
  taskId: string;
  s: number;
  type: 'checkpoint' | 'city_zone' | 'stop_zone';
  group: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
  completed: boolean;
}

export interface ClosestSurfaceResult {
  sample: TrackSample;
  lateralDist: number;
  distSq: number;
  maxLeftOffset: number;
  maxRightOffset: number;
  onBranchId: string | null;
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
}

export interface WorldContext {
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  roadWidth: number;
  totalLength: number;
  groundGroup: THREE.Group;
  roadMaterial: THREE.MeshPhysicalMaterial;
  traffic: TrafficAgent[];
  gates: GateMarker[];
  weatherParticles: {
    rainPoints: THREE.Points;
    snowPoints: THREE.Points;
  };
  getClosestSample: (x: number, z: number, speedMs?: number) => ClosestSurfaceResult;
  applyWeather: (
    weather: WeatherType,
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    mapDef: MapDefinition
  ) => void;
  updateWeatherParticles: (
    weather: WeatherType,
    playerX: number,
    playerY: number,
    playerZ: number,
    dt: number
  ) => void;
  updateReflections: (
    weather: WeatherType,
    roadX: number,
    roadY: number,
    roadZ: number,
    tangentX: number,
    tangentZ: number
  ) => void;
  updateTraffic: (
    dt: number,
    playerX: number,
    playerZ: number,
    playerHeading: number,
    playerS: number,
    playerVx: number,
    playerVz: number,
    onBranchId: string | null
  ) => {
    collisionImpulseX: number;
    collisionImpulseZ: number;
    collisionSeverity: number;
    collisionYawTorque: number;
    impactLabel: string | null;
    impactSurface: 'metal' | 'cone' | 'hard' | 'soft';
    collided: boolean;
    newOvertakes: number;
    diversionAlert: string | null;
    hazardWarning: string | null;
    accidentEvent: {
      category: AccidentCategory;
      outcome: AccidentOutcome;
      label: string;
      speedKmh: number;
      marksDeducted: number;
    } | null;
    hornEvent: {
      volume: number;
      pitch: number;
      pattern: 'tap' | 'double' | 'long';
      message: string;
    } | null;
  };
  resetActors: () => void;
  triggerPlayerHorn: (playerX: number, playerZ: number, playerHeading: number) => number;
  dispose: () => void;
}

const SAMPLE_COUNT = 600;

interface WorldCollider {
  x: number;
  z: number;
  radius: number;
  label: string;
  surface: 'metal' | 'cone' | 'hard' | 'soft';
}

export function buildWorld(
  scene: THREE.Scene,
  mapDef: MapDefinition,
  maxAnisotropy: number,
  isSoftwareGl = false
): WorldContext {
  const groundGroup = new THREE.Group();
  scene.add(groundGroup);

  const disposables: { dispose: () => void }[] = [];
  const worldColliders: WorldCollider[] = [];
  const nightSignMats: THREE.MeshStandardMaterial[] = [];
  const lightPoolTex = createLightPoolTexture();
  const underpassShadowTex = createUnderpassShadowTexture();
  disposables.push(lightPoolTex, underpassShadowTex);

  const lightPoolMat = new THREE.MeshBasicMaterial({
    map: lightPoolTex,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const catEyeMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.35,
    roughness: 0.2,
    metalness: 0.4,
  });
  const bldgTrimMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.08,
    roughness: 0.2,
  });
  const busShelterLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfde68a,
    emissiveIntensity: 0.15,
    roughness: 0.25,
  });
  const restLanternMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.12,
    roughness: 0.2,
  });
  disposables.push(lightPoolMat, catEyeMat, bldgTrimMat, busShelterLightMat, restLanternMat);

  // Build closed CatmullRomCurve3 with low tension so straights stay crisp and 90° turns are sharp
  const controlPts = mapDef.waypoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(controlPts, mapDef.isCircuit, 'catmullrom', 0.26);
  const totalLength = curve.getLength();

  const samples: TrackSample[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const s = i / SAMPLE_COUNT;
    const point = curve.getPointAt(s);
    const tangent = curve.getTangentAt(s).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    samples.push({ s, point, tangent, right });
  }

  // Terrain ground plane with paired procedural PBR maps (albedo + roughness + bump)
  const groundPBR = createGroundPBRTextures(maxAnisotropy, mapDef.id);
  disposables.push(groundPBR.map, groundPBR.roughnessMap, groundPBR.bumpMap);
  const groundGeo = new THREE.PlaneGeometry(2400, 2400);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    map: groundPBR.map,
    roughnessMap: groundPBR.roughnessMap,
    bumpMap: groundPBR.bumpMap,
    bumpScale: 0.16,
    roughness: 1.0,
    metalness: 0.02,
  });
  disposables.push(groundGeo, groundMat);
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.y = -0.25;
  groundMesh.receiveShadow = true;
  groundGroup.add(groundMesh);

  // Track planar reflectors for clean GPU disposal and dynamic weather control
  const waterReflectors: Reflector[] = [];

  // Helper to attach a true real-time planar reflector beneath translucent water on GPU
  const addReflectiveWater = (
    w: number,
    h: number,
    posX: number,
    posY: number,
    posZ: number,
    rotY: number,
    surfaceMat: THREE.Material
  ) => {
    const wGeo = new THREE.PlaneGeometry(w, h);
    disposables.push(wGeo);
    if (!isSoftwareGl && w <= 220) {
      const reflGeo = new THREE.PlaneGeometry(w, h);
      const reflector = new Reflector(reflGeo, {
        clipBias: 0.004,
        textureWidth: 512,
        textureHeight: 256,
        color: 0x7aa5c4,
      });
      reflector.rotation.x = -Math.PI / 2;
      reflector.rotation.z = -rotY;
      reflector.position.set(posX, posY - 0.02, posZ);
      groundGroup.add(reflector);
      waterReflectors.push(reflector);
      disposables.push(reflGeo);
      const tint = new THREE.Mesh(wGeo, surfaceMat);
      tint.rotation.x = -Math.PI / 2;
      tint.rotation.z = -rotY;
      tint.position.set(posX, posY, posZ);
      groundGroup.add(tint);
    } else {
      const water = new THREE.Mesh(wGeo, surfaceMat);
      water.rotation.x = -Math.PI / 2;
      water.rotation.z = -rotY;
      water.position.set(posX, posY, posZ);
      groundGroup.add(water);
    }
  };

  // Shared planar reflection plane for glistening wet/night asphalt sheen (GPU only, 1 pass!)
  let wetRoadReflector: Reflector | null = null;
  const wetSheenMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    transparent: true,
    opacity: 0.0,
    roughness: 0.08,
    metalness: 0.85,
    clearcoat: 1.0,
    depthWrite: false,
  });
  disposables.push(wetSheenMat);
  if (!isSoftwareGl) {
    const wetReflGeo = new THREE.PlaneGeometry(mapDef.roadWidth * 0.96, 128);
    wetRoadReflector = new Reflector(wetReflGeo, {
      clipBias: 0.005,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x334155,
    });
    wetRoadReflector.rotation.x = -Math.PI / 2;
    wetRoadReflector.visible = false;
    const rMat = wetRoadReflector.material as THREE.ShaderMaterial;
    rMat.transparent = true;
    rMat.depthWrite = false;
    rMat.polygonOffset = true;
    rMat.polygonOffsetFactor = -2;
    rMat.polygonOffsetUnits = -2;
    // Track local road-corridor UV so reflection feathers softly to zero at road shoulders & ends
    rMat.vertexShader = rMat.vertexShader
      .replace('varying vec4 vUv;', 'varying vec4 vUv;\n\t\tvarying vec2 vRoadUv;')
      .replace(
        'vUv = textureMatrix * vec4( position, 1.0 );',
        'vUv = textureMatrix * vec4( position, 1.0 );\n\t\t\tvRoadUv = uv;'
      );
    rMat.fragmentShader = rMat.fragmentShader
      .replace(
        'varying vec4 vUv;',
        'varying vec4 vUv;\n\t\tvarying vec2 vRoadUv;\n\t\tuniform float uWetOpacity;'
      )
      .replace(
        'gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );',
        'float sideFade = smoothstep(0.0, 0.14, vRoadUv.x) * smoothstep(1.0, 0.86, vRoadUv.x);\n' +
          '\t\t\tfloat lenFade = smoothstep(0.0, 0.16, vRoadUv.y) * smoothstep(1.0, 0.72, vRoadUv.y);\n' +
          '\t\t\tfloat alpha = uWetOpacity * sideFade * lenFade;\n' +
          '\t\t\tvec3 reflCol = mix(color, base.rgb, 0.82);\n' +
          '\t\t\tgl_FragColor = vec4(reflCol, alpha);'
      )
      .replace('#include <tonemapping_fragment>', '')
      .replace('#include <colorspace_fragment>', '');
    rMat.uniforms.uWetOpacity = { value: 0.0 };
    rMat.needsUpdate = true;
    groundGroup.add(wetRoadReflector);
    disposables.push(wetReflGeo);
  }

  // Coastal water plane for Easy map
  if (mapDef.id === 'easy') {
    const waterGeo = new THREE.PlaneGeometry(2200, 2200);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0284c7,
      roughness: 0.14,
      metalness: 0.25,
      clearcoat: 0.9,
      envMapIntensity: 1.25,
    });
    disposables.push(waterGeo, waterMat);
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(520, -0.18, -120);
    groundGroup.add(water);
  }

  // Road Ribbon BufferGeometry
  const roadWidth = mapDef.roadWidth;
  const halfW = roadWidth / 2;
  const shoulderW = halfW + 1.6;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const shoulderPos: number[] = [];
  const shoulderNorm: number[] = [];
  const shoulderUvs: number[] = [];
  const shoulderIdx: number[] = [];

  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const sample = samples[i % SAMPLE_COUNT];
    const p = sample.point;
    const r = sample.right;
    const vCoord = (i / SAMPLE_COUNT) * (totalLength / 14);

    // Asphalt edges
    const leftPt = p.clone().addScaledVector(r, -halfW);
    const rightPt = p.clone().addScaledVector(r, halfW);
    positions.push(leftPt.x, leftPt.y + 0.02, leftPt.z);
    positions.push(rightPt.x, rightPt.y + 0.02, rightPt.z);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, vCoord, 1, vCoord);

    // Gravel/curb shoulder strip beneath road
    const sLeft = p.clone().addScaledVector(r, -shoulderW);
    const sRight = p.clone().addScaledVector(r, shoulderW);
    shoulderPos.push(sLeft.x, sLeft.y - 0.02, sLeft.z);
    shoulderPos.push(sRight.x, sRight.y - 0.02, sRight.z);
    shoulderNorm.push(0, 1, 0, 0, 1, 0);
    shoulderUvs.push(0, vCoord, 1, vCoord);

    if (i < SAMPLE_COUNT) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, b, c, b, d, c);
      shoulderIdx.push(a, b, c, b, d, c);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  // uv1 channel for baked road ambient occlusion & streetlight pool lightMap
  roadGeo.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();

  const roadPBR = createRoadPBRTextures(maxAnisotropy, mapDef.id);
  disposables.push(roadGeo, roadPBR.map, roadPBR.roughnessMap, roadPBR.bumpMap, roadPBR.lightMap);

  const roadMaterial = new THREE.MeshPhysicalMaterial({
    map: roadPBR.map,
    roughnessMap: roadPBR.roughnessMap,
    bumpMap: roadPBR.bumpMap,
    bumpScale: 0.045,
    lightMap: roadPBR.lightMap,
    lightMapIntensity: 0.85,
    roughness: 0.95,
    metalness: 0.06,
    clearcoat: 0.08,
    clearcoatRoughness: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposables.push(roadMaterial);

  const roadMesh = new THREE.Mesh(roadGeo, roadMaterial);
  roadMesh.receiveShadow = true;
  groundGroup.add(roadMesh);

  // Shoulder / Curb ribbon
  const shoulderGeo = new THREE.BufferGeometry();
  shoulderGeo.setAttribute('position', new THREE.Float32BufferAttribute(shoulderPos, 3));
  shoulderGeo.setAttribute('normal', new THREE.Float32BufferAttribute(shoulderNorm, 3));
  shoulderGeo.setAttribute('uv', new THREE.Float32BufferAttribute(shoulderUvs, 2));
  shoulderGeo.setIndex(shoulderIdx);
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: mapDef.id === 'hard' ? 0x94a3b8 : 0x52525b,
    roughness: 0.92,
  });
  disposables.push(shoulderGeo, shoulderMat);
  const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulderMesh.receiveShadow = true;
  groundGroup.add(shoulderMesh);

  // Guardrail posts along road edges (InstancedMesh)
  const postCount = 180;
  const postGeo = new THREE.BoxGeometry(0.16, 0.85, 0.16);
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    metalness: 0.65,
    roughness: 0.4,
  });
  disposables.push(postGeo, postMat);
  const postsInstanced = new THREE.InstancedMesh(postGeo, postMat, postCount * 2);
  const dummy = new THREE.Object3D();
  let pIdx = 0;
  for (let i = 0; i < postCount; i++) {
    const sample = samples[Math.floor((i / postCount) * SAMPLE_COUNT)];
    [-1, 1].forEach((side) => {
      const pos = sample.point
        .clone()
        .addScaledVector(sample.right, side * (halfW + 1.25));
      dummy.position.set(pos.x, pos.y + 0.38, pos.z);
      dummy.rotation.set(0, Math.atan2(sample.tangent.x, sample.tangent.z), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postsInstanced.setMatrixAt(pIdx++, dummy.matrix);
    });
  }
  postsInstanced.instanceMatrix.needsUpdate = true;
  postsInstanced.computeBoundingSphere();
  groundGroup.add(postsInstanced);

  // Roadside Streetlights & Glowing Lamp Heads (for Night & Fog visibility)
  const lampCount = 52;
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.12, 6.4, 8);
  const armGeo = new THREE.BoxGeometry(1.55, 0.1, 0.12);
  const housingGeo = new THREE.BoxGeometry(0.76, 0.14, 0.44);
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x3f3f46,
    metalness: 0.78,
    roughness: 0.36,
  });
  const bulbGeo = new THREE.BoxGeometry(0.62, 0.08, 0.32);
  const streetLampMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.15,
    roughness: 0.2,
  });
  const reflectorGeo = new THREE.BoxGeometry(0.14, 0.12, 0.08);
  const reflectorMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const catEyeGeo = new THREE.BoxGeometry(0.14, 0.04, 0.18);
  const lightPoolGeo = new THREE.PlaneGeometry(14.5, 14.5);
  lightPoolGeo.rotateX(-Math.PI / 2);
  disposables.push(
    poleGeo,
    armGeo,
    housingGeo,
    poleMat,
    bulbGeo,
    streetLampMat,
    reflectorGeo,
    reflectorMat,
    catEyeGeo,
    lightPoolGeo
  );

  // (Streetlights, buildings, trees & rocks are placed after branches, intersections & facilities
  // so every instance can be validated clear of all roadways, crossroads, forks & bays.)

  // 3D Road Sign Boards (City Limits, 25 km/h Zones, Highway Speed Zones & Overhead Gantries)
  const signMetalMat = new THREE.MeshStandardMaterial({
    color: 0xa1a1aa,
    metalness: 0.75,
    roughness: 0.35,
  });
  const signPostGeo = new THREE.CylinderGeometry(0.08, 0.09, 3.8, 8);
  const gantryPillarGeo = new THREE.CylinderGeometry(0.16, 0.2, 6.4, 8);
  const gantryBeamGeo = new THREE.BoxGeometry(roadWidth + 2.4, 0.24, 0.24);
  const mark25Tex = createPavementMarkTexture('25');
  const mark25Geo = new THREE.PlaneGeometry(3.4, 3.4);
  mark25Geo.rotateX(-Math.PI / 2);
  const mark25Mat = new THREE.MeshBasicMaterial({
    map: mark25Tex,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  disposables.push(signMetalMat, signPostGeo, gantryPillarGeo, gantryBeamGeo, mark25Tex, mark25Geo, mark25Mat);

  mapDef.signs.forEach((spec) => {
    const sample = samples[Math.floor(spec.s * SAMPLE_COUNT) % SAMPLE_COUNT];
    const signGroup = new THREE.Group();
    signGroup.position.copy(sample.point);
    signGroup.rotation.y = Math.atan2(-sample.tangent.x, -sample.tangent.z);

    const signTex = createRoadSignTexture(spec, maxAnisotropy);
    const frontMat = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.32,
      metalness: 0.1,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.28,
    });
    nightSignMats.push(frontMat);
    disposables.push(signTex, frontMat);

    const boardMats = [
      signMetalMat,
      signMetalMat,
      signMetalMat,
      signMetalMat,
      frontMat,
      signMetalMat,
    ];

    if (spec.side === 'overhead') {
      [-halfW - 0.8, halfW + 0.8].forEach((px) => {
        const pillar = new THREE.Mesh(gantryPillarGeo, signMetalMat);
        pillar.position.set(px, 3.2, 0);
        signGroup.add(pillar);
        const wp = sample.point.clone().addScaledVector(sample.right, px);
        worldColliders.push({
          x: wp.x,
          z: wp.z,
          radius: 0.45,
          label: 'Highway Gantry Pillar',
          surface: 'metal',
        });
      });
      const truss = new THREE.Mesh(gantryBeamGeo, signMetalMat);
      truss.position.set(0, 6.1, 0);
      signGroup.add(truss);

      const boardGeo = new THREE.BoxGeometry(6.8, 2.9, 0.16);
      disposables.push(boardGeo);
      const board = new THREE.Mesh(boardGeo, boardMats);
      board.position.set(0, 5.9, 0.16);
      signGroup.add(board);
    } else {
      const signX = spec.side === 'left' ? -halfW - 2.1 : halfW + 2.1;
      const isWideBoard = spec.variant === 'city_enter';
      const boardW = isWideBoard ? 3.8 : 2.1;
      const boardH = isWideBoard ? 1.7 : 2.6;

      const post = new THREE.Mesh(signPostGeo, signMetalMat);
      post.position.set(signX, 1.9, 0);
      signGroup.add(post);
      const wp = sample.point.clone().addScaledVector(sample.right, signX);
      worldColliders.push({
        x: wp.x,
        z: wp.z,
        radius: 0.35,
        label: 'Road Sign Post',
        surface: 'metal',
      });

      const boardGeo = new THREE.BoxGeometry(boardW, boardH, 0.12);
      disposables.push(boardGeo);
      const board = new THREE.Mesh(boardGeo, boardMats);
      board.position.set(signX, 3.55, 0.1);
      signGroup.add(board);

      if (spec.variant === 'speed_25') {
        // Painted 25 km/h zone asphalt stencil across lane
        const stencil = new THREE.Mesh(mark25Geo, mark25Mat);
        stencil.position.set(roadWidth * 0.22, 0.04, 0);
        signGroup.add(stencil);
      }
    }

    groundGroup.add(signGroup);
  });

  // Checkpoint Gates, City Zone Gates & Stop Zone Bays
  const gates: GateMarker[] = [];
  mapDef.tasks.forEach((task) => {
    if (
      task.trackS === undefined ||
      (task.type !== 'checkpoint' && task.type !== 'city_zone' && task.type !== 'stop_zone')
    ) {
      return;
    }
    const sample = samples[Math.floor(task.trackS * SAMPLE_COUNT) % SAMPLE_COUNT];
    const gGroup = new THREE.Group();
    gGroup.position.copy(sample.point);
    const yaw = Math.atan2(-sample.tangent.x, -sample.tangent.z);
    gGroup.rotation.y = yaw;

    const colorHex =
      task.type === 'stop_zone'
        ? 0xf59e0b
        : task.type === 'city_zone'
          ? 0x38bdf8
          : 0x10b981;
    const ringMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 1.3,
      roughness: 0.2,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      metalness: 0.7,
      roughness: 0.3,
    });
    disposables.push(ringMat, pillarMat);

    const pillarGeo = new THREE.BoxGeometry(0.45, 5.2, 0.45);
    const beamGeo = new THREE.BoxGeometry(roadWidth + 1.4, 0.55, 0.65);
    disposables.push(pillarGeo, beamGeo);

    [-halfW - 0.5, halfW + 0.5].forEach((px) => {
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.position.set(px, 2.6, 0);
      gGroup.add(p);
      const wp = sample.point.clone().addScaledVector(sample.right, px);
      worldColliders.push({
        x: wp.x,
        z: wp.z,
        radius: 0.45,
        label: 'Gate Pillar',
        surface: 'metal',
      });
    });
    const beam = new THREE.Mesh(beamGeo, ringMat);
    beam.position.set(0, 5.2, 0);
    gGroup.add(beam);

    // Road stop-zone or city-zone painted pad
    if (task.type === 'stop_zone' || task.type === 'city_zone') {
      const padGeo = new THREE.PlaneGeometry(roadWidth * 0.72, 11);
      padGeo.rotateX(-Math.PI / 2);
      const padMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      disposables.push(padGeo, padMat);
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(0, 0.05, 0);
      gGroup.add(pad);
    }

    groundGroup.add(gGroup);
    gates.push({
      taskId: task.id,
      s: task.trackS,
      type: task.type,
      group: gGroup,
      ringMat,
      completed: false,
    });
  });

  // ---------------------------------------------------------------------------
  // BRIDGES (Drivable elevated water/canyon spans with procedural concrete PBR & planar water reflections)
  // ---------------------------------------------------------------------------
  const concretePBR = createConcretePBRTextures(maxAnisotropy);
  const concreteMat = new THREE.MeshStandardMaterial({
    map: concretePBR.map,
    bumpMap: concretePBR.bumpMap,
    bumpScale: 0.06,
    roughnessMap: concretePBR.roughnessMap,
    roughness: 1.0,
    metalness: 0.05,
  });
  const parapetGeo = new THREE.BoxGeometry(0.45, 0.95, 2.2);
  const pierGeo = new THREE.BoxGeometry(1.4, 14, 1.4);
  const riverMat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    roughness: 0.12,
    metalness: 0.22,
    clearcoat: 0.92,
    transparent: !isSoftwareGl,
    opacity: isSoftwareGl ? 1.0 : 0.62,
    envMapIntensity: 1.35,
  });
  disposables.push(
    concretePBR.map,
    concretePBR.bumpMap,
    concretePBR.roughnessMap,
    concreteMat,
    parapetGeo,
    pierGeo,
    riverMat
  );

  (mapDef.bridges || []).forEach((bridge) => {
    const startIdx = Math.floor(bridge.startS * SAMPLE_COUNT);
    const endIdx = Math.floor(bridge.endS * SAMPLE_COUNT);
    for (let i = startIdx; i <= endIdx; i += 2) {
      const smp = samples[(i + SAMPLE_COUNT) % SAMPLE_COUNT];
      const yaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
      [-halfW - 0.35, halfW + 0.35].forEach((sideX) => {
        const wall = new THREE.Mesh(parapetGeo, concreteMat);
        wall.position.copy(smp.point).addScaledVector(smp.right, sideX);
        wall.position.y += 0.45;
        wall.rotation.y = yaw;
        groundGroup.add(wall);
      });
      if ((i - startIdx) % 8 === 0) {
        [-halfW + 1.2, halfW - 1.2].forEach((px) => {
          const pier = new THREE.Mesh(pierGeo, concreteMat);
          pier.position.copy(smp.point).addScaledVector(smp.right, px);
          pier.position.y -= 7.1;
          pier.rotation.y = yaw;
          groundGroup.add(pier);
        });
      }
    }
    if (bridge.overWater) {
      const midIdx = Math.floor(((bridge.startS + bridge.endS) * 0.5) * SAMPLE_COUNT) % SAMPLE_COUNT;
      const midSmp = samples[midIdx];
      addReflectiveWater(
        160,
        56,
        midSmp.point.x,
        midSmp.point.y - 2.4,
        midSmp.point.z,
        Math.atan2(-midSmp.tangent.x, -midSmp.tangent.z),
        riverMat
      );
    }
  });

  // ---------------------------------------------------------------------------
  // OVERHEAD FLYOVERS / BRIDGES (Spanning above the road with animated overhead traffic)
  // ---------------------------------------------------------------------------
  const trafficShadowTex = createContactShadowTexture();
  disposables.push(trafficShadowTex);

  interface OverheadVehicle {
    rig: TrafficCarRig;
    group: THREE.Group;
    phase: number;
    speed: number;
    spanHalfLen: number;
    yOffset: number;
  }
  const overheadVehicles: OverheadVehicle[] = [];

  (mapDef.overpasses || []).forEach((ov, ovIdx) => {
    const smp = samples[Math.floor(ov.s * SAMPLE_COUNT) % SAMPLE_COUNT];
    const ovGroup = new THREE.Group();
    ovGroup.position.copy(smp.point);
    ovGroup.rotation.y = Math.atan2(-smp.tangent.x, -smp.tangent.z);

    const spanHalfLen = halfW + 26;
    const deckGeo = new THREE.BoxGeometry(spanHalfLen * 2, 0.75, 9.6);
    const railGeo = new THREE.BoxGeometry(spanHalfLen * 2, 0.9, 0.3);
    const legGeo = new THREE.BoxGeometry(1.5, ov.clearanceMeters + 0.5, 2.2);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.75 });
    disposables.push(deckGeo, railGeo, legGeo, deckMat);

    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(0, ov.clearanceMeters, 0);
    ovGroup.add(deck);

    // Baked ambient occlusion underpass shadow apron cast onto the road beneath flyover
    const underAoGeo = new THREE.PlaneGeometry(roadWidth + 4.5, 16);
    underAoGeo.rotateX(-Math.PI / 2);
    const underAoMat = new THREE.MeshBasicMaterial({
      map: underpassShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const underAo = new THREE.Mesh(underAoGeo, underAoMat);
    underAo.position.set(0, 0.045, 0);
    ovGroup.add(underAo);
    disposables.push(underAoGeo, underAoMat);

    [-4.65, 4.65].forEach((rz) => {
      const rail = new THREE.Mesh(railGeo, concreteMat);
      rail.position.set(0, ov.clearanceMeters + 0.75, rz);
      ovGroup.add(rail);
    });

    [-halfW - 3.6, halfW + 3.6].forEach((lx) => {
      const leg = new THREE.Mesh(legGeo, concreteMat);
      leg.position.set(lx, ov.clearanceMeters * 0.5 - 0.2, 0);
      ovGroup.add(leg);
      const wp = smp.point.clone().addScaledVector(smp.right, lx);
      worldColliders.push({
        x: wp.x,
        z: wp.z,
        radius: 1.15,
        label: 'Overpass Concrete Pier',
        surface: 'hard',
      });
    });

    // Overhead animated traffic car/bus driving across the flyover
    const vRig = buildTrafficCar(
      ovIdx % 2 === 0 ? 'bus' : 'suv',
      ovIdx % 2 === 0 ? '#eab308' : '#38bdf8',
      trafficShadowTex
    );
    vRig.root.rotation.y = -Math.PI / 2;
    vRig.root.position.set(-spanHalfLen + 4, ov.clearanceMeters + 0.38, -2.0);
    ovGroup.add(vRig.root);

    overheadVehicles.push({
      rig: vRig,
      group: ovGroup,
      phase: ovIdx * 11,
      speed: 14 + ovIdx * 2,
      spanHalfLen,
      yOffset: ov.clearanceMeters + 0.38,
    });

    groundGroup.add(ovGroup);
  });

  // ---------------------------------------------------------------------------
  // DRIVABLE DIVERSION BRANCHES (Driver-chosen forks with unknown hazards ahead)
  // ---------------------------------------------------------------------------
  const BRANCH_SAMPLES = 90;
  const BRANCH_WIDTH = 10.5;
  interface BranchRuntime {
    id: string;
    name: string;
    startS: number;
    endS: number;
    samples: TrackSample[];
    width: number;
    side: 'left' | 'right';
    leftLabel: string;
    rightLabel: string;
    rolledHazard: DiversionSurpriseKind | null;
    playerVisitedFork: boolean;
    mainChosenRolled: boolean;
    conesGroup: THREE.Group;
    bridgeWorkActive: boolean;
    knockables: {
      mesh: THREE.Object3D;
      basePos: THREE.Vector3;
      baseYaw: number;
      isBarrier: boolean;
      radius: number;
      hit: boolean;
      vx: number;
      vy: number;
      vz: number;
      rotVelX: number;
      rotVelZ: number;
    }[];
    cyclists: {
      rig: CyclistRig;
      sNorm: number;
      laneOffset: number;
      speedMs: number;
      phase: number;
      crash: {
        hitState: 'none' | AccidentOutcome;
        hitAge: number;
        vx: number;
        vy: number;
        vz: number;
        baseY: number;
        pos: THREE.Vector3;
      };
    }[];
    pedestrians: {
      rig: PedestrianRig;
      xOff: number;
      dir: 1 | -1;
      phase: number;
      yieldTimer: number;
      anchor: TrackSample;
      crash: {
        hitState: 'none' | AccidentOutcome;
        hitAge: number;
        vx: number;
        vy: number;
        vz: number;
        baseY: number;
        pos: THREE.Vector3;
      };
    }[];
    crossVan: {
      rig: TrafficCarRig;
      offset: number;
      dir: 1 | -1;
      anchor: TrackSample;
    } | null;
  }

  const branchRuntimes: BranchRuntime[] = [];
  const coneGeo = new THREE.ConeGeometry(0.28, 0.72, 10);
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.4,
    roughness: 0.5,
  });
  const barrierMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 });
  const barrierGeo = new THREE.BoxGeometry(2.6, 0.7, 0.28);
  disposables.push(coneGeo, coneMat, barrierMat, barrierGeo);

  (mapDef.diversions || []).forEach((div, divIdx) => {
    const startIdx = Math.floor(div.startS * SAMPLE_COUNT) % SAMPLE_COUNT;
    const endIdx = Math.floor(div.endS * SAMPLE_COUNT) % SAMPLE_COUNT;
    const spanIndices =
      endIdx >= startIdx ? endIdx - startIdx : SAMPLE_COUNT - startIdx + endIdx;

    const sideSign = div.branchSide === 'left' ? -1 : 1;
    const ctrlPts: THREE.Vector3[] = [];
    const stepFracs = [0, 0.14, 0.34, 0.52, 0.7, 0.88, 1.0];
    stepFracs.forEach((f) => {
      const idx = (startIdx + Math.round(f * spanIndices)) % SAMPLE_COUNT;
      const smp = samples[idx];
      const latEnvelope = Math.sin(f * Math.PI);
      const liftY = div.hasBridge ? Math.sin(f * Math.PI) * 1.8 : 0;
      const pt = smp.point
        .clone()
        .addScaledVector(smp.right, sideSign * div.lateralOffset * latEnvelope);
      pt.y += liftY;
      ctrlPts.push(pt);
    });

    const bCurve = new THREE.CatmullRomCurve3(ctrlPts, false, 'catmullrom', 0.45);
    const bLen = bCurve.getLength();
    const bSamples: TrackSample[] = [];
    for (let i = 0; i < BRANCH_SAMPLES; i++) {
      const t = i / (BRANCH_SAMPLES - 1);
      const pt = bCurve.getPointAt(t);
      const tan = bCurve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(tan, up).normalize();
      // Map normalized s linearly to main track s progression
      const mappedS = (div.startS + t * ((div.endS - div.startS + 1) % 1)) % 1;
      bSamples.push({ s: mappedS, point: pt, tangent: tan, right });
    }

    // Build branch asphalt ribbon
    const bHalfW = BRANCH_WIDTH / 2;
    const bPos: number[] = [];
    const bNorm: number[] = [];
    const bUv: number[] = [];
    const bIdx: number[] = [];
    for (let i = 0; i < BRANCH_SAMPLES; i++) {
      const s = bSamples[i];
      const vCoord = (i / BRANCH_SAMPLES) * (bLen / 14);
      const l = s.point.clone().addScaledVector(s.right, -bHalfW);
      const r = s.point.clone().addScaledVector(s.right, bHalfW);
      bPos.push(l.x, l.y + 0.03, l.z, r.x, r.y + 0.03, r.z);
      bNorm.push(0, 1, 0, 0, 1, 0);
      bUv.push(0, vCoord, 1, vCoord);
      if (i < BRANCH_SAMPLES - 1) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        bIdx.push(a, b, c, b, d, c);
      }
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    bGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bNorm, 3));
    bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
    bGeo.setIndex(bIdx);
    bGeo.computeVertexNormals();
    disposables.push(bGeo);
    const bMesh = new THREE.Mesh(bGeo, roadMaterial);
    bMesh.receiveShadow = true;
    groundGroup.add(bMesh);

    if (div.hasBridge) {
      const bMid = bSamples[Math.floor(BRANCH_SAMPLES * 0.5)];
      addReflectiveWater(
        110,
        42,
        bMid.point.x,
        bMid.point.y - 2.2,
        bMid.point.z,
        Math.atan2(-bMid.tangent.x, -bMid.tangent.z),
        riverMat
      );

      for (let i = 20; i <= 70; i += 4) {
        const bs = bSamples[i];
        const yaw = Math.atan2(-bs.tangent.x, -bs.tangent.z);
        [-bHalfW - 0.3, bHalfW + 0.3].forEach((sx) => {
          const rail = new THREE.Mesh(parapetGeo, concreteMat);
          rail.position.copy(bs.point).addScaledVector(bs.right, sx);
          rail.position.y += 0.45;
          rail.rotation.y = yaw;
          groundGroup.add(rail);
        });
      }
    }

    // Overhead Decision Sign Board just ahead of split
    const forkSmp = samples[(startIdx - 8 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const forkSignGroup = new THREE.Group();
    forkSignGroup.position.copy(forkSmp.point);
    forkSignGroup.rotation.y = Math.atan2(-forkSmp.tangent.x, -forkSmp.tangent.z);
    const forkTex = createForkDiversionSignTexture(
      div.leftChoiceLabel,
      div.rightChoiceLabel,
      maxAnisotropy
    );
    const forkFrontMat = new THREE.MeshStandardMaterial({
      map: forkTex,
      roughness: 0.3,
      emissive: 0xffffff,
      emissiveMap: forkTex,
      emissiveIntensity: 0.32,
    });
    const forkBoardGeo = new THREE.BoxGeometry(7.2, 3.0, 0.16);
    disposables.push(forkTex, forkFrontMat, forkBoardGeo);
    [-halfW - 0.8, halfW + 0.8].forEach((px) => {
      const pillar = new THREE.Mesh(gantryPillarGeo, signMetalMat);
      pillar.position.set(px, 3.2, 0);
      forkSignGroup.add(pillar);
    });
    const truss = new THREE.Mesh(gantryBeamGeo, signMetalMat);
    truss.position.set(0, 6.1, 0);
    forkSignGroup.add(truss);
    const fBoard = new THREE.Mesh(forkBoardGeo, [
      signMetalMat,
      signMetalMat,
      signMetalMat,
      signMetalMat,
      forkFrontMat,
      signMetalMat,
    ]);
    fBoard.position.set(0, 5.9, 0.16);
    forkSignGroup.add(fBoard);
    groundGroup.add(forkSignGroup);

    // Pre-build Knockable Surprise Cones & Barriers (launch/tumble on impact!)
    const conesGroup = new THREE.Group();
    conesGroup.visible = false;
    const knockables: BranchRuntime['knockables'] = [];
    for (let c = 0; c < 6; c++) {
      const cs = bSamples[38 + c * 3];
      const lat = c % 2 === 0 ? 1.8 : 2.8;
      const cone = new THREE.Mesh(coneGeo, coneMat);
      const cp = cs.point.clone().addScaledVector(cs.right, lat);
      const basePos = new THREE.Vector3(cp.x, cp.y + 0.36, cp.z);
      cone.position.copy(basePos);
      conesGroup.add(cone);
      knockables.push({
        mesh: cone,
        basePos: basePos.clone(),
        baseYaw: 0,
        isBarrier: false,
        radius: 0.45,
        hit: false,
        vx: 0,
        vy: 0,
        vz: 0,
        rotVelX: 0,
        rotVelZ: 0,
      });

      if (c === 2 || c === 4) {
        const barYaw = Math.atan2(-cs.tangent.x, -cs.tangent.z);
        const bar = new THREE.Mesh(barrierGeo, barrierMat);
        const barBase = new THREE.Vector3(cp.x, cp.y + 0.38, cp.z);
        bar.position.copy(barBase);
        bar.rotation.y = barYaw;
        conesGroup.add(bar);
        knockables.push({
          mesh: bar,
          basePos: barBase.clone(),
          baseYaw: barYaw,
          isBarrier: true,
          radius: 1.25,
          hit: false,
          vx: 0,
          vy: 0,
          vz: 0,
          rotVelX: 0,
          rotVelZ: 0,
        });
      }
    }
    groundGroup.add(conesGroup);

    const bCyclists: BranchRuntime['cyclists'] = [];
    const bikeColors = ['#ef4444', '#10b981', '#f59e0b'];
    for (let c = 0; c < 3; c++) {
      const rig = buildCyclistRig(bikeColors[c]);
      rig.root.visible = false;
      groundGroup.add(rig.root);
      bCyclists.push({
        rig,
        sNorm: 0.35 + c * 0.11,
        laneOffset: -2.2 + c * 2.1,
        speedMs: 5.5 + c * 0.7,
        phase: c * 1.4,
        crash: {
          hitState: 'none',
          hitAge: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          baseY: 0,
          pos: new THREE.Vector3(),
        },
      });
    }

    const bPeds: BranchRuntime['pedestrians'] = [];
    const pedColors = ['#38bdf8', '#f43f5e', '#facc15'];
    const midSmp = bSamples[Math.floor(BRANCH_SAMPLES * 0.56)];
    for (let p = 0; p < 3; p++) {
      const rig = buildPedestrianRig(pedColors[p]);
      rig.root.visible = false;
      groundGroup.add(rig.root);
      bPeds.push({
        rig,
        xOff: -3.5 + p * 3.2,
        dir: p % 2 === 0 ? 1 : -1,
        phase: p * 1.3,
        yieldTimer: 0,
        anchor: midSmp,
        crash: {
          hitState: 'none',
          hitAge: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          baseY: 0,
          pos: new THREE.Vector3(),
        },
      });
    }

    const crossSmp = bSamples[Math.floor(BRANCH_SAMPLES * 0.62)];
    const crossVanRig = buildTrafficCar('van', '#f97316', trafficShadowTex);
    crossVanRig.root.visible = false;
    groundGroup.add(crossVanRig.root);

    branchRuntimes.push({
      id: div.id,
      name: div.name,
      startS: div.startS,
      endS: div.endS,
      samples: bSamples,
      width: BRANCH_WIDTH,
      side: div.branchSide,
      leftLabel: div.leftChoiceLabel,
      rightLabel: div.rightChoiceLabel,
      rolledHazard: null,
      playerVisitedFork: false,
      mainChosenRolled: false,
      conesGroup,
      bridgeWorkActive: false,
      knockables,
      cyclists: bCyclists,
      pedestrians: bPeds,
      crossVan: {
        rig: crossVanRig,
        offset: -18 + divIdx * 2,
        dir: 1,
        anchor: crossSmp,
      },
    });
  });

  // ---------------------------------------------------------------------------
  // 4-WAY INTERSECTIONS WITH CROSSROADS, CROSSWALKS & ANIMATED TRAFFIC LIGHTS
  // ---------------------------------------------------------------------------
  const crosswalkTex = createCrosswalkTexture();
  const crosswalkMat = new THREE.MeshBasicMaterial({
    map: crosswalkTex,
    transparent: true,
    depthWrite: false,
  });
  const crossRoadMat = new THREE.MeshStandardMaterial({ color: 0x22262d, roughness: 0.8 });
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.5 });
  disposables.push(crosswalkTex, crosswalkMat, crossRoadMat, housingMat);

  interface IntersectionRuntime {
    id: string;
    name: string;
    s: number;
    sample: TrackSample;
    hasLights: boolean;
    turnDirection?: 'straight' | 'left' | 'right';
    turnLabel?: string;
    cycleTimer: number;
    phase: TrafficSignalPhase;
    mainRedMat: THREE.MeshStandardMaterial;
    mainAmberMat: THREE.MeshStandardMaterial;
    mainGreenMat: THREE.MeshStandardMaterial;
    crossCars: {
      rig: TrafficCarRig;
      lateralPos: number;
      dir: 1 | -1;
      speedMs: number;
    }[];
    crossPeds: {
      rig: PedestrianRig;
      lateralPos: number;
      zOff: number;
      dir: 1 | -1;
      phase: number;
      yieldTimer: number;
      crash: {
        hitState: 'none' | AccidentOutcome;
        hitAge: number;
        vx: number;
        vy: number;
        vz: number;
        baseY: number;
        pos: THREE.Vector3;
      };
    }[];
  }

  const intersectionRuntimes: IntersectionRuntime[] = [];

  (mapDef.intersections || []).forEach((inter, idx) => {
    const smp = samples[Math.floor(inter.s * SAMPLE_COUNT) % SAMPLE_COUNT];
    const iGroup = new THREE.Group();
    iGroup.position.copy(smp.point);
    iGroup.rotation.y = Math.atan2(-smp.tangent.x, -smp.tangent.z);

    // Perpendicular cross-road ribbon
    const crossGeo = new THREE.PlaneGeometry(86, 11.5);
    crossGeo.rotateX(-Math.PI / 2);
    disposables.push(crossGeo);
    const crossDeck = new THREE.Mesh(crossGeo, crossRoadMat);
    crossDeck.position.y = 0.015;
    crossDeck.receiveShadow = true;
    iGroup.add(crossDeck);

    // Pedestrian Zebra Crosswalks ahead & behind junction center
    if (inter.hasCrosswalk) {
      const cwGeo = new THREE.PlaneGeometry(roadWidth * 0.92, 3.2);
      cwGeo.rotateX(-Math.PI / 2);
      disposables.push(cwGeo);
      [-7.4, 7.4].forEach((cz) => {
        const cw = new THREE.Mesh(cwGeo, crosswalkMat);
        cw.position.set(0, 0.036, cz);
        iGroup.add(cw);
      });
    }

    // 4-Way Traffic Signal Mast Arm
    const mainRedMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xef4444,
      emissiveIntensity: 0.15,
    });
    const mainAmberMat = new THREE.MeshStandardMaterial({
      color: 0x78350f,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.15,
    });
    const mainGreenMat = new THREE.MeshStandardMaterial({
      color: 0x14532d,
      emissive: 0x22c55e,
      emissiveIntensity: 2.8,
    });
    disposables.push(mainRedMat, mainAmberMat, mainGreenMat);

    if (inter.hasTrafficLights) {
      const mastPoleGeo = new THREE.CylinderGeometry(0.14, 0.18, 6.0, 8);
      const armGeo = new THREE.BoxGeometry(halfW + 3.2, 0.18, 0.18);
      const headGeo = new THREE.BoxGeometry(0.45, 1.35, 0.35);
      const bulbGeo = new THREE.SphereGeometry(0.14, 10, 10);
      disposables.push(mastPoleGeo, armGeo, headGeo, bulbGeo);

      const pole = new THREE.Mesh(mastPoleGeo, signMetalMat);
      pole.position.set(halfW + 1.5, 3.0, -7.2);
      const arm = new THREE.Mesh(armGeo, signMetalMat);
      arm.position.set((halfW + 1.5) * 0.45, 5.7, -7.2);
      iGroup.add(pole, arm);
      const poleWp = smp.point
        .clone()
        .addScaledVector(smp.right, halfW + 1.5)
        .addScaledVector(smp.tangent, 7.2);
      worldColliders.push({
        x: poleWp.x,
        z: poleWp.z,
        radius: 0.45,
        label: 'Traffic Signal Pole',
        surface: 'metal',
      });

      const head = new THREE.Mesh(headGeo, housingMat);
      head.position.set(1.6, 5.3, -7.0);
      iGroup.add(head);

      const rBulb = new THREE.Mesh(bulbGeo, mainRedMat);
      rBulb.position.set(1.6, 5.72, -6.82);
      const aBulb = new THREE.Mesh(bulbGeo, mainAmberMat);
      aBulb.position.set(1.6, 5.3, -6.82);
      const gBulb = new THREE.Mesh(bulbGeo, mainGreenMat);
      gBulb.position.set(1.6, 4.88, -6.82);
      iGroup.add(rBulb, aBulb, gBulb);
    }

    groundGroup.add(iGroup);

    // Perpendicular Cross-Road Vehicles (Cars & City Bus)
    const crossCars: IntersectionRuntime['crossCars'] = [];
    for (let c = 0; c < 2; c++) {
      const vType = c === 0 ? 'bus' : 'sedan';
      const rig = buildTrafficCar(vType, c === 0 ? '#eab308' : '#2563eb', trafficShadowTex);
      groundGroup.add(rig.root);
      crossCars.push({
        rig,
        lateralPos: c === 0 ? -24 : 26,
        dir: c === 0 ? 1 : -1,
        speedMs: 11.5,
      });
    }

    // Crosswalk Pedestrians
    const crossPeds: IntersectionRuntime['crossPeds'] = [];
    if (inter.hasCrosswalk) {
      const shirts = ['#f43f5e', '#38bdf8'];
      for (let p = 0; p < 2; p++) {
        const rig = buildPedestrianRig(shirts[p]);
        groundGroup.add(rig.root);
        crossPeds.push({
          rig,
          lateralPos: p === 0 ? -halfW + 1 : halfW - 1,
          zOff: p === 0 ? 7.4 : -7.4,
          dir: p === 0 ? 1 : -1,
          phase: p * 1.9,
          yieldTimer: 0,
          crash: {
            hitState: 'none',
            hitAge: 0,
            vx: 0,
            vy: 0,
            vz: 0,
            baseY: 0,
            pos: new THREE.Vector3(),
          },
        });
      }
    }

    intersectionRuntimes.push({
      id: inter.id,
      name: inter.name,
      s: inter.s,
      sample: smp,
      hasLights: inter.hasTrafficLights,
      turnDirection: inter.turnDirection,
      turnLabel: inter.turnLabel,
      cycleTimer: (idx * 5.2) % 19,
      phase: 'main_green',
      mainRedMat,
      mainAmberMat,
      mainGreenMat,
      crossCars,
      crossPeds,
    });
  });

  // ---------------------------------------------------------------------------
  // PAINTED DIRECTIONAL ROAD ARROWS & ROADSIDE TURN SIGNBOARDS
  // ---------------------------------------------------------------------------
  const straightArrowTex = createRoadArrowTexture('straight', maxAnisotropy);
  const leftArrowTex = createRoadArrowTexture('left', maxAnisotropy);
  const rightArrowTex = createRoadArrowTexture('right', maxAnisotropy);

  const straightArrowMat = new THREE.MeshBasicMaterial({
    map: straightArrowTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const leftArrowMat = new THREE.MeshBasicMaterial({
    map: leftArrowTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const rightArrowMat = new THREE.MeshBasicMaterial({
    map: rightArrowTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const laneArrowGeo = new THREE.PlaneGeometry(3.2, 6.2);
  laneArrowGeo.rotateX(-Math.PI / 2);
  const turnArrowGeo = new THREE.PlaneGeometry(4.2, 7.6);
  turnArrowGeo.rotateX(-Math.PI / 2);
  const turnSignBoardGeo = new THREE.BoxGeometry(3.6, 1.8, 0.14);
  disposables.push(
    straightArrowTex,
    leftArrowTex,
    rightArrowTex,
    straightArrowMat,
    leftArrowMat,
    rightArrowMat,
    laneArrowGeo,
    turnArrowGeo,
    turnSignBoardGeo
  );

  const laneCenterOffset = roadWidth * 0.22;

  // Regular straight guidance arrows along the player's lane (~every 46m),
  // skipping approach windows right before turning intersections so arrows never conflict.
  const arrowSpacingM = 46;
  const arrowCount = Math.max(12, Math.floor(totalLength / arrowSpacingM));
  for (let i = 0; i < arrowCount; i++) {
    const sPos = (i + 0.35) / arrowCount;
    let skipNearTurn = false;
    for (let k = 0; k < intersectionRuntimes.length; k++) {
      const inter = intersectionRuntimes[k];
      if (!inter.turnDirection || inter.turnDirection === 'straight') continue;
      const distBefore = ((inter.s - sPos + 1) % 1) * totalLength;
      if (distBefore >= 0 && distBefore < 46) {
        skipNearTurn = true;
        break;
      }
      const distAfter = ((sPos - inter.s + 1) % 1) * totalLength;
      if (distAfter >= 0 && distAfter < 10) {
        skipNearTurn = true;
        break;
      }
    }
    if (skipNearTurn) continue;

    const smp = samples[Math.floor(sPos * SAMPLE_COUNT) % SAMPLE_COUNT];
    const arrowMesh = new THREE.Mesh(laneArrowGeo, straightArrowMat);
    arrowMesh.position
      .copy(smp.point)
      .addScaledVector(smp.right, laneCenterOffset);
    arrowMesh.position.y += 0.045;
    arrowMesh.rotation.y = Math.atan2(-smp.tangent.x, -smp.tangent.z);
    groundGroup.add(arrowMesh);
  }

  // Curved yellow Turn-Left / Turn-Right approach arrows + exit arrow + Turn Signboard
  intersectionRuntimes.forEach((inter) => {
    if (!inter.turnDirection || inter.turnDirection === 'straight') return;
    const isLeft = inter.turnDirection === 'left';
    const turnMat = isLeft ? leftArrowMat : rightArrowMat;

    [42, 26, 12].forEach((metersBefore) => {
      const sBefore = (inter.s - metersBefore / totalLength + 1) % 1;
      const smp = samples[Math.floor(sBefore * SAMPLE_COUNT) % SAMPLE_COUNT];
      const arrowMesh = new THREE.Mesh(turnArrowGeo, turnMat);
      arrowMesh.position
        .copy(smp.point)
        .addScaledVector(smp.right, laneCenterOffset);
      arrowMesh.position.y += 0.05;
      arrowMesh.rotation.y = Math.atan2(-smp.tangent.x, -smp.tangent.z);
      groundGroup.add(arrowMesh);
    });

    // Exit straight arrow just past the junction pointing into the new road leg
    const sAfter = (inter.s + 18 / totalLength) % 1;
    const smpAfter = samples[Math.floor(sAfter * SAMPLE_COUNT) % SAMPLE_COUNT];
    const exitArrow = new THREE.Mesh(laneArrowGeo, straightArrowMat);
    exitArrow.position
      .copy(smpAfter.point)
      .addScaledVector(smpAfter.right, laneCenterOffset);
    exitArrow.position.y += 0.05;
    exitArrow.rotation.y = Math.atan2(-smpAfter.tangent.x, -smpAfter.tangent.z);
    groundGroup.add(exitArrow);

    // High-visibility roadside Turn Direction Sign Board ~28m before corner
    const sSign = (inter.s - 28 / totalLength + 1) % 1;
    const smpSign = samples[Math.floor(sSign * SAMPLE_COUNT) % SAMPLE_COUNT];
    const turnTex = createTurnSignTexture(
      inter.turnDirection,
      inter.turnLabel || inter.name,
      maxAnisotropy
    );
    const turnFrontMat = new THREE.MeshStandardMaterial({
      map: turnTex,
      roughness: 0.3,
      emissive: 0xffffff,
      emissiveMap: turnTex,
      emissiveIntensity: 0.3,
    });
    disposables.push(turnTex, turnFrontMat);

    const signGrp = new THREE.Group();
    signGrp.position.copy(smpSign.point);
    signGrp.rotation.y = Math.atan2(-smpSign.tangent.x, -smpSign.tangent.z);
    const sx = halfW + 2.3;
    const post = new THREE.Mesh(signPostGeo, signMetalMat);
    post.position.set(sx, 1.9, 0);
    const board = new THREE.Mesh(turnSignBoardGeo, [
      signMetalMat,
      signMetalMat,
      signMetalMat,
      signMetalMat,
      turnFrontMat,
      signMetalMat,
    ]);
    board.position.set(sx, 3.6, 0.1);
    signGrp.add(post, board);
    groundGroup.add(signGrp);

    const signWp = smpSign.point.clone().addScaledVector(smpSign.right, sx);
    worldColliders.push({
      x: signWp.x,
      z: signWp.z,
      radius: 0.35,
      label: 'Turn Direction Sign',
      surface: 'metal',
    });
  });

  // ---------------------------------------------------------------------------
  // ROADSIDE FACILITIES: PARKING SLOTS, BUS STOPS, FUEL STATIONS & REST AREAS
  // ---------------------------------------------------------------------------
  interface FacilityRuntime {
    id: string;
    name: string;
    kind: FacilityKind;
    s: number;
    side: 'left' | 'right';
    sideSign: 1 | -1;
    sample: TrackSample;
    lengthAlong: number;
    depthOut: number;
  }

  const facilityRuntimes: FacilityRuntime[] = [];
  const parkingTex = createParkingLotTexture(maxAnisotropy);
  const busBayTex = createBusBayTexture(maxAnisotropy);
  const shelterGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.45,
    roughness: 0.1,
  });
  const canopyRoofMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.5,
    roughness: 0.35,
  });
  const pumpMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
  const fuelGlowMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 1.5,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
  disposables.push(
    parkingTex,
    busBayTex,
    shelterGlassMat,
    canopyRoofMat,
    pumpMat,
    fuelGlowMat,
    woodMat
  );

  const busStopPeds: {
    rig: PedestrianRig;
    baseYaw: number;
    crash: {
      hitState: 'none' | AccidentOutcome;
      hitAge: number;
      vx: number;
      vy: number;
      vz: number;
      baseY: number;
      pos: THREE.Vector3;
    };
  }[] = [];

  (mapDef.facilities || []).forEach((fac) => {
    const smp = samples[Math.floor(fac.s * SAMPLE_COUNT) % SAMPLE_COUNT];
    const sideSign: 1 | -1 = fac.side === 'left' ? -1 : 1;
    const depthOut = fac.kind === 'bus_stop' ? 7.2 : 14.5;
    const lengthAlong = fac.kind === 'bus_stop' ? 24 : 32;

    const fGroup = new THREE.Group();
    fGroup.position.copy(smp.point);
    fGroup.rotation.y = Math.atan2(-smp.tangent.x, -smp.tangent.z);

    // Asphalt plaza apron connecting seamlessly to main shoulder
    const apronCenterX = sideSign * (halfW + depthOut * 0.5);
    const apronGeo = new THREE.PlaneGeometry(depthOut, lengthAlong);
    apronGeo.rotateX(-Math.PI / 2);

    const apronMat =
      fac.kind === 'parking'
        ? new THREE.MeshStandardMaterial({ map: parkingTex, roughness: 0.85 })
        : fac.kind === 'bus_stop'
          ? new THREE.MeshStandardMaterial({ map: busBayTex, roughness: 0.85 })
          : new THREE.MeshStandardMaterial({
              color: fac.kind === 'fuel' ? 0x1e293b : 0x24332a,
              roughness: 0.85,
            });
    disposables.push(apronGeo, apronMat);

    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.set(apronCenterX, 0.028, 0);
    if (fac.kind === 'parking') {
      apron.rotation.y = sideSign > 0 ? 0 : Math.PI;
    } else if (fac.kind === 'bus_stop') {
      apron.rotation.y = Math.PI / 2;
    }
    apron.receiveShadow = true;
    fGroup.add(apron);

    // Facility directional sign board 18m before facility
    const signGeo = new THREE.BoxGeometry(2.8, 1.9, 0.14);
    const facSignTex = createFacilitySignTexture(fac.kind, fac.name, maxAnisotropy);
    const facSignMat = new THREE.MeshStandardMaterial({
      map: facSignTex,
      roughness: 0.35,
      emissive: 0xffffff,
      emissiveMap: facSignTex,
      emissiveIntensity: 0.28,
    });
    nightSignMats.push(facSignMat);
    disposables.push(signGeo, facSignTex, facSignMat);

    const signX = sideSign * (halfW + 1.9);
    const signZ = lengthAlong * 0.5 + 3.5;
    const fPost = new THREE.Mesh(signPostGeo, signMetalMat);
    fPost.position.set(signX, 1.9, signZ);
    const fBoard = new THREE.Mesh(signGeo, [
      signMetalMat,
      signMetalMat,
      signMetalMat,
      signMetalMat,
      facSignMat,
      signMetalMat,
    ]);
    fBoard.position.set(signX, 3.4, signZ + 0.1);
    fGroup.add(fPost, fBoard);

    const facLocalToWorld = (lx: number, lz: number) =>
      smp.point
        .clone()
        .addScaledVector(smp.right, lx)
        .addScaledVector(smp.tangent, -lz);

    const signWp = facLocalToWorld(signX, signZ);
    worldColliders.push({
      x: signWp.x,
      z: signWp.z,
      radius: 0.35,
      label: 'Facility Sign Post',
      surface: 'metal',
    });

    if (fac.kind === 'parking') {
      // Static parked sculpted cars occupying slots P1 and P4, leaving P2 and P3 open
      [-10.5, 10.5].forEach((pz, pIdx) => {
        const px = sideSign * (halfW + 9.5);
        const parked = buildTrafficCar(
          pIdx === 0 ? 'sedan' : 'suv',
          pIdx === 0 ? '#64748b' : '#2563eb',
          trafficShadowTex
        );
        parked.root.position.set(px, 0.03, pz);
        parked.root.rotation.y = sideSign > 0 ? Math.PI / 2 : -Math.PI / 2;
        fGroup.add(parked.root);

        [-1.15, 1.15].forEach((dx) => {
          const wp = facLocalToWorld(px + dx, pz);
          worldColliders.push({
            x: wp.x,
            z: wp.z,
            radius: 1.05,
            label: 'Parked Car',
            surface: 'metal',
          });
        });
      });
    } else if (fac.kind === 'bus_stop') {
      const shX = sideSign * (halfW + depthOut + 0.4);
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.5, 6.2), shelterGlassMat);
      backWall.position.set(shX, 1.25, 0);
      const shRoof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 6.6), canopyRoofMat);
      shRoof.position.set(shX - sideSign * 0.9, 2.55, 0);
      const shLightStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.08, 5.6),
        busShelterLightMat
      );
      shLightStrip.position.set(shX - sideSign * 0.9, 2.45, 0);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 4.2), woodMat);
      bench.position.set(shX - sideSign * 0.45, 0.25, 0);
      const shPool = new THREE.Mesh(lightPoolGeo, lightPoolMat);
      shPool.scale.set(0.65, 1, 0.85);
      shPool.position.set(shX - sideSign * 1.1, 0.055, 0);
      fGroup.add(backWall, shRoof, shLightStrip, bench, shPool);

      [-1.8, 0, 1.8].forEach((sz) => {
        const wp = facLocalToWorld(shX - sideSign * 0.35, sz);
        worldColliders.push({
          x: wp.x,
          z: wp.z,
          radius: 0.75,
          label: 'Bus Stop Shelter',
          surface: 'metal',
        });
      });

      const facYaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
      const comm1 = buildPedestrianRig('#f43f5e');
      const c1Wp = facLocalToWorld(shX - sideSign * 1.1, -1.2);
      comm1.root.position.set(c1Wp.x, smp.point.y + 0.03, c1Wp.z);
      const c1Yaw = facYaw + (sideSign > 0 ? -Math.PI / 2 : Math.PI / 2);
      comm1.root.rotation.y = c1Yaw;
      groundGroup.add(comm1.root);
      busStopPeds.push({
        rig: comm1,
        baseYaw: c1Yaw,
        crash: {
          hitState: 'none',
          hitAge: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          baseY: smp.point.y + 0.03,
          pos: new THREE.Vector3(c1Wp.x, smp.point.y + 0.03, c1Wp.z),
        },
      });

      const comm2 = buildPedestrianRig('#38bdf8');
      const c2Wp = facLocalToWorld(shX - sideSign * 1.2, 1.3);
      comm2.root.position.set(c2Wp.x, smp.point.y + 0.03, c2Wp.z);
      comm2.root.rotation.y = c1Yaw;
      groundGroup.add(comm2.root);
      busStopPeds.push({
        rig: comm2,
        baseYaw: c1Yaw,
        crash: {
          hitState: 'none',
          hitAge: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          baseY: smp.point.y + 0.03,
          pos: new THREE.Vector3(c2Wp.x, smp.point.y + 0.03, c2Wp.z),
        },
      });
    } else if (fac.kind === 'fuel') {
      const cX = sideSign * (halfW + 9.2);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.42, 16), canopyRoofMat);
      canopy.position.set(cX, 4.6, 0);
      const glowTrim = new THREE.Mesh(new THREE.BoxGeometry(7.35, 0.18, 16.1), fuelGlowMat);
      glowTrim.position.set(cX, 4.35, 0);
      const fuelPool = new THREE.Mesh(lightPoolGeo, lightPoolMat);
      fuelPool.scale.set(1.25, 1, 1.55);
      fuelPool.position.set(cX, 0.055, 0);
      fGroup.add(canopy, glowTrim, fuelPool);

      [-5.5, 5.5].forEach((cz) => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 4.5, 10), signMetalMat);
        col.position.set(cX, 2.25, cz);
        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.65, 1.2), pumpMat);
        pump.position.set(cX + sideSign * 1.2, 0.85, cz);
        fGroup.add(col, pump);

        const colWp = facLocalToWorld(cX, cz);
        worldColliders.push({
          x: colWp.x,
          z: colWp.z,
          radius: 0.45,
          label: 'Fuel Canopy Column',
          surface: 'metal',
        });
        const pumpWp = facLocalToWorld(cX + sideSign * 1.2, cz);
        worldColliders.push({
          x: pumpWp.x,
          z: pumpWp.z,
          radius: 0.85,
          label: 'Fuel Pump Dispenser',
          surface: 'metal',
        });
      });

      const fuelPad = new THREE.Mesh(
        new THREE.PlaneGeometry(4.2, 10),
        new THREE.MeshBasicMaterial({
          color: 0x22c55e,
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
        })
      );
      fuelPad.rotation.x = -Math.PI / 2;
      fuelPad.position.set(cX - sideSign * 2.1, 0.04, 0);
      fGroup.add(fuelPad);
    } else {
      const rX = sideSign * (halfW + 10.6);
      const gazeboRoof = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.25, 10), woodMat);
      gazeboRoof.position.set(rX, 3.2, 0);
      const gazeboLantern = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.22, 0.65),
        restLanternMat
      );
      gazeboLantern.position.set(rX, 2.98, 0);
      const restPool = new THREE.Mesh(lightPoolGeo, lightPoolMat);
      restPool.scale.set(0.9, 1, 1.15);
      restPool.position.set(rX, 0.055, 0);
      fGroup.add(gazeboRoof, gazeboLantern, restPool);
      [-4, 4].forEach((gz) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.2, 0.24), woodMat);
        post.position.set(rX + sideSign * 1.6, 1.6, gz);
        const table = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.78, 2.4), woodMat);
        table.position.set(rX, 0.4, gz * 0.45);
        fGroup.add(post, table);

        const pWp = facLocalToWorld(rX + sideSign * 1.6, gz);
        worldColliders.push({
          x: pWp.x,
          z: pWp.z,
          radius: 0.4,
          label: 'Rest Gazebo Post',
          surface: 'hard',
        });
        const tWp = facLocalToWorld(rX, gz * 0.45);
        worldColliders.push({
          x: tWp.x,
          z: tWp.z,
          radius: 1.15,
          label: 'Rest Area Picnic Table',
          surface: 'hard',
        });
      });

      const restPad = new THREE.Mesh(
        new THREE.PlaneGeometry(4.6, 11),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
        })
      );
      restPad.rotation.x = -Math.PI / 2;
      restPad.position.set(sideSign * (halfW + 5.2), 0.04, 0);
      fGroup.add(restPad);
    }

    groundGroup.add(fGroup);
    facilityRuntimes.push({
      id: fac.id,
      name: fac.name,
      kind: fac.kind,
      s: fac.s,
      side: fac.side,
      sideSign,
      sample: smp,
      lengthAlong,
      depthOut,
    });
  });

  // ---------------------------------------------------------------------------
  // ROAD-CLEARANCE SCENERY PLACEMENT (Streetlights, Buildings, Trees & Rocks)
  // Validated against main road loop, 90° bends, crossroads, branches & bays.
  // ---------------------------------------------------------------------------
  const isClearOfCrossAndBranches = (x: number, z: number, extraMargin: number): boolean => {
    for (let iIdx = 0; iIdx < intersectionRuntimes.length; iIdx++) {
      const inter = intersectionRuntimes[iIdx];
      const sp = inter.sample.point;
      const dx = x - sp.x;
      const dz = z - sp.z;
      const alongRight = dx * inter.sample.right.x + dz * inter.sample.right.z;
      const alongTan = dx * inter.sample.tangent.x + dz * inter.sample.tangent.z;
      if (
        Math.abs(alongRight) < 46 + extraMargin &&
        Math.abs(alongTan) < 6.8 + extraMargin
      ) {
        return false;
      }
    }

    for (let bIdx = 0; bIdx < branchRuntimes.length; bIdx++) {
      const br = branchRuntimes[bIdx];
      const brR = br.width * 0.5 + extraMargin;
      const brRSq = brR * brR;
      for (let k = 0; k < br.samples.length; k++) {
        const bp = br.samples[k].point;
        const dx = x - bp.x;
        const dz = z - bp.z;
        if (dx * dx + dz * dz < brRSq) return false;
      }
    }

    for (let fIdx = 0; fIdx < facilityRuntimes.length; fIdx++) {
      const fac = facilityRuntimes[fIdx];
      const fp = fac.sample.point;
      const dx = x - fp.x;
      const dz = z - fp.z;
      const alongTan = dx * fac.sample.tangent.x + dz * fac.sample.tangent.z;
      const alongSide = (dx * fac.sample.right.x + dz * fac.sample.right.z) * fac.sideSign;
      if (
        Math.abs(alongTan) < fac.lengthAlong * 0.5 + extraMargin + 1.5 &&
        alongSide > halfW - 1.5 &&
        alongSide < halfW + fac.depthOut + extraMargin + 1.5
      ) {
        return false;
      }
    }

    return true;
  };

  const isClearOfAllRoads = (x: number, z: number, extraMargin: number): boolean => {
    const mainR = halfW + extraMargin;
    const mainRSq = mainR * mainR;
    for (let sIdx = 0; sIdx < SAMPLE_COUNT; sIdx++) {
      const p = samples[sIdx].point;
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < mainRSq) return false;
    }
    return isClearOfCrossAndBranches(x, z, extraMargin);
  };

  // Roadside Streetlights (Multi-part GPU-instanced poles, arms, cobrahead housings, LED bulbs & baked light pools)
  const validLamps: { basePos: THREE.Vector3; armPos: THREE.Vector3; bulbPos: THREE.Vector3; poolPos: THREE.Vector3; rotY: number; side: number }[] = [];
  for (let i = 0; i < lampCount; i++) {
    const sample = samples[Math.floor((i / lampCount) * SAMPLE_COUNT)];
    const side = i % 2 === 0 ? 1 : -1;
    const basePos = sample.point.clone().addScaledVector(sample.right, side * (halfW + 1.8));
    if (!isClearOfCrossAndBranches(basePos.x, basePos.z, 1.8)) continue;
    const armPos = sample.point.clone().addScaledVector(sample.right, side * (halfW + 1.05));
    const bulbPos = sample.point.clone().addScaledVector(sample.right, side * (halfW + 0.35));
    const poolPos = sample.point.clone().addScaledVector(sample.right, side * (halfW * 0.42));
    validLamps.push({
      basePos,
      armPos,
      bulbPos,
      poolPos,
      rotY: Math.atan2(sample.tangent.x, sample.tangent.z),
      side,
    });
  }
  if (validLamps.length > 0) {
    const lampPoles = new THREE.InstancedMesh(poleGeo, poleMat, validLamps.length);
    const lampArms = new THREE.InstancedMesh(armGeo, poleMat, validLamps.length);
    const lampHousings = new THREE.InstancedMesh(housingGeo, poleMat, validLamps.length);
    const lampBulbs = new THREE.InstancedMesh(bulbGeo, streetLampMat, validLamps.length);
    const lampPools = new THREE.InstancedMesh(lightPoolGeo, lightPoolMat, validLamps.length);
    validLamps.forEach((lp, i) => {
      dummy.position.set(lp.basePos.x, lp.basePos.y + 3.1, lp.basePos.z);
      dummy.rotation.set(0, lp.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampPoles.setMatrixAt(i, dummy.matrix);
      worldColliders.push({
        x: lp.basePos.x,
        z: lp.basePos.z,
        radius: 0.35,
        label: 'Streetlight Pole',
        surface: 'metal',
      });
      dummy.position.set(lp.armPos.x, lp.armPos.y + 6.26, lp.armPos.z);
      dummy.updateMatrix();
      lampArms.setMatrixAt(i, dummy.matrix);
      dummy.position.set(lp.bulbPos.x, lp.bulbPos.y + 6.24, lp.bulbPos.z);
      dummy.updateMatrix();
      lampHousings.setMatrixAt(i, dummy.matrix);
      dummy.position.set(lp.bulbPos.x, lp.bulbPos.y + 6.14, lp.bulbPos.z);
      dummy.updateMatrix();
      lampBulbs.setMatrixAt(i, dummy.matrix);
      dummy.position.set(lp.poolPos.x, lp.poolPos.y + 0.052, lp.poolPos.z);
      dummy.updateMatrix();
      lampPools.setMatrixAt(i, dummy.matrix);
    });
    lampPoles.instanceMatrix.needsUpdate = true;
    lampArms.instanceMatrix.needsUpdate = true;
    lampHousings.instanceMatrix.needsUpdate = true;
    lampBulbs.instanceMatrix.needsUpdate = true;
    lampPools.instanceMatrix.needsUpdate = true;
    lampPoles.computeBoundingSphere();
    lampArms.computeBoundingSphere();
    lampHousings.computeBoundingSphere();
    lampBulbs.computeBoundingSphere();
    lampPools.computeBoundingSphere();
    groundGroup.add(lampPoles, lampArms, lampHousings, lampBulbs, lampPools);
  }

  // GPU-instanced emissive road cat's-eyes / reflective lane studs along centerline & shoulders
  const catEyePositions: { x: number; y: number; z: number; rotY: number }[] = [];
  const catStep = Math.max(2, Math.floor(SAMPLE_COUNT / 140));
  for (let i = 0; i < SAMPLE_COUNT; i += catStep) {
    const sample = samples[i];
    const yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
    if (!isClearOfCrossAndBranches(sample.point.x, sample.point.z, 0.8)) continue;
    [0, -halfW + 0.65, halfW - 0.65].forEach((lat) => {
      catEyePositions.push({
        x: sample.point.x + sample.right.x * lat,
        y: sample.point.y + 0.042,
        z: sample.point.z + sample.right.z * lat,
        rotY: yaw,
      });
    });
  }
  if (catEyePositions.length > 0) {
    const catEyes = new THREE.InstancedMesh(catEyeGeo, catEyeMat, catEyePositions.length);
    catEyePositions.forEach((ce, idx) => {
      dummy.position.set(ce.x, ce.y, ce.z);
      dummy.rotation.set(0, ce.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      catEyes.setMatrixAt(idx, dummy.matrix);
    });
    catEyes.instanceMatrix.needsUpdate = true;
    catEyes.computeBoundingSphere();
    groundGroup.add(catEyes);
  }

  const validReflectors: { pos: THREE.Vector3; rotY: number }[] = [];
  for (let i = 0; i < postCount; i++) {
    const sample = samples[Math.floor((i / postCount) * SAMPLE_COUNT)];
    [-1, 1].forEach((side) => {
      const pos = sample.point.clone().addScaledVector(sample.right, side * (halfW + 1.15));
      if (!isClearOfCrossAndBranches(pos.x, pos.z, 1.2)) return;
      validReflectors.push({ pos, rotY: Math.atan2(sample.tangent.x, sample.tangent.z) });
    });
  }
  if (validReflectors.length > 0) {
    const reflectors = new THREE.InstancedMesh(reflectorGeo, reflectorMat, validReflectors.length);
    validReflectors.forEach((rf, idx) => {
      dummy.position.set(rf.pos.x, rf.pos.y + 0.65, rf.pos.z);
      dummy.rotation.set(0, rf.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      reflectors.setMatrixAt(idx, dummy.matrix);
    });
    reflectors.instanceMatrix.needsUpdate = true;
    reflectors.computeBoundingSphere();
    groundGroup.add(reflectors);
  }

  // Environment Scenery: Multi-part Procedural City Buildings + Multi-tier Pine Trees + Sculpted Rocks
  const citySamples = samples.filter((_, idx) => {
    const z = getZoneAtS(mapDef.zones, idx / SAMPLE_COUNT);
    return mapDef.id === 'medium' || (z !== null && (z.kind === 'city_25' || z.kind === 'city_50'));
  });
  const scenicSamples = samples.filter((_, idx) => {
    const z = getZoneAtS(mapDef.zones, idx / SAMPLE_COUNT);
    return mapDef.id !== 'medium' && (!z || z.kind === 'highway');
  });

  // Track building facade material so nightfall switches lit interior windows ON
  const facadePBR = createBuildingFacadeTextures(maxAnisotropy);
  const bldgMat = new THREE.MeshStandardMaterial({
    map: facadePBR.map,
    emissive: 0xffffff,
    emissiveMap: facadePBR.emissiveMap,
    emissiveIntensity: 0.08,
    roughnessMap: facadePBR.roughnessMap,
    roughness: 1.0,
    metalness: 0.32,
  });
  disposables.push(facadePBR.map, facadePBR.emissiveMap, facadePBR.roughnessMap, bldgMat);

  if (citySamples.length > 0) {
    const step = Math.max(1, Math.floor(citySamples.length / 46));
    const chosen: TrackSample[] = [];
    for (let i = 0; i < citySamples.length && chosen.length < 72; i += step) {
      chosen.push(citySamples[i]);
    }

    const validBuildings: {
      pos: THREE.Vector3;
      rotY: number;
      w: number;
      h: number;
      d: number;
      hue: number;
      lum: number;
      trimColor: number;
    }[] = [];

    const trimPalette = [0x38bdf8, 0xf59e0b, 0x22d3ee, 0xf43f5e, 0xa855f7];
    chosen.forEach((sample, i) => {
      [-1, 1].forEach((side, sIdx) => {
        const dist = halfW + 14 + ((i * 5 + sIdx * 7) % 14);
        const pos = sample.point.clone().addScaledVector(sample.right, side * dist);
        const h = 12 + ((i * 11 + sIdx * 9) % 26);
        const w = 9 + ((i * 5 + sIdx * 3) % 8);
        const d = 10 + ((i * 3) % 7);
        const clearance = Math.hypot(w, d) * 0.52 + 2.8;
        if (!isClearOfAllRoads(pos.x, pos.z, clearance)) return;
        validBuildings.push({
          pos,
          rotY: Math.atan2(-sample.tangent.x, -sample.tangent.z),
          w,
          h,
          d,
          hue: 0.58 + ((i + sIdx) % 3) * 0.04,
          lum: 0.62 + ((i + sIdx) % 4) * 0.08,
          trimColor: trimPalette[(i + sIdx) % trimPalette.length],
        });
      });
    });

    if (validBuildings.length > 0) {
      const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
      const penthouseGeo = new THREE.BoxGeometry(0.66, 0.2, 0.66);
      const hvacGeo = new THREE.BoxGeometry(0.24, 0.12, 0.22);
      const trimGeo = new THREE.BoxGeometry(1.03, 0.035, 1.03);
      const penthouseMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.72,
        metalness: 0.35,
      });
      disposables.push(bldgGeo, penthouseGeo, hvacGeo, trimGeo, penthouseMat);

      const bldgMesh = new THREE.InstancedMesh(bldgGeo, bldgMat, validBuildings.length);
      const penthouseMesh = new THREE.InstancedMesh(penthouseGeo, penthouseMat, validBuildings.length);
      const hvacMesh = new THREE.InstancedMesh(hvacGeo, poleMat, validBuildings.length);
      const trimMesh = new THREE.InstancedMesh(trimGeo, bldgTrimMat, validBuildings.length);
      const bldgColor = new THREE.Color();
      const trimCol = new THREE.Color();

      validBuildings.forEach((b, bIdx) => {
        // Main tower facade body
        dummy.position.set(b.pos.x, b.pos.y + b.h / 2 - 0.5, b.pos.z);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.updateMatrix();
        bldgMesh.setMatrixAt(bIdx, dummy.matrix);
        bldgColor.setHSL(b.hue, 0.12, b.lum);
        bldgMesh.setColorAt(bIdx, bldgColor);

        // Setback rooftop penthouse tier
        dummy.position.set(b.pos.x, b.pos.y + b.h - 0.5 + b.h * 0.08, b.pos.z);
        dummy.scale.set(b.w, b.h * 0.85, b.d);
        dummy.updateMatrix();
        penthouseMesh.setMatrixAt(bIdx, dummy.matrix);

        // Rooftop mechanical HVAC unit
        dummy.position.set(b.pos.x, b.pos.y + b.h - 0.5 + b.h * 0.21, b.pos.z);
        dummy.scale.set(b.w * 0.8, 12, b.d * 0.8);
        dummy.updateMatrix();
        hvacMesh.setMatrixAt(bIdx, dummy.matrix);

        // Illuminated roofline cornice strip (glows at night with bloom!)
        dummy.position.set(b.pos.x, b.pos.y + b.h - 0.9, b.pos.z);
        dummy.scale.set(b.w, 12, b.d);
        dummy.updateMatrix();
        trimMesh.setMatrixAt(bIdx, dummy.matrix);
        trimCol.setHex(b.trimColor);
        trimMesh.setColorAt(bIdx, trimCol);
      });
      [bldgMesh, penthouseMesh, hvacMesh, trimMesh].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.computeBoundingSphere();
        groundGroup.add(m);
      });
    }
  }

  if (scenicSamples.length > 0) {
    // Composite Multi-Tier Pine / Cypress Trees (Trunk + 3 Stacked Tapered Foliage Cones)
    const treeAttempts = Math.min(180, scenicSamples.length);
    const validTrees: { pos: THREE.Vector3; sc: number; rotY: number; idx: number }[] = [];

    for (let i = 0; i < treeAttempts; i++) {
      const sample =
        scenicSamples[Math.floor((i / treeAttempts) * scenicSamples.length) % scenicSamples.length];
      const side = i % 2 === 0 ? 1 : -1;
      const offset = halfW + 8.5 + ((i * 23) % 32);
      const pos = sample.point.clone().addScaledVector(sample.right, side * offset);
      const sc = 0.82 + ((i * 13) % 45) / 100;
      if (!isClearOfAllRoads(pos.x, pos.z, 2.8 * sc + 2.4)) continue;
      validTrees.push({ pos, sc, rotY: i * 0.7, idx: i });
    }

    if (validTrees.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.24, 0.44, 3.4, 8);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 });
      const canopyLowGeo = new THREE.ConeGeometry(2.6, 4.2, 9);
      const canopyMidGeo = new THREE.ConeGeometry(2.05, 3.8, 9);
      const canopyTopGeo = new THREE.ConeGeometry(1.35, 3.2, 9);
      const canopyMat = new THREE.MeshStandardMaterial({
        color: mapDef.id === 'hard' ? 0x1e3a2f : 0x15803d,
        roughness: 0.86,
      });
      disposables.push(trunkGeo, trunkMat, canopyLowGeo, canopyMidGeo, canopyTopGeo, canopyMat);

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, validTrees.length);
      const canopyLow = new THREE.InstancedMesh(canopyLowGeo, canopyMat, validTrees.length);
      const canopyMid = new THREE.InstancedMesh(canopyMidGeo, canopyMat, validTrees.length);
      const canopyTop = new THREE.InstancedMesh(canopyTopGeo, canopyMat, validTrees.length);
      const tint = new THREE.Color();

      validTrees.forEach((tr, i) => {
        dummy.position.set(tr.pos.x, tr.pos.y + 1.45 * tr.sc, tr.pos.z);
        dummy.rotation.set(0, tr.rotY, 0);
        dummy.scale.set(tr.sc, tr.sc, tr.sc);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        worldColliders.push({
          x: tr.pos.x,
          z: tr.pos.z,
          radius: 0.65 * tr.sc,
          label: 'Pine Tree',
          surface: 'hard',
        });

        dummy.position.set(tr.pos.x, tr.pos.y + 4.1 * tr.sc, tr.pos.z);
        dummy.updateMatrix();
        canopyLow.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tr.pos.x, tr.pos.y + 6.0 * tr.sc, tr.pos.z);
        dummy.rotation.set(0, tr.rotY + 0.35, 0);
        dummy.updateMatrix();
        canopyMid.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tr.pos.x, tr.pos.y + 7.75 * tr.sc, tr.pos.z);
        dummy.rotation.set(0, tr.rotY + 0.7, 0);
        dummy.updateMatrix();
        canopyTop.setMatrixAt(i, dummy.matrix);

        if (mapDef.id === 'hard') {
          tint.setHSL(0.42, 0.28, 0.22 + (tr.idx % 5) * 0.05);
        } else {
          tint.setHSL(0.32, 0.55, 0.26 + (tr.idx % 5) * 0.04);
        }
        canopyLow.setColorAt(i, tint);
        tint.offsetHSL(0.01, 0.03, 0.04);
        canopyMid.setColorAt(i, tint);
        tint.offsetHSL(0.01, 0.04, 0.05);
        canopyTop.setColorAt(i, tint);
      });
      [trunks, canopyLow, canopyMid, canopyTop].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.computeBoundingSphere();
        groundGroup.add(m);
      });
    }

    // Scenic Sculpted Rock Boulder Clusters strictly clear of all roads
    const rockAttempts = Math.min(64, scenicSamples.length);
    const validRocks: {
      pos: THREE.Vector3;
      rx: number;
      rz: number;
      sx: number;
      sy: number;
    }[] = [];
    for (let i = 0; i < rockAttempts; i++) {
      const sample =
        scenicSamples[
          Math.floor(((i + 0.5) / rockAttempts) * scenicSamples.length) % scenicSamples.length
        ];
      const side = i % 2 === 0 ? -1 : 1;
      const pos = sample.point
        .clone()
        .addScaledVector(sample.right, side * (halfW + 15 + (i % 4) * 8));
      const sy = 1.0 + (i % 4) * 0.7;
      const sx = 1.2 + (i % 3) * 0.5;
      if (!isClearOfAllRoads(pos.x, pos.z, 3.2 * sx + 2.2)) continue;
      validRocks.push({ pos, rx: i * 0.3, rz: i * 0.9, sx, sy });
    }
    if (validRocks.length > 0) {
      const rockGeo = new THREE.DodecahedronGeometry(2.6, 1);
      const rockMat = new THREE.MeshStandardMaterial({
        color: mapDef.id === 'hard' ? 0x64748b : 0x78716c,
        map: concretePBR.map,
        bumpMap: concretePBR.bumpMap,
        bumpScale: 0.14,
        roughness: 0.92,
      });
      disposables.push(rockGeo, rockMat);
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, validRocks.length);
      const rTint = new THREE.Color();
      validRocks.forEach((rk, i) => {
        dummy.position.set(rk.pos.x, rk.pos.y + rk.sy * 0.8, rk.pos.z);
        dummy.rotation.set(rk.rx, rk.rz, 0);
        dummy.scale.set(rk.sx, rk.sy, 1.4);
        dummy.updateMatrix();
        rocks.setMatrixAt(i, dummy.matrix);
        rTint.setHSL(0.58, 0.05, 0.42 + (i % 4) * 0.06);
        rocks.setColorAt(i, rTint);
      });
      rocks.instanceMatrix.needsUpdate = true;
      if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
      rocks.computeBoundingSphere();
      groundGroup.add(rocks);
    }
  }

  // ---------------------------------------------------------------------------
  // AI TRAFFIC (Sedans, SUVs, Vans, City Buses) & ROAMING SHOULDER CYCLISTS
  // ---------------------------------------------------------------------------
  // Rich modern European automotive clearcoat palette inspired by reference photos
  const trafficColors = ['#dc2626', '#334155', '#1e3a5f', '#e5e7eb', '#18181b', '#0f766e', '#64748b'];
  const variants: ('sedan' | 'suv' | 'van' | 'bus')[] = ['sedan', 'suv', 'van', 'bus'];
  const traffic: TrafficAgent[] = [];

  for (let i = 0; i < mapDef.trafficCount; i++) {
    const variant = variants[i % variants.length];
    const color = trafficColors[i % trafficColors.length];
    const rig = buildTrafficCar(variant, color, trafficShadowTex);
    const s = (0.08 + (i / mapDef.trafficCount) * 0.88) % 1;
    const isOncoming = mapDef.id !== 'medium' && i % 3 === 1;
    const direction: 1 | -1 = isOncoming ? -1 : 1;
    const laneOffset = isOncoming ? -roadWidth * 0.25 : roadWidth * 0.25;
    const baseSpeedMs = (mapDef.trafficSpeedKmh * (0.85 + (i % 3) * 0.14)) / 3.6;

    const sample = samples[Math.floor(s * SAMPLE_COUNT) % SAMPLE_COUNT];
    const worldPos = sample.point.clone().addScaledVector(sample.right, laneOffset);
    const heading =
      Math.atan2(-sample.tangent.x, -sample.tangent.z) + (direction === -1 ? Math.PI : 0);

    rig.root.position.copy(worldPos);
    rig.root.rotation.y = heading;
    groundGroup.add(rig.root);

    const hornPitchMap: Record<'sedan' | 'suv' | 'van' | 'bus', number> = {
      sedan: 1.06 + (i % 2) * 0.06,
      suv: 0.94,
      van: 0.84,
      bus: 0.68,
    };

    traffic.push({
      rig,
      s,
      laneOffset,
      direction,
      baseSpeedMs,
      currentSpeedMs: baseSpeedMs,
      worldPos,
      heading,
      overtakenByPlayer: false,
      wasAheadOfPlayer: direction === 1 && s > 0.02 && s < 0.5,
      variant,
      hornPitch: hornPitchMap[variant],
      hornCooldown: 0,
      obstructTimer: 0,
      overtakeOffset: 0,
      isOvertaking: false,
    });
  }

  // Roaming Shoulder Cyclists along City/Bike Edges
  const shoulderCyclists: {
    rig: CyclistRig;
    s: number;
    laneOffset: number;
    speedMs: number;
    phase: number;
    crash: {
      hitState: 'none' | AccidentOutcome;
      hitAge: number;
      vx: number;
      vy: number;
      vz: number;
      baseY: number;
      pos: THREE.Vector3;
    };
  }[] = [];
  const cyclistJerseys = ['#38bdf8', '#ef4444', '#facc15', '#22c55e', '#a855f7'];
  const shoulderBikeCount = 6;
  for (let i = 0; i < shoulderBikeCount; i++) {
    const rig = buildCyclistRig(cyclistJerseys[i % cyclistJerseys.length]);
    groundGroup.add(rig.root);
    shoulderCyclists.push({
      rig,
      s: (0.06 + i * 0.16) % 1,
      laneOffset: halfW - 1.15,
      speedMs: 5.2 + (i % 3) * 0.8,
      phase: i * 1.1,
      crash: {
        hitState: 'none',
        hitAge: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        baseY: 0,
        pos: new THREE.Vector3(),
      },
    });
  }

  // Weather Particle Systems (Rain & Snow)
  const particleCount = 1200;
  const makeWeatherPoints = (kind: 'rain' | 'snow') => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 46;
      pos[i * 3 + 1] = Math.random() * 22;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 46;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const tex = createWeatherParticleTexture(kind);
    const mat = new THREE.PointsMaterial({
      map: tex,
      size: kind === 'rain' ? 0.55 : 0.34,
      transparent: true,
      opacity: kind === 'rain' ? 0.72 : 0.88,
      depthWrite: false,
      sizeAttenuation: true,
    });
    disposables.push(geo, tex, mat);
    const pts = new THREE.Points(geo, mat);
    pts.visible = false;
    pts.frustumCulled = false;
    scene.add(pts);
    return pts;
  };

  const rainPoints = makeWeatherPoints('rain');
  const snowPoints = makeWeatherPoints('snow');

  // ---------------------------------------------------------------------------
  // UNIFIED DRIVABLE SURFACE QUERY (Main Road + Diversion Branches + Plazas)
  // ---------------------------------------------------------------------------
  const getClosestSample = (x: number, z: number): ClosestSurfaceResult => {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const p = samples[i].point;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    let chosenSample = samples[bestIdx];
    let lateralDist =
      (x - chosenSample.point.x) * chosenSample.right.x +
      (z - chosenSample.point.z) * chosenSample.right.z;
    let maxLeftOffset = halfW + 1.1;
    let maxRightOffset = halfW + 1.1;
    let onBranchId: string | null = null;

    // Check if player is on a Diversion Branch Corridor
    for (let b = 0; b < branchRuntimes.length; b++) {
      const br = branchRuntimes[b];
      let bBestIdx = 0;
      let bBestSq = Infinity;
      for (let j = 0; j < br.samples.length; j++) {
        const bp = br.samples[j].point;
        const dSq = (x - bp.x) ** 2 + (z - bp.z) ** 2;
        if (dSq < bBestSq) {
          bBestSq = dSq;
          bBestIdx = j;
        }
      }
      if (bBestSq + 4.0 < bestDistSq && bBestSq < (br.width * 0.72) ** 2) {
        bestDistSq = bBestSq;
        chosenSample = br.samples[bBestIdx];
        lateralDist =
          (x - chosenSample.point.x) * chosenSample.right.x +
          (z - chosenSample.point.z) * chosenSample.right.z;
        maxLeftOffset = br.width * 0.5 + 1.1;
        maxRightOffset = br.width * 0.5 + 1.1;
        onBranchId = br.id;
      }
    }

    // Check if player is inside or beside an Intersection Crossroad Apron
    let upcomingIntersection: ClosestSurfaceResult['upcomingIntersection'] = null;
    for (let k = 0; k < intersectionRuntimes.length; k++) {
      const inter = intersectionRuntimes[k];
      const dx = x - inter.sample.point.x;
      const dz = z - inter.sample.point.z;
      const along = dx * inter.sample.tangent.x + dz * inter.sample.tangent.z;
      const lat = dx * inter.sample.right.x + dz * inter.sample.right.z;
      if (Math.abs(along) < 7.5 && Math.abs(lat) < 38) {
        maxLeftOffset = Math.max(maxLeftOffset, 34);
        maxRightOffset = Math.max(maxRightOffset, 34);
      }
      // Upcoming intersection alert 2..78m ahead so learners can signal and slow before turns
      const fwdS = ((inter.s - chosenSample.s + 1) % 1) * totalLength;
      if (
        (inter.hasLights || (inter.turnDirection && inter.turnDirection !== 'straight')) &&
        fwdS > 2 &&
        fwdS < 78
      ) {
        const signal: 'green' | 'amber' | 'red' = !inter.hasLights
          ? 'green'
          : inter.phase === 'main_green'
            ? 'green'
            : inter.phase === 'main_amber'
              ? 'amber'
              : 'red';
        if (!upcomingIntersection || fwdS < upcomingIntersection.distMeters) {
          upcomingIntersection = {
            name: inter.name,
            signal,
            distMeters: Math.round(fwdS),
            turnDirection: inter.turnDirection,
            turnLabel: inter.turnLabel,
          };
        }
      }
    }

    // Check if player is inside / adjacent to Parking, Bus Stop, Fuel, or Rest Plaza
    let activeFacility: ActiveFacilityInfo | null = null;
    for (let f = 0; f < facilityRuntimes.length; f++) {
      const fac = facilityRuntimes[f];
      const dx = x - fac.sample.point.x;
      const dz = z - fac.sample.point.z;
      const along = dx * fac.sample.tangent.x + dz * fac.sample.tangent.z;
      const lat = dx * fac.sample.right.x + dz * fac.sample.right.z;

      if (Math.abs(along) <= fac.lengthAlong * 0.56) {
        if (fac.sideSign > 0) {
          maxRightOffset = Math.max(maxRightOffset, halfW + fac.depthOut - 0.6);
        } else {
          maxLeftOffset = Math.max(maxLeftOffset, halfW + fac.depthOut - 0.6);
        }

        const inPlazaLat =
          fac.sideSign > 0
            ? lat > halfW - 1.2 && lat < halfW + fac.depthOut + 0.5
            : lat < -(halfW - 1.2) && lat > -(halfW + fac.depthOut + 0.5);

        if (inPlazaLat && Math.abs(along) <= fac.lengthAlong * 0.48) {
          let slotLabel: string | undefined;
          if (fac.kind === 'parking') {
            const normAlong = (along + fac.lengthAlong * 0.45) / (fac.lengthAlong * 0.9);
            const slotIdx = Math.max(0, Math.min(3, Math.floor(normAlong * 4)));
            slotLabel = `Slot P${slotIdx + 1}`;
          }
          activeFacility = {
            id: fac.id,
            kind: fac.kind,
            name: fac.name,
            slotLabel,
            isStopped: false,
          };
        }
      }
    }

    // Check if player is approaching a Diversion Fork Decision Zone
    let diversionPrompt: ClosestSurfaceResult['diversionPrompt'] = null;
    for (let b = 0; b < branchRuntimes.length; b++) {
      const br = branchRuntimes[b];
      const distBeforeFork = ((br.startS - chosenSample.s + 1) % 1) * totalLength;
      if (distBeforeFork > 0 && distBeforeFork < 65 && !onBranchId) {
        diversionPrompt = {
          name: br.name,
          leftLabel: br.leftLabel,
          rightLabel: br.rightLabel,
        };
      }
    }

    return {
      sample: chosenSample,
      lateralDist,
      distSq: bestDistSq,
      maxLeftOffset,
      maxRightOffset,
      onBranchId,
      activeFacility,
      upcomingIntersection,
      diversionPrompt,
    };
  };

  const applyWeather = (
    weather: WeatherType,
    targetScene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    mDef: MapDefinition
  ) => {
    const wInfo = WEATHER_PHYSICS[weather];

    let skyHex = mDef.skyColor;
    if (weather === 'night') skyHex = '#040712';
    else if (weather === 'rain') skyHex = '#334155';
    else if (weather === 'fog') skyHex = '#94a3b8';
    else if (weather === 'snow') skyHex = '#64748b';

    const bgColor = new THREE.Color(skyHex);
    targetScene.background = bgColor;
    // Exponential atmospheric fog tuned per weather
    const fogDensity =
      weather === 'night'
        ? Math.max(wInfo.fogDensity, 0.0052)
        : weather === 'rain'
          ? Math.max(wInfo.fogDensity, 0.0064)
          : weather === 'fog'
            ? Math.max(wInfo.fogDensity, 0.0175)
            : weather === 'snow'
              ? Math.max(wInfo.fogDensity, 0.0085)
              : Math.max(wInfo.fogDensity, 0.0022);
    targetScene.fog = new THREE.FogExp2(skyHex, fogDensity);

    let wetOpacity = 0.0;

    if (weather === 'clear') {
      sunLight.intensity = 2.15;
      sunLight.color.setHex(0xfffbeb);
      hemiLight.intensity = 0.88;
      roadMaterial.roughness = 0.96;
      roadMaterial.clearcoat = 0.06;
      roadMaterial.lightMapIntensity = 0.9;
      streetLampMat.emissiveIntensity = 0.1;
      reflectorMat.emissiveIntensity = 0.25;
      catEyeMat.emissiveIntensity = 0.3;
      lightPoolMat.opacity = 0.0;
      bldgMat.emissiveIntensity = 0.06;
      bldgTrimMat.emissiveIntensity = 0.08;
      fuelGlowMat.emissiveIntensity = 0.9;
      busShelterLightMat.emissiveIntensity = 0.1;
      restLanternMat.emissiveIntensity = 0.08;
      nightSignMats.forEach((m) => (m.emissiveIntensity = 0.18));
      traffic.forEach((t) => {
        t.rig.headMat.emissiveIntensity = 0.95;
        t.rig.brakeMat.emissiveIntensity = 0.7;
      });
    } else if (weather === 'night') {
      sunLight.intensity = 0.24;
      sunLight.color.setHex(0x93c5fd);
      hemiLight.intensity = 0.28;
      roadMaterial.roughness = 0.56;
      roadMaterial.clearcoat = 0.36;
      roadMaterial.lightMapIntensity = 1.25;
      streetLampMat.emissiveIntensity = 4.2;
      reflectorMat.emissiveIntensity = 3.2;
      catEyeMat.emissiveIntensity = 3.4;
      lightPoolMat.opacity = 0.55;
      bldgMat.emissiveIntensity = 1.85;
      bldgTrimMat.emissiveIntensity = 2.8;
      fuelGlowMat.emissiveIntensity = 3.0;
      busShelterLightMat.emissiveIntensity = 2.6;
      restLanternMat.emissiveIntensity = 2.9;
      nightSignMats.forEach((m) => (m.emissiveIntensity = 1.35));
      traffic.forEach((t) => {
        t.rig.headMat.emissiveIntensity = 4.2;
        t.rig.brakeMat.emissiveIntensity = 2.4;
      });
      wetOpacity = 0.16;
    } else if (weather === 'rain') {
      sunLight.intensity = 0.85;
      sunLight.color.setHex(0xcbd5e1);
      hemiLight.intensity = 0.65;
      roadMaterial.roughness = 0.28;
      roadMaterial.clearcoat = 0.85;
      roadMaterial.lightMapIntensity = 0.95;
      streetLampMat.emissiveIntensity = 2.4;
      reflectorMat.emissiveIntensity = 2.0;
      catEyeMat.emissiveIntensity = 2.2;
      lightPoolMat.opacity = 0.32;
      bldgMat.emissiveIntensity = 0.85;
      bldgTrimMat.emissiveIntensity = 1.4;
      fuelGlowMat.emissiveIntensity = 2.2;
      busShelterLightMat.emissiveIntensity = 1.6;
      restLanternMat.emissiveIntensity = 1.5;
      nightSignMats.forEach((m) => (m.emissiveIntensity = 0.72));
      traffic.forEach((t) => {
        t.rig.headMat.emissiveIntensity = 3.0;
        t.rig.brakeMat.emissiveIntensity = 1.8;
      });
      wetOpacity = 0.26;
    } else if (weather === 'fog') {
      sunLight.intensity = 0.75;
      sunLight.color.setHex(0xe2e8f0);
      hemiLight.intensity = 0.68;
      roadMaterial.roughness = 0.68;
      roadMaterial.clearcoat = 0.25;
      roadMaterial.lightMapIntensity = 0.9;
      streetLampMat.emissiveIntensity = 3.4;
      reflectorMat.emissiveIntensity = 2.8;
      catEyeMat.emissiveIntensity = 2.9;
      lightPoolMat.opacity = 0.36;
      bldgMat.emissiveIntensity = 0.95;
      bldgTrimMat.emissiveIntensity = 1.3;
      fuelGlowMat.emissiveIntensity = 2.4;
      busShelterLightMat.emissiveIntensity = 1.8;
      restLanternMat.emissiveIntensity = 1.8;
      nightSignMats.forEach((m) => (m.emissiveIntensity = 0.85));
      traffic.forEach((t) => {
        t.rig.headMat.emissiveIntensity = 3.2;
        t.rig.brakeMat.emissiveIntensity = 1.9;
      });
      wetOpacity = 0.1;
    } else {
      sunLight.intensity = 1.15;
      sunLight.color.setHex(0xe0f2fe);
      hemiLight.intensity = 0.86;
      roadMaterial.roughness = 0.52;
      roadMaterial.clearcoat = 0.38;
      roadMaterial.lightMapIntensity = 0.95;
      streetLampMat.emissiveIntensity = 1.6;
      reflectorMat.emissiveIntensity = 1.5;
      catEyeMat.emissiveIntensity = 1.7;
      lightPoolMat.opacity = 0.18;
      bldgMat.emissiveIntensity = 0.55;
      bldgTrimMat.emissiveIntensity = 0.9;
      fuelGlowMat.emissiveIntensity = 1.8;
      busShelterLightMat.emissiveIntensity = 1.2;
      restLanternMat.emissiveIntensity = 1.1;
      nightSignMats.forEach((m) => (m.emissiveIntensity = 0.52));
      traffic.forEach((t) => {
        t.rig.headMat.emissiveIntensity = 2.2;
        t.rig.brakeMat.emissiveIntensity = 1.4;
      });
      wetOpacity = 0.08;
    }

    if (wetRoadReflector) {
      const rMat = wetRoadReflector.material as THREE.ShaderMaterial;
      rMat.uniforms.uWetOpacity.value = wetOpacity;
      wetRoadReflector.visible = wetOpacity > 0.01;
    }

    rainPoints.visible = weather === 'rain';
    snowPoints.visible = weather === 'snow';
  };

  const updateReflections = (
    weather: WeatherType,
    roadX: number,
    roadY: number,
    roadZ: number,
    tangentX: number,
    tangentZ: number
  ) => {
    if (!wetRoadReflector) return;
    const active = weather === 'rain' || weather === 'night' || weather === 'fog' || weather === 'snow';
    wetRoadReflector.visible = active;
    if (active) {
      // Align planar wet-asphalt reflection strictly along the road corridor ahead of the car
      const yaw = Math.atan2(-tangentX, -tangentZ);
      wetRoadReflector.position.set(
        roadX + tangentX * 42,
        roadY + 0.036,
        roadZ + tangentZ * 42
      );
      wetRoadReflector.rotation.order = 'YXZ';
      wetRoadReflector.rotation.set(-Math.PI / 2, yaw, 0);
    }
  };

  const updateWeatherParticles = (
    weather: WeatherType,
    playerX: number,
    playerY: number,
    playerZ: number,
    dt: number
  ) => {
    const active = weather === 'rain' ? rainPoints : weather === 'snow' ? snowPoints : null;
    if (!active) return;

    active.position.set(playerX, playerY, playerZ);
    const attr = active.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const fallSpeed = weather === 'rain' ? 28 : 4.2;
    const drift = weather === 'rain' ? 2.5 : 1.6;

    for (let i = 0; i < particleCount; i++) {
      let y = arr[i * 3 + 1] - fallSpeed * dt;
      let x = arr[i * 3] + (weather === 'snow' ? Math.sin(y * 0.6 + i) * drift * dt : drift * dt);
      if (y < -1) {
        y = 20 + Math.random() * 2;
        x = (Math.random() - 0.5) * 46;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 46;
      }
      arr[i * 3] = x;
      arr[i * 3 + 1] = y;
    }
    attr.needsUpdate = true;
  };

  const SURPRISE_POOL: DiversionSurpriseKind[] = [
    'bikes',
    'pedestrians',
    'bridge_work',
    'cross_traffic',
    'clear',
  ];
  let lastRolledKind: DiversionSurpriseKind | null = null;

  const rollSurpriseKind = (): DiversionSurpriseKind => {
    const choices = SURPRISE_POOL.filter((k) => k !== lastRolledKind);
    const picked = choices[Math.floor(Math.random() * choices.length)];
    lastRolledKind = picked;
    return picked;
  };

  let nonHumanAccidentCooldown = 0;

  const classifyHumanImpact = (
    speedMs: number
  ): { outcome: AccidentOutcome; marks: number } => {
    const kmh = speedMs * 3.6;
    if (kmh >= 48) return { outcome: 'fatal', marks: 60 };
    if (kmh >= 20) return { outcome: 'injury', marks: 35 };
    return { outcome: 'minor', marks: 15 };
  };

  interface CrashState {
    hitState: 'none' | AccidentOutcome;
    hitAge: number;
    vx: number;
    vy: number;
    vz: number;
    baseY: number;
    pos: THREE.Vector3;
  }

  const triggerVictimImpact = (
    crash: CrashState,
    wx: number,
    wy: number,
    wz: number,
    playerVx: number,
    playerVz: number,
    fwdX: number,
    fwdZ: number,
    outcome: AccidentOutcome
  ) => {
    crash.hitState = outcome;
    crash.hitAge = 0;
    crash.baseY = wy;
    crash.pos.set(wx, wy, wz);
    const speed = Math.hypot(playerVx, playerVz);
    const dirX = speed > 1.2 ? playerVx / speed : fwdX;
    const dirZ = speed > 1.2 ? playerVz / speed : fwdZ;
    const launchBoost =
      outcome === 'fatal'
        ? Math.max(9.5, speed * 0.72)
        : outcome === 'injury'
          ? Math.max(5.8, speed * 0.52)
          : Math.max(2.6, speed * 0.32);
    crash.vx = dirX * launchBoost + (Math.random() - 0.5) * 1.8;
    crash.vz = dirZ * launchBoost + (Math.random() - 0.5) * 1.8;
    crash.vy = outcome === 'fatal' ? 5.6 : outcome === 'injury' ? 3.8 : 1.9;
  };

  const stepPedestrianCrash = (crash: CrashState, rig: PedestrianRig, dt: number) => {
    crash.hitAge += dt;
    if (crash.pos.y > crash.baseY || crash.vy > 0.05 || Math.hypot(crash.vx, crash.vz) > 0.15) {
      crash.vy -= 18 * dt;
      crash.pos.x += crash.vx * dt;
      crash.pos.y += crash.vy * dt;
      crash.pos.z += crash.vz * dt;
      if (crash.pos.y <= crash.baseY) {
        crash.pos.y = crash.baseY;
        crash.vy = Math.abs(crash.vy) * 0.12;
        crash.vx *= 0.62;
        crash.vz *= 0.62;
        if (crash.vy < 0.45) crash.vy = 0;
      }
    }
    rig.root.position.copy(crash.pos);

    const airborne = crash.pos.y > crash.baseY + 0.12;
    if (airborne) {
      rig.bodyGroup.rotation.x += dt * 7.5;
      rig.bodyGroup.rotation.z += dt * 3.5;
    } else if (crash.hitState === 'minor') {
      rig.bodyGroup.position.y = 0.22;
      rig.bodyGroup.rotation.set(-0.96, 0, 0.28);
      const brace = Math.sin(crash.hitAge * 5.2) * 0.14;
      rig.leftLeg.rotation.set(0.75, 0, -0.18);
      rig.rightLeg.rotation.set(0.45, 0, 0.24);
      rig.leftKnee.rotation.x = 0.9;
      rig.rightKnee.rotation.x = 0.65;
      rig.leftArm.rotation.set(-0.7 + brace, 0, -0.25);
      rig.rightArm.rotation.set(-0.4, 0, 0.55);
      rig.traumaRing.visible = false;
    } else if (crash.hitState === 'injury') {
      rig.bodyGroup.position.y = 0.14;
      rig.bodyGroup.rotation.set(-Math.PI * 0.47, 0, 0.18);
      const twitch = Math.sin(crash.hitAge * 3.0) * 0.08;
      rig.leftLeg.rotation.set(0.15 + twitch, 0, -0.26);
      rig.rightLeg.rotation.set(-0.1, 0, 0.24);
      rig.leftKnee.rotation.x = 0.25;
      rig.rightKnee.rotation.x = 0.15;
      rig.leftArm.rotation.set(0.2 + twitch, 0, -0.82);
      rig.rightArm.rotation.set(-0.15, 0, 0.72);

      rig.traumaRing.visible = true;
      const poolScale = Math.min(0.85, 0.25 + crash.hitAge * 0.35);
      rig.traumaRing.scale.set(poolScale, 1, poolScale);
      rig.traumaMat.color.setHex(0xb91c1c);
      rig.traumaMat.opacity = 0.76;
    } else {
      rig.bodyGroup.position.y = 0.11;
      rig.bodyGroup.rotation.set(Math.PI * 0.49, 0, 0.26);
      rig.leftLeg.rotation.set(0.08, 0, -0.28);
      rig.rightLeg.rotation.set(-0.12, 0, 0.30);
      rig.leftKnee.rotation.x = 0.12;
      rig.rightKnee.rotation.x = 0.08;
      rig.leftArm.rotation.set(0.15, 0, -1.12);
      rig.rightArm.rotation.set(-0.2, 0, 1.05);

      rig.traumaRing.visible = true;
      const poolScale = Math.min(1.42, 0.35 + crash.hitAge * 0.55);
      rig.traumaRing.scale.set(poolScale, 1, poolScale);
      rig.traumaMat.color.setHex(0x7f1d1d);
      rig.traumaMat.opacity = 0.92;
    }

    rig.beaconMesh.visible = true;
    rig.beaconMesh.position.y = 1.2 + Math.sin(crash.hitAge * 4.5) * 0.12;
    rig.beaconMesh.rotation.y += dt * 3.2;
    if (crash.hitState === 'fatal') {
      rig.beaconMat.color.setHex(0xdc2626);
      rig.beaconMat.emissive.setHex(0xef4444);
      rig.beaconMat.emissiveIntensity = 1.8 + Math.sin(crash.hitAge * 10) * 1.1;
    } else if (crash.hitState === 'injury') {
      rig.beaconMat.color.setHex(0xf97316);
      rig.beaconMat.emissive.setHex(0xef4444);
      rig.beaconMat.emissiveIntensity = 1.5 + Math.sin(crash.hitAge * 6) * 0.6;
    } else {
      rig.beaconMat.color.setHex(0xf59e0b);
      rig.beaconMat.emissive.setHex(0xf59e0b);
      rig.beaconMat.emissiveIntensity = 1.4;
    }
  };

  const stepCyclistCrash = (crash: CrashState, rig: CyclistRig, dt: number) => {
    crash.hitAge += dt;
    if (crash.pos.y > crash.baseY || crash.vy > 0.05 || Math.hypot(crash.vx, crash.vz) > 0.15) {
      crash.vy -= 18 * dt;
      crash.pos.x += crash.vx * dt;
      crash.pos.y += crash.vy * dt;
      crash.pos.z += crash.vz * dt;
      if (crash.pos.y <= crash.baseY) {
        crash.pos.y = crash.baseY;
        crash.vy = Math.abs(crash.vy) * 0.14;
        crash.vx *= 0.64;
        crash.vz *= 0.64;
        if (crash.vy < 0.45) crash.vy = 0;
      }
    }
    rig.root.position.copy(crash.pos);

    if (crash.hitState === 'fatal') {
      rig.bikeGroup.position.set(-1.1, 0.36, 0.45);
      rig.bikeGroup.rotation.set(0.25, 0.6, 2.72);
    } else {
      rig.bikeGroup.position.set(-0.65, 0.18, 0.25);
      rig.bikeGroup.rotation.set(0.12, 0.4, 1.38);
    }
    if (crash.hitAge < 4.5) {
      rig.frontWheel.rotation.x -= Math.max(0, 1 - crash.hitAge / 4.5) * 9 * dt;
    }

    const sep = crash.hitState === 'fatal' ? 1.85 : crash.hitState === 'injury' ? 1.25 : 0.72;
    rig.riderGroup.position.set(sep, 0.14, -0.35);
    if (crash.hitState === 'minor') {
      rig.riderGroup.rotation.set(-0.92, 0.4, 0.22);
      const brace = Math.sin(crash.hitAge * 4.5) * 0.12;
      rig.leftArm.rotation.set(0.2 + brace, 0, -0.45);
      rig.rightArm.rotation.set(0.1, 0, 0.55);
      rig.traumaRing.visible = false;
    } else if (crash.hitState === 'injury') {
      rig.riderGroup.rotation.set(-Math.PI * 0.48, 0.5, 0.18);
      const twitch = Math.sin(crash.hitAge * 2.8) * 0.08;
      rig.leftArm.rotation.set(0.3 + twitch, 0, -0.85);
      rig.rightArm.rotation.set(-0.2, 0, 0.78);
      rig.traumaRing.visible = true;
      rig.traumaRing.position.set(sep, 0.035, -0.35);
      const ps = Math.min(0.88, 0.28 + crash.hitAge * 0.35);
      rig.traumaRing.scale.set(ps, 1, ps);
      rig.traumaMat.color.setHex(0xb91c1c);
      rig.traumaMat.opacity = 0.78;
    } else {
      rig.riderGroup.rotation.set(Math.PI * 0.49, 0.65, 0.25);
      rig.leftArm.rotation.set(0.15, 0, -1.05);
      rig.rightArm.rotation.set(-0.15, 0, 0.98);
      rig.traumaRing.visible = true;
      rig.traumaRing.position.set(sep, 0.035, -0.35);
      const ps = Math.min(1.48, 0.38 + crash.hitAge * 0.55);
      rig.traumaRing.scale.set(ps, 1, ps);
      rig.traumaMat.color.setHex(0x7f1d1d);
      rig.traumaMat.opacity = 0.92;
    }

    rig.beaconMesh.visible = true;
    rig.beaconMesh.position.set(sep, 1.25 + Math.sin(crash.hitAge * 4.5) * 0.12, -0.35);
    rig.beaconMesh.rotation.y += dt * 3.2;
    rig.beaconMat.color.setHex(
      crash.hitState === 'fatal' ? 0xdc2626 : crash.hitState === 'injury' ? 0xf97316 : 0xf59e0b
    );
    rig.beaconMat.emissive.setHex(crash.hitState === 'minor' ? 0xf59e0b : 0xef4444);
    rig.beaconMat.emissiveIntensity =
      crash.hitState === 'fatal' ? 1.8 + Math.sin(crash.hitAge * 10) * 1.1 : 1.6;
  };

  const updateTraffic = (
    dt: number,
    playerX: number,
    playerZ: number,
    playerHeading: number,
    playerS: number,
    playerVx: number,
    playerVz: number,
    onBranchId: string | null
  ) => {
    nonHumanAccidentCooldown = Math.max(0, nonHumanAccidentCooldown - dt);
    let collisionImpulseX = 0;
    let collisionImpulseZ = 0;
    let collisionSeverity = 0;
    let collisionYawTorque = 0;
    let impactLabel: string | null = null;
    let impactSurface: 'metal' | 'cone' | 'hard' | 'soft' = 'hard';
    let collided = false;
    let newOvertakes = 0;
    let diversionAlert: string | null = null;
    let hazardWarning: string | null = null;
    let accidentEvent: {
      category: AccidentCategory;
      outcome: AccidentOutcome;
      label: string;
      speedKmh: number;
      marksDeducted: number;
    } | null = null;
    let hornEvent: {
      volume: number;
      pitch: number;
      pattern: 'tap' | 'double' | 'long';
      message: string;
    } | null = null;

    const fwdX = -Math.sin(playerHeading);
    const fwdZ = -Math.cos(playerHeading);
    const playerSpeedMs = Math.hypot(playerVx, playerVz);
    const playerSpeedKmh = Math.round(playerSpeedMs * 3.6);

    // Dual-circle bumper + chassis hitbox check (front bumper & rear bumper)
    const testCarImpact = (
      ox: number,
      oz: number,
      objRadius: number,
      label: string,
      surface: 'metal' | 'cone' | 'hard' | 'soft',
      bounceScale = 1.0,
      category: AccidentCategory | null = 'property'
    ): boolean => {
      const carHalfOffset = 1.35;
      const carBodyRadius = 1.02;
      const hitPoints: [number, number, number][] = [
        [playerX + fwdX * carHalfOffset, playerZ + fwdZ * carHalfOffset, 1.0], // front bumper
        [playerX - fwdX * carHalfOffset, playerZ - fwdZ * carHalfOffset, -1.0], // rear bumper
      ];
      let hit = false;
      for (let h = 0; h < hitPoints.length; h++) {
        const [hx, hz, endSign] = hitPoints[h];
        const dx = hx - ox;
        const dz = hz - oz;
        const dist = Math.hypot(dx, dz);
        const minDist = carBodyRadius + objRadius;
        if (dist < minDist) {
          const nx = dist > 0.01 ? dx / dist : -fwdX;
          const nz = dist > 0.01 ? dz / dist : -fwdZ;
          const overlap = minDist - dist;
          const vn = playerVx * nx + playerVz * nz;
          const pushMag = overlap * 10 + Math.max(2.5, playerSpeedMs * 0.65) * bounceScale;
          collisionImpulseX += nx * pushMag;
          collisionImpulseZ += nz * pushMag;
          if (vn < 0) {
            collisionImpulseX -= nx * vn * 1.15;
            collisionImpulseZ -= nz * vn * 1.15;
          }
          // Spin torque from off-center bumper hit
          const rightX = Math.cos(playerHeading);
          const rightZ = -Math.sin(playerHeading);
          const latCross = nx * rightX + nz * rightZ;
          collisionYawTorque += latCross * endSign * Math.min(2.6, 0.5 + playerSpeedMs * 0.14);

          const sev = Math.max(0.25, Math.min(1.0, playerSpeedMs / 18));
          if (sev > collisionSeverity) {
            collisionSeverity = sev;
            impactLabel = label;
            impactSurface = surface;
          }
          if (category && nonHumanAccidentCooldown <= 0 && playerSpeedMs > 1.2) {
            nonHumanAccidentCooldown = 1.05;
            const isVehicle = category === 'vehicle';
            const outcome: AccidentOutcome =
              isVehicle && playerSpeedKmh >= 42 ? 'injury' : 'minor';
            const marksDeducted =
              isVehicle
                ? playerSpeedKmh >= 42
                  ? 20
                  : 10
                : surface === 'cone'
                  ? 5
                  : 8;
            accidentEvent = {
              category,
              outcome,
              label,
              speedKmh: playerSpeedKmh,
              marksDeducted,
            };
          }
          collided = true;
          hit = true;
          break;
        }
      }
      return hit;
    };

    // 0. Static World Object Colliders (Poles, Signs, Fuel Pumps, Parked Cars, Overpass Piers, Shelters, Trees)
    for (let c = 0; c < worldColliders.length; c++) {
      const col = worldColliders[c];
      if (Math.abs(playerX - col.x) > 5.5 || Math.abs(playerZ - col.z) > 5.5) continue;
      const isParkedCar = col.label.includes('Parked Car');
      testCarImpact(
        col.x,
        col.z,
        col.radius,
        col.label,
        col.surface,
        1.05,
        isParkedCar ? 'vehicle' : 'property'
      );
    }

    // 0b. Waiting Bus Stop Commuters
    busStopPeds.forEach((bp) => {
      if (bp.crash.hitState !== 'none') {
        stepPedestrianCrash(bp.crash, bp.rig, dt);
        return;
      }
      if (Math.abs(playerX - bp.crash.pos.x) > 5 || Math.abs(playerZ - bp.crash.pos.z) > 5) {
        return;
      }
      if (
        testCarImpact(
          bp.crash.pos.x,
          bp.crash.pos.z,
          0.55,
          'Bus Stop Commuter',
          'soft',
          0.28,
          null
        )
      ) {
        const { outcome, marks } = classifyHumanImpact(playerSpeedMs);
        triggerVictimImpact(
          bp.crash,
          bp.crash.pos.x,
          bp.crash.baseY,
          bp.crash.pos.z,
          playerVx,
          playerVz,
          fwdX,
          fwdZ,
          outcome
        );
        accidentEvent = {
          category: 'pedestrian',
          outcome,
          label: 'Bus Stop Commuter',
          speedKmh: playerSpeedKmh,
          marksDeducted: marks,
        };
      }
    });

    // 1. Update Intersections (Traffic Signals + Cross-Road Traffic + Crosswalk Pedestrians)
    intersectionRuntimes.forEach((inter) => {
      inter.cycleTimer = (inter.cycleTimer + dt) % 19.5;
      if (inter.cycleTimer < 8.5) inter.phase = 'main_green';
      else if (inter.cycleTimer < 10.7) inter.phase = 'main_amber';
      else if (inter.cycleTimer < 17.7) inter.phase = 'cross_green';
      else inter.phase = 'cross_amber';

      inter.mainRedMat.emissiveIntensity =
        inter.phase === 'cross_green' || inter.phase === 'cross_amber' ? 3.2 : 0.12;
      inter.mainAmberMat.emissiveIntensity = inter.phase === 'main_amber' ? 3.0 : 0.12;
      inter.mainGreenMat.emissiveIntensity = inter.phase === 'main_green' ? 3.0 : 0.12;

      const crossAllowed = inter.phase === 'cross_green';
      inter.crossCars.forEach((cc, cIdx) => {
        const approachingStopLine =
          (cc.dir === 1 && cc.lateralPos < -halfW - 2.5 && cc.lateralPos > -halfW - 14) ||
          (cc.dir === -1 && cc.lateralPos > halfW + 2.5 && cc.lateralPos < halfW + 14);
        const holdForRed = !crossAllowed && approachingStopLine;
        if (!holdForRed) {
          cc.lateralPos += cc.speedMs * cc.dir * dt;
          if (cc.lateralPos > 40) cc.lateralPos = -40;
          if (cc.lateralPos < -40) cc.lateralPos = 40;
          cc.rig.wheels.forEach((w) => {
            w.rotation.x -= (cc.speedMs / 0.36) * dt;
          });
        }
        cc.rig.brakeMat.emissiveIntensity = holdForRed ? 2.6 : 0.7;

        const wPos = inter.sample.point
          .clone()
          .addScaledVector(inter.sample.right, cc.lateralPos)
          .addScaledVector(inter.sample.tangent, cc.dir > 0 ? 2.6 : -2.6);
        cc.rig.root.position.copy(wPos);
        cc.rig.root.rotation.y =
          Math.atan2(-inter.sample.tangent.x, -inter.sample.tangent.z) +
          (cc.dir > 0 ? -Math.PI / 2 : Math.PI / 2);

        testCarImpact(
          wPos.x,
          wPos.z,
          cIdx === 0 ? 2.4 : 1.5,
          cIdx === 0 ? 'City Transit Bus' : 'Crossroad Sedan',
          'metal',
          1.15,
          'vehicle'
        );
      });

      inter.crossPeds.forEach((cp) => {
        if (cp.crash.hitState !== 'none') {
          stepPedestrianCrash(cp.crash, cp.rig, dt);
          return;
        }
        cp.yieldTimer = Math.max(0, cp.yieldTimer - dt);

        const curPos = inter.sample.point
          .clone()
          .addScaledVector(inter.sample.right, cp.lateralPos)
          .addScaledVector(inter.sample.tangent, -cp.zOff);

        // Check if player or any AI traffic car is approaching this pedestrian's crosswalk lane
        let carThreat = false;
        const pDx = curPos.x - playerX;
        const pDz = curPos.z - playerZ;
        const pDist = Math.hypot(pDx, pDz);
        if (pDist < 17 && playerSpeedMs > 1.0 && (pDx * fwdX + pDz * fwdZ) > 0.5) {
          carThreat = true;
        }
        if (!carThreat) {
          for (let ti = 0; ti < traffic.length; ti++) {
            const ag = traffic[ti];
            if (ag.currentSpeedMs < 1.2) continue;
            const tdx = curPos.x - ag.worldPos.x;
            const tdz = curPos.z - ag.worldPos.z;
            const td = Math.hypot(tdx, tdz);
            if (td < 15 && tdx * -Math.sin(ag.heading) + tdz * -Math.cos(ag.heading) > 0.8) {
              carThreat = true;
              break;
            }
          }
        }

        const honkedOrThreat = cp.yieldTimer > 0 || carThreat;
        const onAsphalt = Math.abs(cp.lateralPos) < halfW + 0.55;
        let movingNow = false;
        let strideMult = 1.0;

        if (honkedOrThreat) {
          if (onAsphalt) {
            // Urgently step/jog toward the nearest sidewalk curb to clear the lane
            const escapeDir: 1 | -1 = cp.lateralPos >= 0 ? 1 : -1;
            cp.dir = escapeDir;
            const dodgeSpeed = cp.yieldTimer > 0 ? 3.9 : 3.1;
            cp.lateralPos += dodgeSpeed * escapeDir * dt;
            cp.phase += dt * 13.5;
            movingNow = true;
            strideMult = 1.3;
          } else {
            // Wait safely on the curb while vehicle passes or horn yield is active
            movingNow = false;
          }
        } else {
          const pShouldWalk = inter.phase === 'cross_green' || onAsphalt;
          if (pShouldWalk) {
            cp.lateralPos += 1.55 * cp.dir * dt;
            cp.phase += dt * 7.5;
            if (cp.lateralPos > halfW + 2.7) cp.dir = -1;
            if (cp.lateralPos < -halfW - 2.7) cp.dir = 1;
            movingNow = true;
          }
        }

        const walkSwing = movingNow ? Math.sin(cp.phase) * 0.55 * strideMult : 0;
        cp.rig.leftLeg.rotation.set(walkSwing, 0, 0);
        cp.rig.rightLeg.rotation.set(-walkSwing, 0, 0);
        cp.rig.leftKnee.rotation.x = movingNow ? Math.max(0, -walkSwing * 0.7) : 0;
        cp.rig.rightKnee.rotation.x = movingNow ? Math.max(0, walkSwing * 0.7) : 0;
        cp.rig.leftArm.rotation.set(-walkSwing * 0.8, 0, -0.08);
        cp.rig.rightArm.rotation.set(walkSwing * 0.8, 0, 0.08);

        const pPos = inter.sample.point
          .clone()
          .addScaledVector(inter.sample.right, cp.lateralPos)
          .addScaledVector(inter.sample.tangent, -cp.zOff);
        cp.rig.root.position.copy(pPos);
        cp.rig.root.rotation.y =
          Math.atan2(-inter.sample.tangent.x, -inter.sample.tangent.z) +
          (movingNow
            ? cp.dir > 0
              ? -Math.PI / 2
              : Math.PI / 2
            : cp.lateralPos >= 0
              ? Math.PI / 2
              : -Math.PI / 2);

        const dPed = Math.hypot(playerX - pPos.x, playerZ - pPos.z);
        if (dPed < 5.0 && dPed >= 2.1 && onAsphalt) {
          hazardWarning = 'PEDESTRIAN CROSSING — Yield or Honk (H)!';
        }
        if (testCarImpact(pPos.x, pPos.z, 0.58, 'Crosswalk Pedestrian', 'soft', 0.28, null)) {
          const { outcome, marks } = classifyHumanImpact(playerSpeedMs);
          triggerVictimImpact(
            cp.crash,
            pPos.x,
            pPos.y,
            pPos.z,
            playerVx,
            playerVz,
            fwdX,
            fwdZ,
            outcome
          );
          accidentEvent = {
            category: 'pedestrian',
            outcome,
            label: 'Crosswalk Pedestrian',
            speedKmh: playerSpeedKmh,
            marksDeducted: marks,
          };
        }
      });
    });

    // 2. Update Overhead Flyover Vehicles
    overheadVehicles.forEach((ov) => {
      ov.phase = (ov.phase + ov.speed * dt) % (ov.spanHalfLen * 2);
      const xPos = -ov.spanHalfLen + ov.phase;
      ov.rig.root.position.set(xPos, ov.yOffset, -2.0);
      ov.rig.wheels.forEach((w) => {
        w.rotation.x -= (ov.speed / 0.38) * dt;
      });
    });

    // 3. Dynamic Diversion Surprise Spawning + Knockable Cones/Barriers
    branchRuntimes.forEach((br) => {
      const distPastFork = ((playerS - br.startS + 1) % 1) * totalLength;
      if (onBranchId === br.id && !br.playerVisitedFork) {
        br.playerVisitedFork = true;
        const rolled = rollSurpriseKind();
        br.rolledHazard = rolled;
        br.conesGroup.visible = rolled === 'bridge_work';
        br.bridgeWorkActive = rolled === 'bridge_work';
        if (rolled === 'bridge_work') {
          br.knockables.forEach((kn) => {
            kn.hit = false;
            kn.vx = 0;
            kn.vy = 0;
            kn.vz = 0;
            kn.mesh.position.copy(kn.basePos);
            kn.mesh.rotation.set(0, kn.baseYaw, 0);
          });
        }
        br.cyclists.forEach((c) => {
          c.rig.root.visible = rolled === 'bikes' || c.crash.hitState !== 'none';
        });
        br.pedestrians.forEach((p) => {
          p.rig.root.visible = rolled === 'pedestrians' || p.crash.hitState !== 'none';
        });
        if (br.crossVan) {
          br.crossVan.rig.root.visible = rolled === 'cross_traffic';
        }
        const chosenDir = br.side === 'left' ? 'Left Branch' : 'Right Branch';
        const hazardDesc =
          rolled === 'bikes'
            ? 'Cyclists Ahead on Bypass!'
            : rolled === 'pedestrians'
              ? 'Pedestrian Crosswalk Active Ahead!'
              : rolled === 'bridge_work'
                ? 'Bridge Roadwork & Cones Narrowing Lane!'
                : rolled === 'cross_traffic'
                  ? 'Uncontrolled Crossroad Vehicle Ahead!'
                  : 'Open Scenic Bridge Ahead';
        diversionAlert = `${chosenDir} Chosen — ${hazardDesc}`;
      } else if (!onBranchId && distPastFork > 18 && distPastFork < 80 && !br.mainChosenRolled) {
        br.mainChosenRolled = true;
        const mainRoll = rollSurpriseKind();
        const mainDir = br.side === 'left' ? 'Right Main Road' : 'Left Main Road';
        diversionAlert = `${mainDir} Chosen — ${
          mainRoll === 'bikes'
            ? 'Watch for Shoulder Cyclists!'
            : mainRoll === 'pedestrians'
              ? 'Crosswalk Pedestrians Ahead!'
              : mainRoll === 'cross_traffic'
                ? 'Junction Cross-Traffic Ahead!'
                : 'Watch Bridge & Traffic Speed'
        }`;
      }

      if (distPastFork > 260 && (br.playerVisitedFork || br.mainChosenRolled)) {
        br.playerVisitedFork = false;
        br.mainChosenRolled = false;
      }

      br.cyclists.forEach((cy) => {
        if (cy.crash.hitState !== 'none') {
          cy.rig.root.visible = true;
          stepCyclistCrash(cy.crash, cy.rig, dt);
          return;
        }
        if (br.rolledHazard !== 'bikes') return;
        cy.sNorm = (cy.sNorm + (cy.speedMs * dt) / 140) % 1;
        cy.phase += dt * 10;
        const idx = Math.floor(cy.sNorm * (br.samples.length - 1));
        const bs = br.samples[idx];
        const wPos = bs.point.clone().addScaledVector(bs.right, cy.laneOffset);
        cy.rig.root.position.copy(wPos);
        cy.rig.root.rotation.y = Math.atan2(-bs.tangent.x, -bs.tangent.z);
        cy.rig.frontWheel.rotation.x -= dt * 14;
        cy.rig.rearWheel.rotation.x -= dt * 14;
        cy.rig.pedalsGroup.rotation.x = cy.phase;
        cy.rig.leftLeg.rotation.x = 0.45 + Math.sin(cy.phase) * 0.42;
        cy.rig.rightLeg.rotation.x = 0.45 - Math.sin(cy.phase) * 0.42;
        const dCy = Math.hypot(playerX - wPos.x, playerZ - wPos.z);
        if (dCy < 5.4 && dCy >= 2.1) {
          hazardWarning = 'CYCLIST AHEAD — Keep Safe Passing Clearance!';
        }
        if (testCarImpact(wPos.x, wPos.z, 0.72, 'Cyclist', 'metal', 0.34, null)) {
          const { outcome, marks } = classifyHumanImpact(playerSpeedMs);
          triggerVictimImpact(
            cy.crash,
            wPos.x,
            wPos.y,
            wPos.z,
            playerVx,
            playerVz,
            fwdX,
            fwdZ,
            outcome
          );
          accidentEvent = {
            category: 'cyclist',
            outcome,
            label: 'Road Cyclist',
            speedKmh: playerSpeedKmh,
            marksDeducted: marks,
          };
        }
      });

      br.pedestrians.forEach((pd) => {
        if (pd.crash.hitState !== 'none') {
          pd.rig.root.visible = true;
          stepPedestrianCrash(pd.crash, pd.rig, dt);
          return;
        }
        if (br.rolledHazard !== 'pedestrians') return;
        pd.yieldTimer = Math.max(0, pd.yieldTimer - dt);

        const curPos = pd.anchor.point.clone().addScaledVector(pd.anchor.right, pd.xOff);
        const dPdCheck = Math.hypot(playerX - curPos.x, playerZ - curPos.z);
        const playerThreat =
          dPdCheck < 16 &&
          playerSpeedMs > 1.0 &&
          (curPos.x - playerX) * fwdX + (curPos.z - playerZ) * fwdZ > 0.4;
        const onLane = Math.abs(pd.xOff) < 4.4;
        let moving = true;
        let strideMult = 1.0;

        if (pd.yieldTimer > 0 || playerThreat) {
          if (onLane) {
            const escapeDir: 1 | -1 = pd.xOff >= 0 ? 1 : -1;
            pd.dir = escapeDir;
            pd.xOff += (pd.yieldTimer > 0 ? 3.8 : 3.0) * escapeDir * dt;
            pd.phase += dt * 13;
            strideMult = 1.28;
          } else {
            moving = false;
          }
        } else {
          pd.xOff += 1.45 * pd.dir * dt;
          pd.phase += dt * 7;
          if (pd.xOff > 4.9) pd.dir = -1;
          if (pd.xOff < -4.9) pd.dir = 1;
        }

        const sw = moving ? Math.sin(pd.phase) * 0.55 * strideMult : 0;
        pd.rig.leftLeg.rotation.set(sw, 0, 0);
        pd.rig.rightLeg.rotation.set(-sw, 0, 0);
        pd.rig.leftKnee.rotation.x = moving ? Math.max(0, -sw * 0.7) : 0;
        pd.rig.rightKnee.rotation.x = moving ? Math.max(0, sw * 0.7) : 0;
        pd.rig.leftArm.rotation.set(-sw * 0.75, 0, -0.08);
        pd.rig.rightArm.rotation.set(sw * 0.75, 0, 0.08);

        const pPos = pd.anchor.point.clone().addScaledVector(pd.anchor.right, pd.xOff);
        pd.rig.root.position.copy(pPos);
        pd.rig.root.rotation.y =
          Math.atan2(-pd.anchor.tangent.x, -pd.anchor.tangent.z) +
          (pd.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
        const dPd = Math.hypot(playerX - pPos.x, playerZ - pPos.z);
        if (dPd < 5.2 && dPd >= 2.0 && onLane) {
          hazardWarning = 'PEDESTRIANS ON DIVERSION — Brake or Honk (H)!';
        }
        if (testCarImpact(pPos.x, pPos.z, 0.58, 'Pedestrian', 'soft', 0.28, null)) {
          const { outcome, marks } = classifyHumanImpact(playerSpeedMs);
          triggerVictimImpact(
            pd.crash,
            pPos.x,
            pPos.y,
            pPos.z,
            playerVx,
            playerVz,
            fwdX,
            fwdZ,
            outcome
          );
          accidentEvent = {
            category: 'pedestrian',
            outcome,
            label: 'Diversion Pedestrian',
            speedKmh: playerSpeedKmh,
            marksDeducted: marks,
          };
        }
      });

      // Dynamic knockable cones & roadwork barriers on bridge work zones
      if (br.rolledHazard === 'bridge_work') {
        br.knockables.forEach((kn) => {
          if (!kn.hit) {
            const hit = testCarImpact(
              kn.basePos.x,
              kn.basePos.z,
              kn.radius,
              kn.isBarrier ? 'Roadwork Barrier' : 'Traffic Cone',
              kn.isBarrier ? 'hard' : 'cone',
              kn.isBarrier ? 0.95 : 0.22,
              'property'
            );
            if (hit) {
              kn.hit = true;
              const speedFactor = Math.max(4, playerSpeedMs * 1.15);
              kn.vx = (playerSpeedMs > 1 ? playerVx / playerSpeedMs : fwdX) * speedFactor + (Math.random() - 0.5) * 3;
              kn.vy = kn.isBarrier ? 3.2 : 5.2;
              kn.vz = (playerSpeedMs > 1 ? playerVz / playerSpeedMs : fwdZ) * speedFactor + (Math.random() - 0.5) * 3;
              kn.rotVelX = (Math.random() - 0.5) * 14;
              kn.rotVelZ = (Math.random() - 0.5) * 14;
            }
          } else {
            kn.vy -= 14 * dt;
            kn.mesh.position.x += kn.vx * dt;
            kn.mesh.position.y += kn.vy * dt;
            kn.mesh.position.z += kn.vz * dt;
            kn.mesh.rotation.x += kn.rotVelX * dt;
            kn.mesh.rotation.z += kn.rotVelZ * dt;
            if (kn.mesh.position.y < kn.basePos.y - 0.15) {
              kn.mesh.position.y = kn.basePos.y - 0.15;
              kn.vy = Math.abs(kn.vy) * 0.28;
              kn.vx *= 0.72;
              kn.vz *= 0.72;
              kn.rotVelX *= 0.6;
              kn.rotVelZ *= 0.6;
            }
          }
        });
      }

      if (br.rolledHazard === 'cross_traffic' && br.crossVan) {
        const cv = br.crossVan;
        cv.offset += 9.5 * cv.dir * dt;
        if (cv.offset > 22) cv.dir = -1;
        if (cv.offset < -22) cv.dir = 1;
        const cPos = cv.anchor.point.clone().addScaledVector(cv.anchor.right, cv.offset);
        cv.rig.root.position.copy(cPos);
        cv.rig.root.rotation.y =
          Math.atan2(-cv.anchor.tangent.x, -cv.anchor.tangent.z) +
          (cv.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
        const dVan = Math.hypot(playerX - cPos.x, playerZ - cPos.z);
        if (dVan < 13 && playerSpeedMs < 3.5 && !hornEvent && nonHumanAccidentCooldown <= 0) {
          nonHumanAccidentCooldown = 2.8;
          hornEvent = {
            volume: Math.max(0.45, 1 - dVan / 20),
            pitch: 0.82,
            pattern: 'double',
            message: 'HONK! Crossroad Van — Clear the Junction!',
          };
        }
        testCarImpact(cPos.x, cPos.z, 1.65, 'Crossroad Delivery Van', 'metal', 1.15, 'vehicle');
      }
    });

    // 4. Roaming Main Shoulder Cyclists
    shoulderCyclists.forEach((cy) => {
      if (cy.crash.hitState !== 'none') {
        stepCyclistCrash(cy.crash, cy.rig, dt);
        return;
      }
      cy.s = (cy.s + (cy.speedMs * dt) / totalLength) % 1;
      cy.phase += dt * 10;
      const smp = samples[Math.floor(cy.s * SAMPLE_COUNT) % SAMPLE_COUNT];
      const wPos = smp.point.clone().addScaledVector(smp.right, cy.laneOffset);
      cy.rig.root.position.copy(wPos);
      cy.rig.root.rotation.y = Math.atan2(-smp.tangent.x, -smp.tangent.z);
      cy.rig.frontWheel.rotation.x -= dt * 14;
      cy.rig.rearWheel.rotation.x -= dt * 14;
      cy.rig.pedalsGroup.rotation.x = cy.phase;
      cy.rig.leftLeg.rotation.x = 0.45 + Math.sin(cy.phase) * 0.42;
      cy.rig.rightLeg.rotation.x = 0.45 - Math.sin(cy.phase) * 0.42;
      const dCy = Math.hypot(playerX - wPos.x, playerZ - wPos.z);
      if (dCy < 5.0 && dCy >= 2.1) {
        hazardWarning = 'Shoulder Cyclist Nearby — Watch Curb Clearance!';
      }
      if (testCarImpact(wPos.x, wPos.z, 0.72, 'Shoulder Cyclist', 'metal', 0.34, null)) {
        const { outcome, marks } = classifyHumanImpact(playerSpeedMs);
        triggerVictimImpact(
          cy.crash,
          wPos.x,
          wPos.y,
          wPos.z,
          playerVx,
          playerVz,
          fwdX,
          fwdZ,
          outcome
        );
        accidentEvent = {
          category: 'cyclist',
          outcome,
          label: 'Shoulder Cyclist',
          speedKmh: playerSpeedKmh,
          marksDeducted: marks,
        };
      }
    });

    // 5. Main-Road AI Traffic Vehicles (with Red-Light Stopping + Accurate Vehicle Impact)
    for (let i = 0; i < traffic.length; i++) {
      const ag = traffic[i];

      ag.hornCooldown = Math.max(0, ag.hornCooldown - dt);
      let targetSpeed = ag.baseSpeedMs;
      let braking = false;
      let stoppedForRedLight = false;
      let playerBlocking = false;
      let headOnConflict = false;
      let playerDistForHorn = 999;

      const dxP = playerX - ag.worldPos.x;
      const dzP = playerZ - ag.worldPos.z;
      const distPlayer = Math.hypot(dxP, dzP);
      const tFwdX = -Math.sin(ag.heading);
      const tFwdZ = -Math.cos(ag.heading);
      const dotPlayer = dxP * tFwdX + dzP * tFwdZ;
      const headingDot = fwdX * tFwdX + fwdZ * tFwdZ;

      if (distPlayer < 25 && dotPlayer > 1.2) {
        const lateralToAgent = Math.abs(
          dxP * Math.cos(ag.heading) - dzP * Math.sin(ag.heading)
        );
        const alreadyShiftedPast = ag.isOvertaking && Math.abs(ag.overtakeOffset) > 1.35;
        if (lateralToAgent < 2.8 && !alreadyShiftedPast) {
          targetSpeed = Math.min(targetSpeed, Math.max(0, (distPlayer - 6) * 1.4));
          braking = true;
          const isOncomingFaceoff = headingDot < -0.35;
          const playerTooSlow = playerSpeedMs < Math.max(2.2, ag.baseSpeedMs * 0.58);
          if (isOncomingFaceoff || playerTooSlow) {
            playerBlocking = true;
            headOnConflict = isOncomingFaceoff;
            playerDistForHorn = distPlayer;
          }
        }
      }

      for (let k = 0; k < intersectionRuntimes.length; k++) {
        const inter = intersectionRuntimes[k];
        if (!inter.hasLights || inter.phase === 'main_green') continue;
        const dsLight =
          ag.direction === 1
            ? (inter.s - ag.s + 1) % 1
            : (ag.s - inter.s + 1) % 1;
        const distLightM = dsLight * totalLength;
        if (distLightM > 6 && distLightM < 22) {
          targetSpeed = 0;
          braking = true;
          stoppedForRedLight = true;
        }
      }

      // Check whether the opposing lane is clear so blocked cars behind can overtake a stationary driver
      const oncomingLaneClear = (() => {
        for (let j = 0; j < traffic.length; j++) {
          if (i === j) continue;
          const other = traffic[j];
          if (other.direction === ag.direction) continue;
          const dsFwd =
            ag.direction === 1
              ? (other.s - ag.s + 1) % 1
              : (ag.s - other.s + 1) % 1;
          const distAhead = dsFwd * totalLength;
          const distBehind = (1 - dsFwd) * totalLength;
          if (distAhead < 38 || distBehind < 10) return false;
        }
        return true;
      })();

      if (
        !ag.isOvertaking &&
        playerBlocking &&
        !headOnConflict &&
        !stoppedForRedLight &&
        ag.obstructTimer > 1.35 &&
        playerSpeedMs < 2.2 &&
        distPlayer > 3.2 &&
        oncomingLaneClear
      ) {
        ag.isOvertaking = true;
      }

      if (ag.isOvertaking) {
        if (stoppedForRedLight || (!oncomingLaneClear && Math.abs(ag.overtakeOffset) < 1.1)) {
          ag.isOvertaking = false;
        } else if (dotPlayer < -6.5 || distPlayer > 26) {
          ag.isOvertaking = false;
        } else {
          targetSpeed = Math.max(ag.baseSpeedMs * 0.96, 7.2);
          braking = false;
        }
      }

      if (playerBlocking && !ag.isOvertaking && (!stoppedForRedLight || headOnConflict)) {
        ag.obstructTimer += dt;
        const triggerAt = headOnConflict ? 0.14 : 0.65;
        if (ag.obstructTimer >= triggerAt && ag.hornCooldown <= 0 && !hornEvent) {
          const vol = Math.max(0.32, Math.min(1.0, 1.0 - (playerDistForHorn - 5) / 28));
          const pattern: 'tap' | 'double' | 'long' = headOnConflict
            ? 'long'
            : ag.obstructTimer > 2.2
              ? 'double'
              : 'tap';
          const vehicleName =
            ag.variant === 'bus'
              ? 'Bus'
              : ag.variant === 'van'
                ? 'Van'
                : ag.variant === 'suv'
                  ? 'SUV'
                  : 'Driver';
          hornEvent = {
            volume: vol,
            pitch: ag.hornPitch,
            pattern,
            message: headOnConflict
              ? `HONK! Wrong Lane — Oncoming ${vehicleName}!`
              : `HONK! ${vehicleName} Behind You — Keep Moving or Pull Aside!`,
          };
          ag.hornCooldown = headOnConflict ? 2.6 : 3.6 + (i % 3) * 0.4;
        }
      } else {
        ag.obstructTimer = Math.max(0, ag.obstructTimer - dt * 1.4);
      }

      for (let j = 0; j < traffic.length; j++) {
        if (i === j) continue;
        const other = traffic[j];
        if (other.direction !== ag.direction) continue;
        const ds =
          ag.direction === 1
            ? (other.s - ag.s + 1) % 1
            : (ag.s - other.s + 1) % 1;
        if (ds > 0 && ds < 22 / totalLength) {
          targetSpeed = Math.min(targetSpeed, other.currentSpeedMs * 0.85);
          braking = true;
        }
      }

      ag.currentSpeedMs += (targetSpeed - ag.currentSpeedMs) * Math.min(1, 4.5 * dt);
      ag.rig.brakeMat.emissiveIntensity = braking ? 2.5 : 0.7;

      // Smooth lateral lane-change offset while overtaking around a stopped player car
      const prevOvertakeOffset = ag.overtakeOffset;
      const targetOvertakeOffset = ag.isOvertaking ? -roadWidth * 0.48 * ag.direction : 0;
      const maxLatRate = ag.isOvertaking ? 3.4 : 2.6;
      const latDelta = targetOvertakeOffset - ag.overtakeOffset;
      ag.overtakeOffset += Math.max(-maxLatRate * dt, Math.min(maxLatRate * dt, latDelta));
      const latVel = (ag.overtakeOffset - prevOvertakeOffset) / Math.max(0.001, dt);

      const deltaS = ((ag.currentSpeedMs * dt) / totalLength) * ag.direction;
      ag.s = (ag.s + deltaS + 1) % 1;

      const sample = samples[Math.floor(ag.s * SAMPLE_COUNT) % SAMPLE_COUNT];
      ag.worldPos
        .copy(sample.point)
        .addScaledVector(sample.right, ag.laneOffset + ag.overtakeOffset);
      const baseHeading =
        Math.atan2(-sample.tangent.x, -sample.tangent.z) +
        (ag.direction === -1 ? Math.PI : 0);
      const laneChangeYaw = Math.max(
        -0.18,
        Math.min(0.18, -Math.atan2(latVel * ag.direction, Math.max(2.5, ag.currentSpeedMs)) * 0.68)
      );
      ag.heading = baseHeading;

      ag.rig.root.position.copy(ag.worldPos);
      ag.rig.root.rotation.y = baseHeading + laneChangeYaw;
      ag.rig.wheels.forEach((w) => {
        w.rotation.x -= (ag.currentSpeedMs / 0.34) * dt;
      });

      if (ag.direction === 1 && !ag.overtakenByPlayer) {
        const diff = (ag.s - playerS + 1) % 1;
        if (diff > 0.004 && diff < 0.08) {
          ag.wasAheadOfPlayer = true;
        } else if (ag.wasAheadOfPlayer && diff > 0.92 && diff < 0.996) {
          ag.overtakenByPlayer = true;
          newOvertakes++;
        }
      }

      if (distPlayer < 6.5) {
        const trafficHit = testCarImpact(
          ag.worldPos.x,
          ag.worldPos.z,
          1.45,
          'Traffic Vehicle',
          'metal',
          1.15,
          'vehicle'
        );
        if (trafficHit) {
          ag.currentSpeedMs *= 0.45;
        }
      }
    }

    return {
      collisionImpulseX,
      collisionImpulseZ,
      collisionSeverity,
      collisionYawTorque,
      impactLabel,
      impactSurface,
      collided,
      newOvertakes,
      diversionAlert,
      hazardWarning,
      accidentEvent,
      hornEvent,
    };
  };

  const resetPedRig = (rig: PedestrianRig, crash: CrashState) => {
    crash.hitState = 'none';
    crash.hitAge = 0;
    crash.vx = 0;
    crash.vy = 0;
    crash.vz = 0;
    rig.bodyGroup.position.set(0, 0, 0);
    rig.bodyGroup.rotation.set(0, 0, 0);
    rig.leftLeg.rotation.set(0, 0, 0);
    rig.rightLeg.rotation.set(0, 0, 0);
    rig.leftKnee.rotation.set(0, 0, 0);
    rig.rightKnee.rotation.set(0, 0, 0);
    rig.leftArm.rotation.set(0, 0, -0.08);
    rig.rightArm.rotation.set(0, 0, 0.08);
    rig.traumaRing.visible = false;
    rig.beaconMesh.visible = false;
  };

  const resetCycRig = (rig: CyclistRig, crash: CrashState) => {
    crash.hitState = 'none';
    crash.hitAge = 0;
    crash.vx = 0;
    crash.vy = 0;
    crash.vz = 0;
    rig.bikeGroup.position.set(0, 0, 0);
    rig.bikeGroup.rotation.set(0, 0, 0);
    rig.riderGroup.position.set(0, 0, 0);
    rig.riderGroup.rotation.set(0, 0, 0);
    rig.leftArm.rotation.set(0.72, 0, 0.08);
    rig.rightArm.rotation.set(0.72, 0, -0.08);
    rig.traumaRing.visible = false;
    rig.traumaRing.position.set(0, 0.035, 0);
    rig.beaconMesh.visible = false;
  };

  const resetActors = () => {
    nonHumanAccidentCooldown = 0;
    traffic.forEach((ag) => {
      ag.hornCooldown = 0;
      ag.obstructTimer = 0;
      ag.overtakeOffset = 0;
      ag.isOvertaking = false;
    });
    busStopPeds.forEach((bp) => {
      resetPedRig(bp.rig, bp.crash);
      bp.rig.root.position.y = bp.crash.baseY;
    });
    intersectionRuntimes.forEach((inter) => {
      inter.crossPeds.forEach((cp) => {
        cp.yieldTimer = 0;
        resetPedRig(cp.rig, cp.crash);
      });
    });
    shoulderCyclists.forEach((cy) => resetCycRig(cy.rig, cy.crash));
    branchRuntimes.forEach((br) => {
      br.playerVisitedFork = false;
      br.mainChosenRolled = false;
      br.cyclists.forEach((c) => {
        resetCycRig(c.rig, c.crash);
        c.rig.root.visible = false;
      });
      br.pedestrians.forEach((p) => {
        p.yieldTimer = 0;
        resetPedRig(p.rig, p.crash);
        p.rig.root.visible = false;
      });
      br.knockables.forEach((kn) => {
        kn.hit = false;
        kn.vx = 0;
        kn.vy = 0;
        kn.vz = 0;
        kn.mesh.position.copy(kn.basePos);
        kn.mesh.rotation.set(0, kn.baseYaw, 0);
      });
    });
  };

  const triggerPlayerHorn = (
    playerX: number,
    playerZ: number,
    playerHeading: number
  ): number => {
    const fwdX = -Math.sin(playerHeading);
    const fwdZ = -Math.cos(playerHeading);
    let alertedCount = 0;

    intersectionRuntimes.forEach((inter) => {
      inter.crossPeds.forEach((cp) => {
        if (cp.crash.hitState !== 'none') return;
        const dx = cp.rig.root.position.x - playerX;
        const dz = cp.rig.root.position.z - playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist < 42 && (dist < 14 || dx * fwdX + dz * fwdZ > -2)) {
          cp.yieldTimer = 4.2;
          alertedCount++;
        }
      });
    });

    branchRuntimes.forEach((br) => {
      if (br.rolledHazard !== 'pedestrians') return;
      br.pedestrians.forEach((pd) => {
        if (pd.crash.hitState !== 'none') return;
        const dx = pd.rig.root.position.x - playerX;
        const dz = pd.rig.root.position.z - playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist < 42 && (dist < 14 || dx * fwdX + dz * fwdZ > -2)) {
          pd.yieldTimer = 4.2;
          alertedCount++;
        }
      });
    });

    return alertedCount;
  };

  return {
    curve,
    samples,
    roadWidth,
    totalLength,
    groundGroup,
    roadMaterial,
    traffic,
    gates,
    weatherParticles: { rainPoints, snowPoints },
    getClosestSample,
    applyWeather,
    updateWeatherParticles,
    updateReflections,
    updateTraffic,
    resetActors,
    triggerPlayerHorn,
    dispose: () => {
      waterReflectors.forEach((r) => {
        r.dispose();
        (r.material as THREE.Material).dispose();
      });
      if (wetRoadReflector) {
        wetRoadReflector.dispose();
        (wetRoadReflector.material as THREE.Material).dispose();
      }
      disposables.forEach((d) => d.dispose());
      scene.remove(groundGroup);
      scene.remove(rainPoints);
      scene.remove(snowPoints);
    },
  };
}


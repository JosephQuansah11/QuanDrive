import * as THREE from 'three';
import { CHASSIS_SPECS } from './constants';
import {
  createCarbonTexture,
  createContactShadowTexture,
  createDashClusterTexture,
} from './textures';
import { CarCustomization } from '../types/sim';

export interface PlayerCarRig {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  wheelPivots: {
    flSteer: THREE.Group;
    frSteer: THREE.Group;
    flSpin: THREE.Group;
    frSpin: THREE.Group;
    rlSpin: THREE.Group;
    rrSpin: THREE.Group;
  };
  steeringWheel: THREE.Group;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  taillightMaterial: THREE.MeshStandardMaterial;
  headlightLeft: THREE.SpotLight;
  headlightRight: THREE.SpotLight;
  headlightBulbMat: THREE.MeshStandardMaterial;
  fogLightLeft: THREE.SpotLight;
  fogLightRight: THREE.SpotLight;
  fogBulbMat: THREE.MeshStandardMaterial;
  leftBlinkerMat: THREE.MeshStandardMaterial;
  rightBlinkerMat: THREE.MeshStandardMaterial;
  cockpitAnchor: THREE.Object3D;
  hoodAnchor: THREE.Object3D;
  chaseAnchor: THREE.Object3D;
  rearMirrorAnchor: THREE.Object3D;
  leftMirrorAnchor: THREE.Object3D;
  rightMirrorAnchor: THREE.Object3D;
  exteriorHideInCockpit: THREE.Object3D[];
  dispose: () => void;
}

export interface TrafficCarRig {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  brakeMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
}

export interface CyclistRig {
  root: THREE.Group;
  bikeGroup: THREE.Group;
  riderGroup: THREE.Group;
  frontWheel: THREE.Object3D;
  rearWheel: THREE.Object3D;
  pedalsGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  traumaRing: THREE.Mesh;
  traumaMat: THREE.MeshBasicMaterial;
  beaconMesh: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
}

export interface PedestrianRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  traumaRing: THREE.Mesh;
  traumaMat: THREE.MeshBasicMaterial;
  beaconMesh: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
}

interface BodyStation {
  z: number; // -halfL (front) .. +halfL (rear)
  yBot: number; // underbody height
  yBelt: number; // beltline / hood / fender height
  yRoof: number; // roof / windshield / trunk height
  wBot: number; // half-width at bottom
  wBelt: number; // half-width at widest shoulder/fender
  wRoof: number; // half-width at top (tumblehome)
}

/**
 * Generates a smooth multi-station lofted BufferGeometry with compound curves,
 * tapered nose/tail, fender flares, and tumblehome upper cabin.
 * Uses yTopFn / wTopFn so we can produce either a full car hull or a lower open-cabin body.
 */
function buildLoftedHullGeometry(stations: BodyStation[]): THREE.BufferGeometry {
  // 10 cross-section profile points around the car loop (right side bottom -> top -> left side bottom)
  // Points per station (symmetrical closed ring in X/Y):
  // 0: bottom center (0, yBot)
  // 1: right rocker (wBot, yBot + 0.02)
  // 2: right mid-fender (wBelt * 0.98, lerp(yBot, yBelt, 0.55))
  // 3: right beltline shoulder (wBelt * 0.92, yBelt)
  // 4: right roof cantrail (wRoof, yRoof - 0.04)
  // 5: roof crown center (0, yRoof)
  // 6: left roof cantrail (-wRoof, yRoof - 0.04)
  // 7: left beltline shoulder (-wBelt * 0.92, yBelt)
  // 8: left mid-fender (-wBelt * 0.98, lerp(yBot, yBelt, 0.55))
  // 9: left rocker (-wBot, yBot + 0.02)
  const RING_PTS = 10;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const midY = s.yBot + (s.yBelt - s.yBot) * 0.58;
    const crownY = s.yRoof + (s.wRoof > 0.25 ? 0.025 : 0.0);

    const ring: [number, number][] = [
      [0, s.yBot],
      [s.wBot, s.yBot + 0.025],
      [s.wBelt, midY],
      [s.wBelt * 0.91, s.yBelt],
      [s.wRoof, Math.max(s.yBelt, s.yRoof - 0.04)],
      [0, Math.max(s.yBelt, crownY)],
      [-s.wRoof, Math.max(s.yBelt, s.yRoof - 0.04)],
      [-s.wBelt * 0.91, s.yBelt],
      [-s.wBelt, midY],
      [-s.wBot, s.yBot + 0.025],
    ];

    for (let p = 0; p < RING_PTS; p++) {
      positions.push(ring[p][0], ring[p][1], s.z);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    const baseA = i * RING_PTS;
    const baseB = (i + 1) * RING_PTS;
    for (let p = 0; p < RING_PTS; p++) {
      const nextP = (p + 1) % RING_PTS;
      const a0 = baseA + p;
      const a1 = baseA + nextP;
      const b0 = baseB + p;
      const b1 = baseB + nextP;
      indices.push(a0, a1, b0, a1, b1, b0);
    }
  }

  // Front cap (station 0) & Rear cap (last station)
  const frontCenterIdx = positions.length / 3;
  const s0 = stations[0];
  positions.push(0, (s0.yBot + s0.yBelt) * 0.5, s0.z - 0.03);
  for (let p = 0; p < RING_PTS; p++) {
    const nextP = (p + 1) % RING_PTS;
    indices.push(frontCenterIdx, nextP, p);
  }

  const lastStart = (stations.length - 1) * RING_PTS;
  const rearCenterIdx = positions.length / 3;
  const sN = stations[stations.length - 1];
  positions.push(0, (sN.yBot + sN.yBelt) * 0.5, sN.z + 0.03);
  for (let p = 0; p < RING_PTS; p++) {
    const nextP = (p + 1) % RING_PTS;
    indices.push(rearCenterIdx, lastStart + p, lastStart + nextP);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper to create an extruded sculpted greenhouse glass shell matching side window profile
 */
function buildGreenhouseGeometry(
  halfW: number,
  pts: [number, number][],
  depthRatio = 1.0
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const w = halfW * 2 * depthRatio;
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: w,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  // Shape X (+front? no: we pass [z, y] -> rotateY(-PI/2) maps +x shape to +z)
  geo.translate(0, 0, -w / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createWheelArchFlare(radius: number, width: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.TorusGeometry(radius + 0.05, 0.065, 8, 18, Math.PI * 1.06);
  geo.rotateY(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -0.03;
  mesh.scale.set(width, 1, 1);
  return mesh;
}

function createWheelAssembly(
  radius: number,
  width: number,
  rimStyle: CarCustomization['rimStyle'],
  isLeft: boolean
): THREE.Group {
  const spinGroup = new THREE.Group();

  // Rubber Tire
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.85,
    metalness: 0.05,
  });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  // Sidewall chamfer ring
  const sidewallGeo = new THREE.TorusGeometry(radius * 0.78, radius * 0.16, 10, 24);
  sidewallGeo.rotateY(Math.PI / 2);
  const sidewallMesh = new THREE.Mesh(sidewallGeo, tireMat);
  sidewallMesh.position.x = isLeft ? -width * 0.36 : width * 0.36;
  spinGroup.add(sidewallMesh);

  // Rim Barrel
  const rimColor =
    rimStyle === 'matte_black'
      ? 0x27272a
      : rimStyle === 'bronze'
        ? 0xb47b38
        : 0xd4d4d8;
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    metalness: rimStyle === 'matte_black' ? 0.35 : 0.88,
    roughness: rimStyle === 'matte_black' ? 0.65 : 0.22,
  });

  const rimGeo = new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width * 0.86, 20);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  spinGroup.add(rim);

  // Multi-spoke face
  const spokeCount = 5;
  const spokeGeo = new THREE.BoxGeometry(0.03, radius * 1.15, 0.042);
  const faceX = isLeft ? -width * 0.44 : width * 0.44;
  for (let i = 0; i < spokeCount; i++) {
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.position.x = faceX;
    spoke.rotation.x = (i / spokeCount) * Math.PI;
    spinGroup.add(spoke);
  }

  // Brake rotor disc + red caliper inside rim
  const rotorGeo = new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, 0.03, 18);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x71717a,
    metalness: 0.9,
    roughness: 0.35,
  });
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  rotor.position.x = isLeft ? -width * 0.15 : width * 0.15;
  spinGroup.add(rotor);

  // Center cap
  const capGeo = new THREE.CylinderGeometry(0.055, 0.055, width * 0.92, 12);
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, rimMat);
  spinGroup.add(cap);

  return spinGroup;
}

export function buildPlayerCar(
  config: CarCustomization,
  isSoftwareGl: boolean
): PlayerCarRig {
  const spec = CHASSIS_SPECS[config.chassis];
  const root = new THREE.Group();
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  const disposables: { dispose: () => void }[] = [];
  const exteriorHideInCockpit: THREE.Object3D[] = [];

  // Ground contact shadow plane
  const shadowTex = createContactShadowTexture();
  disposables.push(shadowTex);
  const shadowGeo = new THREE.PlaneGeometry(spec.width * 1.35, spec.length * 1.18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  disposables.push(shadowGeo, shadowMat);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  // Automotive metallic paint
  const isMatte = config.finish === 'matte';
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(config.paintColor),
    metalness: isMatte ? 0.25 : 0.65,
    roughness: isMatte ? 0.68 : 0.2,
    clearcoat: isMatte ? 0.05 : 1.0,
    clearcoatRoughness: isMatte ? 0.6 : 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.68,
    metalness: 0.25,
  });
  const darkMeshMat = new THREE.MeshStandardMaterial({
    color: 0x09090b,
    roughness: 0.85,
    metalness: 0.1,
  });
  disposables.push(bodyMat, trimMat, darkMeshMat);

  const halfL = spec.length * 0.5;
  const halfW = spec.width * 0.5;
  const halfWb = spec.wheelbase * 0.5;

  // Sculpted Front Section (Nose -> Hood -> Cowl) as compound lofted hull
  const noseH = config.chassis === 'gt_supercar' ? 0.44 : config.chassis === 'muscle_v8' ? 0.58 : 0.52;
  const hoodTop = config.chassis === 'gt_supercar' ? 0.60 : config.chassis === 'muscle_v8' ? 0.71 : 0.66;
  const frontStations: BodyStation[] = [
    { z: -halfL - 0.02, yBot: 0.22, yBelt: 0.36, yRoof: noseH, wBot: halfW * 0.66, wBelt: halfW * 0.78, wRoof: halfW * 0.68 },
    { z: -halfL + 0.18, yBot: 0.20, yBelt: 0.48, yRoof: noseH + 0.08, wBot: halfW * 0.86, wBelt: halfW * 0.94, wRoof: halfW * 0.84 },
    { z: -halfWb, yBot: 0.24, yBelt: 0.58, yRoof: hoodTop, wBot: halfW * 0.94, wBelt: halfW * 1.03, wRoof: halfW * 0.88 },
    { z: -0.58, yBot: 0.20, yBelt: 0.64, yRoof: hoodTop + 0.05, wBot: halfW * 0.92, wBelt: halfW * 0.98, wRoof: halfW * 0.84 },
  ];
  const frontHullGeo = buildLoftedHullGeometry(frontStations);
  disposables.push(frontHullGeo);
  const frontHull = new THREE.Mesh(frontHullGeo, bodyMat);
  frontHull.castShadow = true;
  frontHull.receiveShadow = true;
  chassisGroup.add(frontHull);

  // Sculpted Rear Section (B/C Haunches -> Trunk Deck -> Tapered Bumper)
  const rearDeckY = config.chassis === 'gt_supercar' ? 0.72 : config.chassis === 'rally_awd' ? 0.78 : 0.71;
  const rearStations: BodyStation[] = [
    { z: 0.62, yBot: 0.20, yBelt: 0.66, yRoof: rearDeckY, wBot: halfW * 0.92, wBelt: halfW * 0.98, wRoof: halfW * 0.82 },
    { z: halfWb, yBot: 0.24, yBelt: 0.64, yRoof: rearDeckY + 0.03, wBot: halfW * 0.94, wBelt: halfW * 1.04, wRoof: halfW * 0.84 },
    { z: halfL - 0.16, yBot: 0.22, yBelt: 0.58, yRoof: rearDeckY - 0.02, wBot: halfW * 0.86, wBelt: halfW * 0.94, wRoof: halfW * 0.80 },
    { z: halfL + 0.02, yBot: 0.26, yBelt: 0.48, yRoof: rearDeckY - 0.07, wBot: halfW * 0.68, wBelt: halfW * 0.82, wRoof: halfW * 0.72 },
  ];
  const rearHullGeo = buildLoftedHullGeometry(rearStations);
  disposables.push(rearHullGeo);
  const rearHull = new THREE.Mesh(rearHullGeo, bodyMat);
  rearHull.castShadow = true;
  rearHull.receiveShadow = true;
  chassisGroup.add(rearHull);

  // Sculpted Left & Right Side Door Pods (curved waist + recessed door crease, leaving cockpit hollow!)
  const doorStations: BodyStation[] = [
    { z: -0.62, yBot: 0.18, yBelt: 0.46, yRoof: 0.69, wBot: 0.11, wBelt: 0.16, wRoof: 0.09 },
    { z: 0.0, yBot: 0.18, yBelt: 0.44, yRoof: 0.68, wBot: 0.10, wBelt: 0.14, wRoof: 0.08 },
    { z: 0.66, yBot: 0.18, yBelt: 0.48, yRoof: 0.70, wBot: 0.12, wBelt: 0.17, wRoof: 0.09 },
  ];
  const sideDoorGeo = buildLoftedHullGeometry(doorStations);
  disposables.push(sideDoorGeo);
  [-1, 1].forEach((side) => {
    const door = new THREE.Mesh(sideDoorGeo, bodyMat);
    door.position.x = side * (halfW * 0.86);
    door.castShadow = true;
    chassisGroup.add(door);

    // Side Rocker Skirt
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.075, spec.wheelbase * 0.76, 10),
      trimMat
    );
    skirt.rotation.x = Math.PI / 2;
    skirt.position.set(side * (halfW * 0.96), 0.19, 0.02);
    chassisGroup.add(skirt);

    // Door Handle
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.16), trimMat);
    handle.position.set(side * (halfW * 0.95), 0.60, 0.14);
    chassisGroup.add(handle);
  });

  // Underbody Cabin Floor Pan (keeps cockpit floor solid dark carbon)
  const floorGeo = new THREE.BoxGeometry(spec.width * 0.84, 0.08, 1.32);
  disposables.push(floorGeo);
  const floor = new THREE.Mesh(floorGeo, darkMeshMat);
  floor.position.set(0, 0.22, 0.02);
  chassisGroup.add(floor);

  // Flared Wheel Arch Eyebrows + Dark Wheel Well Liners
  const wellGeo = new THREE.CylinderGeometry(spec.wheelRadius + 0.07, spec.wheelRadius + 0.07, 0.34, 16, 1, false, 0, Math.PI);
  wellGeo.rotateZ(Math.PI / 2);
  wellGeo.rotateX(-Math.PI / 2);
  disposables.push(wellGeo);
  [
    [-halfW * 0.82, -halfWb],
    [halfW * 0.82, -halfWb],
    [-halfW * 0.82, halfWb],
    [halfW * 0.82, halfWb],
  ].forEach(([wx, wz]) => {
    const flare = createWheelArchFlare(spec.wheelRadius + 0.03, 1.3, bodyMat);
    flare.position.set(Math.sign(wx) * (halfW * 0.95), spec.wheelRadius, wz);
    chassisGroup.add(flare);

    const liner = new THREE.Mesh(wellGeo, darkMeshMat);
    liner.position.set(wx, spec.wheelRadius, wz);
    chassisGroup.add(liner);
  });

  // Aerodynamic Front Chin Splitter + Mesh Grille + Lower Intakes
  const splitterGeo = new THREE.CylinderGeometry(halfW * 0.96, halfW * 1.0, 0.06, 16, 1, false, -Math.PI / 2, Math.PI);
  splitterGeo.scale(1.0, 1.0, 0.32);
  disposables.push(splitterGeo);
  const splitter = new THREE.Mesh(splitterGeo, trimMat);
  splitter.position.set(0, 0.19, -halfL + 0.16);
  splitter.rotation.y = Math.PI;
  chassisGroup.add(splitter);

  const grilleGeo = new THREE.BoxGeometry(spec.width * 0.52, 0.15, 0.06);
  disposables.push(grilleGeo);
  const grille = new THREE.Mesh(grilleGeo, darkMeshMat);
  grille.position.set(0, 0.35, -halfL - 0.01);
  chassisGroup.add(grille);

  // Sculpted Hood Power Dome / Vent (chassis-specific)
  if (config.chassis === 'muscle_v8' || config.chassis === 'rally_awd') {
    const bulgeGeo = new THREE.CylinderGeometry(0.18, 0.34, 0.72, 12);
    bulgeGeo.rotateX(Math.PI / 2);
    bulgeGeo.scale(1.3, 0.28, 1.0);
    disposables.push(bulgeGeo);
    const bulge = new THREE.Mesh(bulgeGeo, config.chassis === 'rally_awd' ? trimMat : bodyMat);
    bulge.position.set(0, hoodTop + 0.01, -halfL * 0.52);
    chassisGroup.add(bulge);
  }

  // Rear Diffuser Fins & Quad/Dual Chrome Exhaust Tips
  const diffuserGeo = new THREE.BoxGeometry(spec.width * 0.82, 0.14, 0.16);
  disposables.push(diffuserGeo);
  const diffuser = new THREE.Mesh(diffuserGeo, darkMeshMat);
  diffuser.position.set(0, 0.24, halfL);
  chassisGroup.add(diffuser);

  const exhaustMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    metalness: 0.95,
    roughness: 0.2,
  });
  const exhaustGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.18, 14);
  exhaustGeo.rotateX(Math.PI / 2);
  disposables.push(exhaustMat, exhaustGeo);
  [-0.56, -0.42, 0.42, 0.56].forEach((ex) => {
    const pipe = new THREE.Mesh(exhaustGeo, exhaustMat);
    pipe.position.set(ex, 0.22, halfL + 0.02);
    chassisGroup.add(pipe);
  });

  // Racing Stripes (if metallic_stripe finish)
  if (config.finish === 'metallic_stripe') {
    const stripeMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.stripeColor),
      metalness: 0.4,
      roughness: 0.2,
      clearcoat: 1.0,
    });
    const stripeHoodGeo = new THREE.BoxGeometry(0.16, 0.02, spec.length * 0.34);
    const stripeDeckGeo = new THREE.BoxGeometry(0.16, 0.02, spec.length * 0.22);
    disposables.push(stripeMat, stripeHoodGeo, stripeDeckGeo);

    [-0.12, 0.12].forEach((sx) => {
      const sHood = new THREE.Mesh(stripeHoodGeo, stripeMat);
      sHood.position.set(sx, hoodTop + 0.015, -spec.length * 0.29);
      sHood.rotation.x = 0.09;
      chassisGroup.add(sHood);

      const sDeck = new THREE.Mesh(stripeDeckGeo, stripeMat);
      sDeck.position.set(sx, rearDeckY + 0.02, spec.length * 0.35);
      chassisGroup.add(sDeck);
    });
  }

  // Hollow Tapered Cabin Roof & Raked Pillars (so Cockpit view has unobstructed panorama!)
  const roofY = spec.height - 0.04;
  const roofCapStations: BodyStation[] = [
    { z: -0.05, yBot: roofY - 0.06, yBelt: roofY - 0.01, yRoof: roofY + 0.02, wBot: halfW * 0.72, wBelt: halfW * 0.71, wRoof: halfW * 0.62 },
    { z: 0.32, yBot: roofY - 0.06, yBelt: roofY, yRoof: roofY + 0.03, wBot: halfW * 0.73, wBelt: halfW * 0.72, wRoof: halfW * 0.63 },
    { z: config.chassis === 'rally_awd' ? 0.92 : 0.68, yBot: roofY - 0.08, yBelt: roofY - 0.02, yRoof: roofY + 0.01, wBot: halfW * 0.71, wBelt: halfW * 0.70, wRoof: halfW * 0.60 },
  ];
  const roofGeo = buildLoftedHullGeometry(roofCapStations);
  disposables.push(roofGeo);
  const roof = new THREE.Mesh(roofGeo, bodyMat);
  roof.castShadow = true;
  chassisGroup.add(roof);
  exteriorHideInCockpit.push(roof);

  // Tapered Cylindrical A-Pillars & Sculpted C-Pillars
  const aPillarGeo = new THREE.CylinderGeometry(0.032, 0.042, 0.80, 10);
  const cPillarGeo = new THREE.BoxGeometry(0.075, 0.055, 0.82);
  disposables.push(aPillarGeo, cPillarGeo);
  [-1, 1].forEach((side) => {
    const aPillar = new THREE.Mesh(aPillarGeo, trimMat);
    aPillar.position.set(side * (halfW * 0.76), (0.68 + roofY) * 0.5, -0.32);
    aPillar.rotation.x = -0.84;
    aPillar.rotation.z = side * 0.16;
    chassisGroup.add(aPillar);

    const cPillar = new THREE.Mesh(cPillarGeo, bodyMat);
    cPillar.position.set(side * (halfW * 0.74), (0.71 + roofY) * 0.5, 0.82);
    cPillar.rotation.x = -0.58;
    cPillar.rotation.z = side * 0.16;
    chassisGroup.add(cPillar);
  });

  // Curved Windshield & Rear Window Glass
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    metalness: 0.1,
    roughness: 0.06,
    transparent: true,
    opacity: isSoftwareGl ? 0.16 : 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const windshieldGeo = new THREE.CylinderGeometry(
    halfW * 0.78,
    halfW * 0.82,
    0.84,
    16,
    1,
    true,
    -0.55,
    1.1
  );
  disposables.push(glassMat, windshieldGeo);

  const windshield = new THREE.Mesh(windshieldGeo, glassMat);
  windshield.position.set(0, (0.68 + roofY) * 0.5 - 0.12, 0.28);
  windshield.rotation.x = -Math.PI / 2 + 0.72;
  windshield.rotation.z = Math.PI;
  windshield.scale.set(1.0, 1.0, 0.75);
  windshield.renderOrder = 2;
  chassisGroup.add(windshield);

  const rearGlassGeo = new THREE.PlaneGeometry(spec.width * 0.66, 0.74);
  disposables.push(rearGlassGeo);
  const rearGlass = new THREE.Mesh(rearGlassGeo, glassMat);
  rearGlass.position.set(0, (0.72 + roofY) * 0.5, 0.84);
  rearGlass.rotation.x = Math.PI / 2 - 0.62;
  rearGlass.renderOrder = 2;
  chassisGroup.add(rearGlass);

  // Windshield Wipers
  const wiperGeo = new THREE.BoxGeometry(0.46, 0.018, 0.022);
  wiperGeo.translate(0.22, 0, 0);
  disposables.push(wiperGeo);

  const wiperLeft = new THREE.Group();
  wiperLeft.position.set(-0.34, 0.69, -0.58);
  wiperLeft.rotation.x = -0.78;
  wiperLeft.add(new THREE.Mesh(wiperGeo, trimMat));
  chassisGroup.add(wiperLeft);

  const wiperRight = new THREE.Group();
  wiperRight.position.set(0.05, 0.69, -0.58);
  wiperRight.rotation.x = -0.78;
  wiperRight.add(new THREE.Mesh(wiperGeo, trimMat));
  chassisGroup.add(wiperRight);
  exteriorHideInCockpit.push(wiperLeft, wiperRight);

  // Aerodynamic Tear-Drop Side Mirrors + Amber Blinker Repeaters
  const mirrorHousingGeo = new THREE.SphereGeometry(0.09, 12, 10);
  mirrorHousingGeo.scale(1.3, 0.72, 0.85);
  const mirrorStalkGeo = new THREE.CylinderGeometry(0.016, 0.02, 0.12, 8);
  const mirrorGlassGeo = new THREE.PlaneGeometry(0.14, 0.065);
  const mirrorGlassMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.96,
    roughness: 0.05,
  });
  const leftBlinkerMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.1,
    roughness: 0.2,
  });
  const rightBlinkerMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.1,
    roughness: 0.2,
  });
  const repeaterGeo = new THREE.BoxGeometry(0.13, 0.02, 0.028);
  disposables.push(
    mirrorHousingGeo,
    mirrorStalkGeo,
    mirrorGlassGeo,
    mirrorGlassMat,
    leftBlinkerMat,
    rightBlinkerMat,
    repeaterGeo
  );

  [-1, 1].forEach((side) => {
    const stalk = new THREE.Mesh(mirrorStalkGeo, trimMat);
    stalk.position.set(side * (halfW * 0.93), 0.71, -0.32);
    stalk.rotation.z = -side * 0.65;
    chassisGroup.add(stalk);

    const mirror = new THREE.Mesh(mirrorHousingGeo, bodyMat);
    mirror.position.set(side * (halfW * 1.01), 0.75, -0.32);
    chassisGroup.add(mirror);

    const mGlass = new THREE.Mesh(mirrorGlassGeo, mirrorGlassMat);
    mGlass.position.set(side * (halfW * 1.01), 0.75, -0.255);
    chassisGroup.add(mGlass);

    const rep = new THREE.Mesh(
      repeaterGeo,
      side < 0 ? leftBlinkerMat : rightBlinkerMat
    );
    rep.position.set(side * (halfW * 1.01), 0.74, -0.39);
    chassisGroup.add(rep);
  });

  // Rear Spoiler
  if (config.spoiler === 'lip') {
    const lipGeo = new THREE.CylinderGeometry(0.04, 0.055, spec.width * 0.78, 10);
    lipGeo.rotateZ(Math.PI / 2);
    disposables.push(lipGeo);
    const lip = new THREE.Mesh(lipGeo, trimMat);
    lip.position.set(0, rearDeckY + 0.04, halfL - 0.08);
    chassisGroup.add(lip);
  } else if (config.spoiler === 'gt_wing') {
    const wingBladeGeo = new THREE.BoxGeometry(spec.width * 0.94, 0.036, 0.24);
    const pylonGeo = new THREE.BoxGeometry(0.035, 0.24, 0.14);
    const endplateGeo = new THREE.BoxGeometry(0.028, 0.14, 0.28);
    disposables.push(wingBladeGeo, pylonGeo, endplateGeo);

    const wingGroup = new THREE.Group();
    wingGroup.position.set(0, rearDeckY + 0.22, halfL - 0.12);
    const blade = new THREE.Mesh(wingBladeGeo, trimMat);
    blade.rotation.x = 0.12;
    blade.castShadow = true;
    wingGroup.add(blade);

    [-0.42, 0.42].forEach((px) => {
      const pylon = new THREE.Mesh(pylonGeo, trimMat);
      pylon.position.set(px, -0.11, 0);
      wingGroup.add(pylon);
    });
    [-spec.width * 0.47, spec.width * 0.47].forEach((ex) => {
      const ep = new THREE.Mesh(endplateGeo, bodyMat);
      ep.position.set(ex, 0, 0);
      wingGroup.add(ep);
    });
    chassisGroup.add(wingGroup);
  }

  // Swept Projector Headlights, Fog Lamps & Real SpotLight Beams
  const headlightBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });
  const fogBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.2,
    roughness: 0.15,
  });
  const hlGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.24, 10);
  hlGeo.rotateZ(Math.PI / 2);
  const fogGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.06, 12);
  fogGeo.rotateX(Math.PI / 2);
  const cornerBlinkerGeo = new THREE.BoxGeometry(0.11, 0.06, 0.08);
  disposables.push(headlightBulbMat, fogBulbMat, hlGeo, fogGeo, cornerBlinkerGeo);

  const hlOffsetX = spec.width * 0.31;
  [-hlOffsetX, hlOffsetX].forEach((hx) => {
    const hl = new THREE.Mesh(hlGeo, headlightBulbMat);
    hl.position.set(hx, 0.47, -halfL + 0.06);
    hl.rotation.y = Math.sign(hx) * -0.25;
    chassisGroup.add(hl);

    const fogLamp = new THREE.Mesh(fogGeo, fogBulbMat);
    fogLamp.position.set(hx * 0.94, 0.29, -halfL + 0.05);
    chassisGroup.add(fogLamp);

    const frontBlinker = new THREE.Mesh(
      cornerBlinkerGeo,
      hx < 0 ? leftBlinkerMat : rightBlinkerMat
    );
    frontBlinker.position.set(hx + Math.sign(hx) * 0.14, 0.46, -halfL + 0.12);
    frontBlinker.rotation.y = Math.sign(hx) * -0.3;
    chassisGroup.add(frontBlinker);
  });

  const headlightLeft = new THREE.SpotLight(0xfff7ed, 38, 95, Math.PI / 4.8, 0.42, 1.15);
  headlightLeft.position.set(-hlOffsetX, 0.52, -halfL);
  headlightLeft.target.position.set(-hlOffsetX * 0.4, 0.0, -32);
  chassisGroup.add(headlightLeft);
  chassisGroup.add(headlightLeft.target);

  const headlightRight = new THREE.SpotLight(0xfff7ed, 38, 95, Math.PI / 4.8, 0.42, 1.15);
  headlightRight.position.set(hlOffsetX, 0.52, -halfL);
  headlightRight.target.position.set(hlOffsetX * 0.4, 0.0, -32);
  chassisGroup.add(headlightRight);
  chassisGroup.add(headlightRight.target);

  const fogLightLeft = new THREE.SpotLight(0xfde68a, 0, 55, Math.PI / 3.2, 0.65, 1.2);
  fogLightLeft.position.set(-hlOffsetX * 0.94, 0.30, -halfL);
  fogLightLeft.target.position.set(-hlOffsetX * 1.4, -0.3, -18);
  chassisGroup.add(fogLightLeft);
  chassisGroup.add(fogLightLeft.target);

  const fogLightRight = new THREE.SpotLight(0xfde68a, 0, 55, Math.PI / 3.2, 0.65, 1.2);
  fogLightRight.position.set(hlOffsetX * 0.94, 0.30, -halfL);
  fogLightRight.target.position.set(hlOffsetX * 1.4, -0.3, -18);
  chassisGroup.add(fogLightRight);
  chassisGroup.add(fogLightRight.target);

  // Wraparound Taillights + Rear Blinkers
  const taillightMaterial = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });
  const tlGeo = new THREE.BoxGeometry(0.34, 0.08, 0.06);
  disposables.push(taillightMaterial, tlGeo);
  [-hlOffsetX, hlOffsetX].forEach((tx) => {
    const tl = new THREE.Mesh(tlGeo, taillightMaterial);
    tl.position.set(tx * 0.86, 0.55, halfL - 0.04);
    tl.rotation.y = Math.sign(tx) * 0.2;
    chassisGroup.add(tl);

    const rearBlinker = new THREE.Mesh(
      cornerBlinkerGeo,
      tx < 0 ? leftBlinkerMat : rightBlinkerMat
    );
    rearBlinker.position.set(tx + Math.sign(tx) * 0.14, 0.55, halfL - 0.08);
    rearBlinker.rotation.y = Math.sign(tx) * 0.25;
    chassisGroup.add(rearBlinker);
  });

  // ---------------------------------------------------------------------------
  // DETAILED COCKPIT INTERIOR (Seats, Curved Dash, Carbon Console, Wheel)
  // ---------------------------------------------------------------------------
  const cockpitGroup = new THREE.Group();
  chassisGroup.add(cockpitGroup);
  exteriorHideInCockpit.push(cockpitGroup);

  const carbonTex = createCarbonTexture();
  const clusterTex = createDashClusterTexture();
  disposables.push(carbonTex, clusterTex);

  const dashMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    color: 0x27272a,
    roughness: 0.65,
    metalness: 0.2,
  });
  const clusterMat = new THREE.MeshStandardMaterial({
    map: clusterTex,
    emissiveMap: clusterTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.85 });
  disposables.push(dashMat, clusterMat, seatMat);

  // Dashboard Main Cowl
  const dashGeo = new THREE.BoxGeometry(spec.width * 0.78, 0.20, 0.42);
  disposables.push(dashGeo);
  const dash = new THREE.Mesh(dashGeo, dashMat);
  dash.position.set(0, 0.66, -0.38);
  cockpitGroup.add(dash);

  // Bucket Seats (Driver + Passenger)
  const seatBaseGeo = new THREE.BoxGeometry(0.44, 0.12, 0.48);
  const seatBackGeo = new THREE.BoxGeometry(0.42, 0.58, 0.12);
  const headrestGeo = new THREE.BoxGeometry(0.22, 0.16, 0.10);
  disposables.push(seatBaseGeo, seatBackGeo, headrestGeo);
  [-0.34, 0.34].forEach((sx) => {
    const sBase = new THREE.Mesh(seatBaseGeo, seatMat);
    sBase.position.set(sx, 0.34, 0.16);
    const sBack = new THREE.Mesh(seatBackGeo, seatMat);
    sBack.position.set(sx, 0.64, 0.39);
    sBack.rotation.x = 0.18;
    const hRest = new THREE.Mesh(headrestGeo, seatMat);
    hRest.position.set(sx, 0.97, 0.43);
    cockpitGroup.add(sBase, sBack, hRest);
  });

  // Instrument Hood Binnacle (Driver Left Side: x = -0.34)
  const binnacleGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.26, 14, 1, false, -Math.PI * 0.5, Math.PI);
  binnacleGeo.rotateX(Math.PI / 2);
  disposables.push(binnacleGeo);
  const binnacle = new THREE.Mesh(binnacleGeo, trimMat);
  binnacle.position.set(-0.34, 0.74, -0.35);
  cockpitGroup.add(binnacle);

  // Glowing Gauge Cluster Face
  const clusterGeo = new THREE.PlaneGeometry(0.35, 0.12);
  disposables.push(clusterGeo);
  const clusterScreen = new THREE.Mesh(clusterGeo, clusterMat);
  clusterScreen.position.set(-0.34, 0.78, -0.225);
  cockpitGroup.add(clusterScreen);

  // Center Tunnel & Gear Shifter
  const consoleGeo = new THREE.BoxGeometry(0.24, 0.18, 0.86);
  const shiftStickGeo = new THREE.CylinderGeometry(0.012, 0.016, 0.16, 8);
  const shiftKnobGeo = new THREE.SphereGeometry(0.028, 10, 10);
  disposables.push(consoleGeo, shiftStickGeo, shiftKnobGeo);
  const centerConsole = new THREE.Mesh(consoleGeo, dashMat);
  centerConsole.position.set(0, 0.52, 0.02);
  const shiftStick = new THREE.Mesh(shiftStickGeo, exhaustMat);
  shiftStick.position.set(0, 0.68, -0.08);
  const shiftKnob = new THREE.Mesh(shiftKnobGeo, trimMat);
  shiftKnob.position.set(0, 0.76, -0.08);
  cockpitGroup.add(centerConsole, shiftStick, shiftKnob);

  // Rearview Mirror mounted at top of windshield
  const rvmGeo = new THREE.BoxGeometry(0.22, 0.055, 0.04);
  disposables.push(rvmGeo);
  const rvm = new THREE.Mesh(rvmGeo, trimMat);
  rvm.position.set(0, roofY - 0.09, -0.18);
  cockpitGroup.add(rvm);

  // 3D Rotating Steering Wheel Group
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.34, 0.76, -0.13);
  steeringWheel.rotation.x = -0.24;
  cockpitGroup.add(steeringWheel);

  const wheelRimGeo = new THREE.TorusGeometry(0.155, 0.019, 12, 32);
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.55,
    metalness: 0.15,
  });
  const spokeMetalMat = new THREE.MeshStandardMaterial({
    color: 0xa1a1aa,
    metalness: 0.88,
    roughness: 0.25,
  });
  const topStripeMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.3,
    roughness: 0.4,
  });
  disposables.push(wheelRimGeo, wheelMat, spokeMetalMat, topStripeMat);

  const wheelRim = new THREE.Mesh(wheelRimGeo, wheelMat);
  steeringWheel.add(wheelRim);

  const stripeGeo = new THREE.TorusGeometry(0.155, 0.021, 8, 8, 0.22);
  stripeGeo.rotateZ(Math.PI / 2 - 0.11);
  disposables.push(stripeGeo);
  steeringWheel.add(new THREE.Mesh(stripeGeo, topStripeMat));

  const hubGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.035, 16);
  hubGeo.rotateX(Math.PI / 2);
  disposables.push(hubGeo);
  steeringWheel.add(new THREE.Mesh(hubGeo, wheelMat));

  const hSpokeGeo = new THREE.BoxGeometry(0.28, 0.026, 0.018);
  const vSpokeGeo = new THREE.BoxGeometry(0.028, 0.14, 0.018);
  disposables.push(hSpokeGeo, vSpokeGeo);
  steeringWheel.add(new THREE.Mesh(hSpokeGeo, spokeMetalMat));
  const vSpoke = new THREE.Mesh(vSpokeGeo, spokeMetalMat);
  vSpoke.position.y = -0.08;
  steeringWheel.add(vSpoke);

  const colGeo = new THREE.CylinderGeometry(0.036, 0.042, 0.22, 12);
  colGeo.rotateX(Math.PI / 2);
  disposables.push(colGeo);
  const column = new THREE.Mesh(colGeo, trimMat);
  column.position.set(0, 0, -0.11);
  steeringWheel.add(column);

  // 4 Wheel Assemblies
  const halfTrack = spec.trackWidth / 2;
  const wheelY = spec.wheelRadius;

  const flSteer = new THREE.Group();
  flSteer.position.set(-halfTrack, wheelY, -halfWb);
  const frSteer = new THREE.Group();
  frSteer.position.set(halfTrack, wheelY, -halfWb);

  const flSpin = createWheelAssembly(spec.wheelRadius, 0.24, config.rimStyle, true);
  const frSpin = createWheelAssembly(spec.wheelRadius, 0.24, config.rimStyle, false);
  const rlSpin = createWheelAssembly(spec.wheelRadius, 0.26, config.rimStyle, true);
  const rrSpin = createWheelAssembly(spec.wheelRadius, 0.26, config.rimStyle, false);

  rlSpin.position.set(-halfTrack, wheelY, halfWb);
  rrSpin.position.set(halfTrack, wheelY, halfWb);

  flSteer.add(flSpin);
  frSteer.add(frSpin);
  root.add(flSteer, frSteer, rlSpin, rrSpin);

  // Hide all player car exterior geometry (bonnet, fenders, mirrors, wheels, tires, 3D dash) in cockpit view
  // so only the realistic full-screen dashboard overlay & open road ahead are visible (keep SpotLights active).
  exteriorHideInCockpit.push(flSteer, frSteer, rlSpin, rrSpin, contactShadow);
  chassisGroup.children.forEach((child) => {
    if (
      child === headlightLeft ||
      child === headlightRight ||
      child === headlightLeft.target ||
      child === headlightRight.target ||
      child === fogLightLeft ||
      child === fogLightRight ||
      child === fogLightLeft.target ||
      child === fogLightRight.target
    ) {
      return;
    }
    if (!exteriorHideInCockpit.includes(child)) {
      exteriorHideInCockpit.push(child);
    }
  });

  // Camera Anchors (cockpit positioned at the left-hand-drive driver seat above the cowl)
  const cockpitAnchor = new THREE.Object3D();
  cockpitAnchor.position.set(-spec.width * 0.36, Math.min(spec.height + 0.08, 1.28), -0.96);
  chassisGroup.add(cockpitAnchor);

  const hoodAnchor = new THREE.Object3D();
  hoodAnchor.position.set(0, 0.86, -0.45);
  chassisGroup.add(hoodAnchor);

  const chaseAnchor = new THREE.Object3D();
  chaseAnchor.position.set(0, 2.25, 5.4);
  root.add(chaseAnchor);

  const rearMirrorAnchor = new THREE.Object3D();
  rearMirrorAnchor.position.set(0, spec.height - 0.12, spec.length * 0.42);
  chassisGroup.add(rearMirrorAnchor);

  const leftMirrorAnchor = new THREE.Object3D();
  leftMirrorAnchor.position.set(-spec.width * 0.54, 0.80, -0.25);
  chassisGroup.add(leftMirrorAnchor);

  const rightMirrorAnchor = new THREE.Object3D();
  rightMirrorAnchor.position.set(spec.width * 0.54, 0.80, -0.25);
  chassisGroup.add(rightMirrorAnchor);

  return {
    root,
    chassisGroup,
    wheelPivots: { flSteer, frSteer, flSpin, frSpin, rlSpin, rrSpin },
    steeringWheel,
    wiperLeft,
    wiperRight,
    taillightMaterial,
    headlightLeft,
    headlightRight,
    headlightBulbMat,
    fogLightLeft,
    fogLightRight,
    fogBulbMat,
    leftBlinkerMat,
    rightBlinkerMat,
    cockpitAnchor,
    hoodAnchor,
    chaseAnchor,
    rearMirrorAnchor,
    leftMirrorAnchor,
    rightMirrorAnchor,
    exteriorHideInCockpit,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material?.dispose();
          }
        }
      });
    },
  };
}

let _sharedAlloyTex: THREE.CanvasTexture | null = null;
function getSharedAlloyTexture(): THREE.CanvasTexture {
  if (_sharedAlloyTex) return _sharedAlloyTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const cx = 128;
  const cy = 128;

  // Dark tire sidewall backing + inner brake barrel
  ctx.fillStyle = '#0c0d10';
  ctx.fillRect(0, 0, 256, 256);

  // Machined outer lip
  const barrelGrad = ctx.createRadialGradient(cx, cy, 42, cx, cy, 118);
  barrelGrad.addColorStop(0, '#3f4550');
  barrelGrad.addColorStop(0.65, '#1b1f26');
  barrelGrad.addColorStop(0.88, '#9ca3af');
  barrelGrad.addColorStop(1, '#111318');
  ctx.fillStyle = barrelGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  ctx.fill();

  // Subtle metallic brake rotor & red caliper
  ctx.strokeStyle = '#6b7280';
  ctx.lineWidth = 28;
  ctx.beginPath();
  ctx.arc(cx, cy, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(cx + 38, cy - 24, 24, 48);

  // 5 diamond-cut twin Y-spokes
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((i * Math.PI * 2) / 5);
    ctx.fillStyle = '#e5e7eb';
    ctx.beginPath();
    ctx.moveTo(-10, -24);
    ctx.lineTo(-28, -110);
    ctx.lineTo(-14, -114);
    ctx.lineTo(0, -34);
    ctx.lineTo(14, -114);
    ctx.lineTo(28, -110);
    ctx.lineTo(10, -24);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // Center cap + 5 lug bolts
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.arc(cx, cy, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 14, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 + 0.31;
    ctx.fillStyle = '#d1d5db';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 33, cy + Math.sin(a) * 33, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _sharedAlloyTex = tex;
  return tex;
}

const _plateCache = new Map<string, THREE.CanvasTexture>();
function getLicensePlateTexture(code: string): THREE.CanvasTexture {
  const existing = _plateCache.get(code);
  if (existing) return existing;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);
  // Blue euro band
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 34, 64);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('★', 17, 26);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('AP', 17, 50);
  // Border
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  // Characters
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 38px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 144, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _plateCache.set(code, tex);
  return tex;
}

export function buildTrafficCar(
  variant: 'sedan' | 'suv' | 'van' | 'bus',
  colorHex: string,
  shadowTex: THREE.Texture
): TrafficCarRig {
  const root = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const seed = hashColorSeed(colorHex + variant);

  const isBus = variant === 'bus';
  const length = isBus ? 9.4 : variant === 'van' ? 4.85 : variant === 'suv' ? 4.55 : 4.28;
  const width = isBus ? 2.42 : variant === 'van' ? 1.96 : variant === 'suv' ? 1.90 : 1.84;
  const halfL = length * 0.5;
  const halfW = width * 0.5;

  // Ground contact shadow (wider & soft for realistic asphalt seating)
  const shadowGeo = new THREE.PlaneGeometry(width * 1.38, length * 1.18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.58,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.025;
  root.add(shadow);

  // High-gloss automotive clearcoat paint matching reference photos
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(isBus ? '#eab308' : colorHex),
    metalness: 0.62,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c0d10,
    metalness: 0.4,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    metalness: 0.35,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.58,
    metalness: 0.28,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.96,
    roughness: 0.14,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x141518,
    roughness: 0.88,
  });

  // Sculpted aerodynamic lofted body per class (sleek European hatchback/sedan, SUV, van, bus)
  let bodyStations: BodyStation[];
  let glassPts: [number, number][];
  let glassWidthRatio = 0.80;

  if (variant === 'sedan') {
    bodyStations = [
      { z: -halfL - 0.03, yBot: 0.22, yBelt: 0.44, yRoof: 0.58, wBot: halfW * 0.72, wBelt: halfW * 0.86, wRoof: halfW * 0.76 },
      { z: -halfL + 0.30, yBot: 0.19, yBelt: 0.62, yRoof: 0.72, wBot: halfW * 0.91, wBelt: halfW * 0.99, wRoof: halfW * 0.88 },
      { z: -halfL * 0.38, yBot: 0.18, yBelt: 0.75, yRoof: 0.80, wBot: halfW * 0.95, wBelt: halfW * 1.03, wRoof: halfW * 0.88 },
      { z: -halfL * 0.10, yBot: 0.18, yBelt: 0.86, yRoof: 1.40, wBot: halfW * 0.94, wBelt: halfW * 1.00, wRoof: halfW * 0.75 },
      { z: halfL * 0.44, yBot: 0.18, yBelt: 0.88, yRoof: 1.41, wBot: halfW * 0.94, wBelt: halfW * 1.01, wRoof: halfW * 0.74 },
      { z: halfL * 0.76, yBot: 0.21, yBelt: 0.86, yRoof: 1.06, wBot: halfW * 0.91, wBelt: halfW * 0.99, wRoof: halfW * 0.81 },
      { z: halfL - 0.18, yBot: 0.22, yBelt: 0.80, yRoof: 0.90, wBot: halfW * 0.87, wBelt: halfW * 0.96, wRoof: halfW * 0.82 },
      { z: halfL + 0.03, yBot: 0.26, yBelt: 0.60, yRoof: 0.78, wBot: halfW * 0.72, wBelt: halfW * 0.86, wRoof: halfW * 0.76 },
    ];
    glassPts = [
      [-halfL * 0.36, 0.81],
      [-halfL * 0.08, 1.37],
      [halfL * 0.44, 1.37],
      [halfL * 0.74, 0.95],
      [halfL * 0.66, 0.82],
    ];
    glassWidthRatio = 0.79;
  } else if (variant === 'suv') {
    bodyStations = [
      { z: -halfL - 0.03, yBot: 0.28, yBelt: 0.54, yRoof: 0.74, wBot: halfW * 0.74, wBelt: halfW * 0.88, wRoof: halfW * 0.80 },
      { z: -halfL + 0.30, yBot: 0.25, yBelt: 0.76, yRoof: 0.90, wBot: halfW * 0.92, wBelt: halfW * 1.01, wRoof: halfW * 0.91 },
      { z: -halfL * 0.38, yBot: 0.24, yBelt: 0.90, yRoof: 0.96, wBot: halfW * 0.95, wBelt: halfW * 1.04, wRoof: halfW * 0.91 },
      { z: -halfL * 0.12, yBot: 0.24, yBelt: 0.96, yRoof: 1.66, wBot: halfW * 0.95, wBelt: halfW * 1.02, wRoof: halfW * 0.80 },
      { z: halfL * 0.56, yBot: 0.24, yBelt: 0.98, yRoof: 1.64, wBot: halfW * 0.95, wBelt: halfW * 1.02, wRoof: halfW * 0.78 },
      { z: halfL - 0.18, yBot: 0.27, yBelt: 0.94, yRoof: 1.54, wBot: halfW * 0.89, wBelt: halfW * 0.97, wRoof: halfW * 0.78 },
      { z: halfL + 0.03, yBot: 0.31, yBelt: 0.72, yRoof: 1.02, wBot: halfW * 0.75, wBelt: halfW * 0.88, wRoof: halfW * 0.76 },
    ];
    glassPts = [
      [-halfL * 0.36, 0.95],
      [-halfL * 0.10, 1.61],
      [halfL * 0.58, 1.59],
      [halfL * 0.86, 1.04],
      [halfL * 0.78, 0.94],
    ];
    glassWidthRatio = 0.84;
  } else if (variant === 'van') {
    bodyStations = [
      { z: -halfL - 0.02, yBot: 0.24, yBelt: 0.58, yRoof: 0.86, wBot: halfW * 0.78, wBelt: halfW * 0.88, wRoof: halfW * 0.82 },
      { z: -halfL + 0.32, yBot: 0.22, yBelt: 0.90, yRoof: 1.12, wBot: halfW * 0.94, wBelt: halfW * 1.00, wRoof: halfW * 0.90 },
      { z: -halfL * 0.34, yBot: 0.22, yBelt: 1.00, yRoof: 1.94, wBot: halfW * 0.95, wBelt: halfW * 1.01, wRoof: halfW * 0.84 },
      { z: halfL * 0.66, yBot: 0.22, yBelt: 1.02, yRoof: 1.96, wBot: halfW * 0.95, wBelt: halfW * 1.01, wRoof: halfW * 0.84 },
      { z: halfL - 0.12, yBot: 0.24, yBelt: 0.96, yRoof: 1.88, wBot: halfW * 0.90, wBelt: halfW * 0.96, wRoof: halfW * 0.82 },
      { z: halfL + 0.02, yBot: 0.28, yBelt: 0.72, yRoof: 1.54, wBot: halfW * 0.80, wBelt: halfW * 0.88, wRoof: halfW * 0.78 },
    ];
    glassPts = [
      [-halfL * 0.74, 1.06],
      [-halfL * 0.32, 1.88],
      [halfL * 0.80, 1.88],
      [halfL * 0.88, 1.14],
    ];
    glassWidthRatio = 0.86;
  } else {
    bodyStations = [
      { z: -halfL - 0.02, yBot: 0.32, yBelt: 1.02, yRoof: 2.52, wBot: halfW * 0.88, wBelt: halfW * 0.94, wRoof: halfW * 0.86 },
      { z: -halfL + 0.35, yBot: 0.28, yBelt: 1.18, yRoof: 2.74, wBot: halfW * 0.98, wBelt: halfW * 1.00, wRoof: halfW * 0.94 },
      { z: halfL - 0.35, yBot: 0.28, yBelt: 1.18, yRoof: 2.74, wBot: halfW * 0.98, wBelt: halfW * 1.00, wRoof: halfW * 0.94 },
      { z: halfL + 0.02, yBot: 0.34, yBelt: 1.08, yRoof: 2.60, wBot: halfW * 0.88, wBelt: halfW * 0.94, wRoof: halfW * 0.88 },
    ];
    glassPts = [
      [-halfL + 0.05, 1.18],
      [-halfL + 0.28, 2.45],
      [halfL - 0.22, 2.45],
      [halfL - 0.14, 1.24],
    ];
    glassWidthRatio = 0.96;
  }

  const hullGeo = buildLoftedHullGeometry(bodyStations);
  const hullMesh = new THREE.Mesh(hullGeo, paintMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  root.add(hullMesh);

  // Two-tone gloss black roof cap, spoiler & shark-fin antenna for modern hatch/SUV look (like red/black reference)
  if (variant === 'sedan' || variant === 'suv') {
    const roofY = variant === 'suv' ? 1.65 : 1.40;
    const roofCap = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.72, 0.05, length * 0.44),
      glossBlackMat
    );
    roofCap.position.set(0, roofY, length * 0.10);
    root.add(roofCap);

    // Rear tailgate gloss-black spoiler lip
    const spoiler = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.68, 0.05, 0.24),
      glossBlackMat
    );
    spoiler.position.set(0, roofY - 0.02, halfL * 0.56);
    spoiler.rotation.x = 0.14;
    root.add(spoiler);

    // High-mount center LED brake strip inside spoiler
    const hmsl = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.28, 0.022, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 1.5 })
    );
    hmsl.position.set(0, roofY - 0.03, halfL * 0.67);
    root.add(hmsl);

    // Shark-fin antenna
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 4), glossBlackMat);
    fin.scale.set(0.45, 1, 1.8);
    fin.position.set(0, roofY + 0.06, halfL * 0.34);
    root.add(fin);

    // Rear wiper blade sitting on hatchback glass
    const rWiper = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 0.022), trimMat);
    rWiper.position.set(0.12, variant === 'suv' ? 1.08 : 0.96, halfL * 0.79);
    rWiper.rotation.z = -0.1;
    root.add(rWiper);
  }

  // Recessed/Inset Tinted Wraparound Window Canopy
  const glassGeo = buildGreenhouseGeometry(halfW, glassPts, glassWidthRatio);
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  glassMesh.position.y = 0.01;
  root.add(glassMesh);

  // Side door handles & waist trim
  if (!isBus) {
    const handleGeo = new THREE.BoxGeometry(0.04, 0.03, 0.16);
    [-1, 1].forEach((side) => {
      const hFront = new THREE.Mesh(handleGeo, paintMat);
      hFront.position.set(side * (halfW * 0.99), variant === 'van' ? 0.98 : 0.80, 0.12);
      root.add(hFront);
      if (variant !== 'van') {
        const hRear = new THREE.Mesh(handleGeo, paintMat);
        hRear.position.set(side * (halfW * 0.99), 0.82, halfL * 0.42);
        root.add(hRear);
      }
    });
  }

  // Front Grille with horizontal chrome bar & Lower Splitter Apron
  const grilleY = isBus ? 0.72 : variant === 'suv' ? 0.56 : 0.45;
  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.56, isBus ? 0.28 : 0.20, 0.08),
    glossBlackMat
  );
  grille.position.set(0, grilleY, -halfL - 0.015);
  root.add(grille);
  const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.50, 0.025, 0.095), chromeMat);
  chromeBar.position.set(0, grilleY + 0.02, -halfL - 0.015);
  root.add(chromeBar);

  // Sculpted Rear Diffuser + Twin Chrome Exhaust Tips + Lower Reflectors
  const rearDiffuser = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.82, 0.14, 0.13),
    trimMat
  );
  rearDiffuser.position.set(0, 0.28, halfL + 0.015);
  root.add(rearDiffuser);

  if (!isBus) {
    const tipGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.12, 12);
    tipGeo.rotateX(Math.PI / 2);
    [width * 0.24, width * 0.30].forEach((ex) => {
      const tip = new THREE.Mesh(tipGeo, chromeMat);
      tip.position.set(ex, 0.26, halfL + 0.07);
      root.add(tip);
    });
    // Vertical red bumper reflectors
    const refMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.65,
    });
    const refGeo = new THREE.BoxGeometry(0.04, 0.15, 0.04);
    [-width * 0.38, width * 0.38].forEach((rx) => {
      const ref = new THREE.Mesh(refGeo, refMat);
      ref.position.set(rx, 0.43, halfL + 0.01);
      root.add(ref);
    });
  }

  // European-Style Front & Rear License Plates
  const plateCode = `${String.fromCharCode(65 + (seed % 26))}${String.fromCharCode(65 + ((seed >> 3) % 26))} ${10 + (seed % 89)}${String.fromCharCode(65 + ((seed >> 6) % 26))}`;
  const plateMat = new THREE.MeshStandardMaterial({
    map: getLicensePlateTexture(plateCode),
    roughness: 0.35,
  });
  const plateGeo = new THREE.PlaneGeometry(0.52, 0.12);
  const rearPlate = new THREE.Mesh(plateGeo, plateMat);
  rearPlate.position.set(0, isBus ? 0.56 : 0.46, halfL + 0.085);
  root.add(rearPlate);

  const frontPlate = new THREE.Mesh(plateGeo, plateMat);
  frontPlate.position.set(0, isBus ? 0.50 : 0.33, -halfL - 0.065);
  frontPlate.rotation.y = Math.PI;
  root.add(frontPlate);

  // Flared Wheel Arches
  const wheelR = isBus ? 0.48 : variant === 'van' || variant === 'suv' ? 0.37 : 0.34;
  const wheelZ = length * 0.32;
  [
    [-halfW * 0.94, -wheelZ],
    [halfW * 0.94, -wheelZ],
    [-halfW * 0.94, wheelZ],
    [halfW * 0.94, wheelZ],
  ].forEach(([fx, fz]) => {
    const flare = createWheelArchFlare(wheelR + 0.032, 1.12, trimMat);
    flare.position.set(fx, wheelR, fz);
    root.add(flare);
  });

  // Side Mirrors with Amber Repeater Strips
  if (!isBus) {
    const mirGeo = new THREE.BoxGeometry(0.18, 0.095, 0.12);
    const repMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.9 });
    const repGeo = new THREE.BoxGeometry(0.13, 0.018, 0.025);
    [-1, 1].forEach((side) => {
      const m = new THREE.Mesh(mirGeo, glossBlackMat);
      m.position.set(side * (halfW * 0.99), variant === 'van' ? 1.12 : 0.92, -halfL * 0.24);
      root.add(m);
      const rep = new THREE.Mesh(repGeo, repMat);
      rep.position.set(side * (halfW * 1.00), variant === 'van' ? 1.10 : 0.90, -halfL * 0.29);
      root.add(rep);
    });
  } else {
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8,
    });
    const led = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.22, 0.08), ledMat);
    led.position.set(0, 2.54, -halfL + 0.14);
    root.add(led);

    const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 2.6), chromeMat);
    acPod.position.set(0, 2.86, 0.4);
    root.add(acPod);
  }

  // LED Projector Headlights + Crisp White DRL Strips
  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveIntensity: 1.9,
  });
  const hlGeo = new THREE.BoxGeometry(0.36, 0.095, 0.08);
  [-width * 0.34, width * 0.34].forEach((hx) => {
    const hl = new THREE.Mesh(hlGeo, hlMat);
    hl.position.set(hx, isBus ? 0.85 : 0.56, -halfL + 0.01);
    hl.rotation.y = Math.sign(hx) * -0.24;
    root.add(hl);
  });

  // Wraparound Ruby LED Taillights with Amber Turn Inserts
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.95,
  });
  const amberInsertMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.35,
  });
  const tlGeo = new THREE.BoxGeometry(0.42, 0.105, 0.085);
  const ambGeo = new THREE.BoxGeometry(0.14, 0.032, 0.09);
  [-width * 0.33, width * 0.33].forEach((tx) => {
    const tl = new THREE.Mesh(tlGeo, brakeMat);
    tl.position.set(tx, isBus ? 0.96 : 0.68, halfL - 0.01);
    tl.rotation.y = Math.sign(tx) * 0.24;
    root.add(tl);
    const amb = new THREE.Mesh(ambGeo, amberInsertMat);
    amb.position.set(tx + Math.sign(tx) * 0.08, isBus ? 0.95 : 0.68, halfL - 0.005);
    amb.rotation.y = Math.sign(tx) * 0.24;
    root.add(amb);
  });

  // 4 Spinning Machined Diamond-Cut Alloy Wheels
  const wheelW = isBus ? 0.28 : 0.25;
  const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const rimDiscGeo = new THREE.CircleGeometry(wheelR * 0.72, 24);
  const alloyMat = new THREE.MeshStandardMaterial({
    map: getSharedAlloyTexture(),
    metalness: 0.72,
    roughness: 0.26,
  });

  const wheelPos: [number, number][] = [
    [-halfW * 0.89, -wheelZ],
    [halfW * 0.89, -wheelZ],
    [-halfW * 0.89, wheelZ],
    [halfW * 0.89, wheelZ],
  ];
  wheelPos.forEach(([wx, wz]) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wheelR, wz);
    wg.add(new THREE.Mesh(tireGeo, tireMat));
    const faceL = new THREE.Mesh(rimDiscGeo, alloyMat);
    faceL.rotation.y = -Math.PI / 2;
    faceL.position.x = -wheelW * 0.505;
    const faceR = new THREE.Mesh(rimDiscGeo, alloyMat);
    faceR.rotation.y = Math.PI / 2;
    faceR.position.x = wheelW * 0.505;
    wg.add(faceL, faceR);
    root.add(wg);
    wheels.push(wg);
  });

  return { root, wheels, brakeMat, headMat: hlMat };
}

const HUMAN_SKIN_PALETTE = [0xf2c5a6, 0xe0a980, 0xc68652, 0x8d5524, 0x5d371a];
const HUMAN_HAIR_PALETTE = [0x1c1917, 0x3b2314, 0x6b3a1e, 0xd4a359, 0x52525b];
const HUMAN_PANT_PALETTE = [0x1e293b, 0x334155, 0x27272a, 0x1e3a5f, 0x3f3f46];

function hashColorSeed(hex: string): number {
  let h = 0;
  for (let i = 0; i < hex.length; i++) {
    h = (h * 31 + hex.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function makeHumanTorsoGeometry(height: number, chestRadius: number, waistRadius: number): THREE.LatheGeometry {
  // Anatomical torso profile from hip/pelvis base (0) up to collar/neck base (height)
  const pts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(waistRadius * 1.06, height * 0.04),
    new THREE.Vector2(waistRadius * 0.96, height * 0.25),
    new THREE.Vector2(chestRadius * 0.98, height * 0.58),
    new THREE.Vector2(chestRadius * 1.05, height * 0.78),
    new THREE.Vector2(chestRadius * 0.92, height * 0.92),
    new THREE.Vector2(chestRadius * 0.40, height),
    new THREE.Vector2(0.01, height),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.scale(1.06, 1.0, 0.70);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedHead(
  skinMat: THREE.Material,
  hairMat: THREE.Material,
  withSunglasses = false
): THREE.Group {
  const headGroup = new THREE.Group();

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.09, 12), skinMat);
  neck.position.set(0, 0.03, 0);
  headGroup.add(neck);

  // Sculpted slightly elongated cranium + jawline (-Z is forward facing)
  const craniumGeo = new THREE.SphereGeometry(0.112, 16, 14);
  craniumGeo.scale(0.88, 1.06, 0.96);
  const cranium = new THREE.Mesh(craniumGeo, skinMat);
  cranium.position.set(0, 0.145, 0);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Subtle nose ridge facing -Z
  const noseGeo = new THREE.ConeGeometry(0.018, 0.042, 6);
  noseGeo.rotateX(-Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, 0.138, -0.108);
  headGroup.add(nose);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.022, 8, 8);
  earGeo.scale(0.45, 1.15, 0.75);
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.098, 0.142, 0.005);
    headGroup.add(ear);
  });

  if (withSunglasses) {
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: 0x09090b,
      metalness: 0.45,
      roughness: 0.1,
      clearcoat: 1.0,
    });
    const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.034, 0.045), lensMat);
    glasses.position.set(0, 0.162, -0.092);
    headGroup.add(glasses);
  } else {
    // Eyes
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.35 });
    const eyeGeo = new THREE.SphereGeometry(0.012, 8, 8);
    [-0.036, 0.036].forEach((ex) => {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(ex, 0.158, -0.096);
      headGroup.add(eye);
    });
  }

  // Sculpted Hair Cap + Back Crown
  const hairCapGeo = new THREE.SphereGeometry(0.118, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  hairCapGeo.scale(0.90, 1.04, 0.99);
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  hairCap.position.set(0, 0.152, 0.008);
  hairCap.rotation.x = 0.22;
  headGroup.add(hairCap);

  const backHairGeo = new THREE.SphereGeometry(0.092, 12, 10);
  backHairGeo.scale(0.92, 0.95, 0.65);
  const backHair = new THREE.Mesh(backHairGeo, hairMat);
  backHair.position.set(0, 0.145, 0.048);
  headGroup.add(backHair);

  return headGroup;
}

function createIncidentOverlays(root: THREE.Group) {
  // Ground blood / trauma impact pool decal (initially hidden)
  const traumaGeo = new THREE.CircleGeometry(0.75, 24);
  traumaGeo.rotateX(-Math.PI / 2);
  const traumaMat = new THREE.MeshBasicMaterial({
    color: 0x991b1b,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const traumaRing = new THREE.Mesh(traumaGeo, traumaMat);
  traumaRing.position.set(0, 0.035, 0);
  traumaRing.visible = false;
  root.add(traumaRing);

  // Floating overhead emergency / accident severity diamond beacon (initially hidden)
  const beaconGeo = new THREE.OctahedronGeometry(0.22, 0);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
  beaconMesh.position.set(0, 1.35, 0);
  beaconMesh.visible = false;
  root.add(beaconMesh);

  return { traumaRing, traumaMat, beaconMesh, beaconMat };
}

export function buildCyclistRig(jerseyHex: string): CyclistRig {
  const root = new THREE.Group();
  const seed = hashColorSeed(jerseyHex);
  const skinHex = HUMAN_SKIN_PALETTE[seed % HUMAN_SKIN_PALETTE.length];
  const hairHex = HUMAN_HAIR_PALETTE[(seed + 2) % HUMAN_HAIR_PALETTE.length];

  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.82 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.85, roughness: 0.25 });
  const frameMat = new THREE.MeshPhysicalMaterial({
    color: 0x0ea5e9,
    metalness: 0.7,
    roughness: 0.28,
    clearcoat: 0.8,
  });
  const jerseyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(jerseyHex),
    roughness: 0.68,
    metalness: 0.05,
  });
  const shortsMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.82 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f5, roughness: 0.45 });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: 0xfef08a,
    roughness: 0.26,
    clearcoat: 0.9,
  });

  // Ground shadow
  const shadowGeo = new THREE.CircleGeometry(0.65, 18);
  shadowGeo.rotateX(-Math.PI / 2);
  shadowGeo.scale(0.65, 1, 1.55);
  const shadowMesh = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false })
  );
  shadowMesh.position.y = 0.025;
  root.add(shadowMesh);

  // 1. Bicycle Group (can tip over / separate in crashes!)
  const bikeGroup = new THREE.Group();
  root.add(bikeGroup);

  const tireGeo = new THREE.TorusGeometry(0.32, 0.032, 10, 24);
  tireGeo.rotateY(Math.PI / 2);
  const rimTorusGeo = new THREE.TorusGeometry(0.29, 0.015, 8, 22);
  rimTorusGeo.rotateY(Math.PI / 2);
  const spokeGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.58, 6);
  const hubGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.08, 10);
  hubGeo.rotateZ(Math.PI / 2);

  const makeBikeWheel = (zPos: number) => {
    const wg = new THREE.Group();
    wg.position.set(0, 0.34, zPos);
    wg.add(new THREE.Mesh(tireGeo, wheelMat));
    wg.add(new THREE.Mesh(rimTorusGeo, rimMat));
    wg.add(new THREE.Mesh(hubGeo, rimMat));
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.rotation.x = (s * Math.PI) / 3;
      wg.add(sp);
    }
    bikeGroup.add(wg);
    return wg;
  };

  const frontWheel = makeBikeWheel(-0.54);
  const rearWheel = makeBikeWheel(0.54);

  // Tubular diamond frame using CylinderGeometry tubes
  const makeTube = (a: [number, number, number], b: [number, number, number], r: number, mat: THREE.Material) => {
    const vA = new THREE.Vector3(...a);
    const vB = new THREE.Vector3(...b);
    const len = vA.distanceTo(vB);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
    cyl.position.copy(vA).add(vB).multiplyScalar(0.5);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vB.clone().sub(vA).normalize());
    cyl.castShadow = true;
    return cyl;
  };

  bikeGroup.add(
    makeTube([0, 0.78, -0.34], [0, 0.74, 0.14], 0.02, frameMat), // Top tube
    makeTube([0, 0.74, -0.34], [0, 0.36, 0.06], 0.022, frameMat), // Down tube
    makeTube([0, 0.36, 0.06], [0, 0.84, 0.16], 0.02, frameMat), // Seat tube
    makeTube([0, 0.72, 0.14], [0, 0.34, 0.54], 0.014, frameMat), // Seat stay
    makeTube([0, 0.36, 0.06], [0, 0.34, 0.54], 0.015, frameMat), // Chain stay
    makeTube([0, 0.84, -0.36], [0, 0.34, -0.54], 0.018, frameMat) // Front fork
  );

  // Saddle
  const saddle = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.14, 6, 10), wheelMat);
  saddle.rotation.x = Math.PI / 2;
  saddle.scale.set(1.15, 1, 0.5);
  saddle.position.set(0, 0.86, 0.18);
  bikeGroup.add(saddle);

  // Stem & Drop Handlebars with grips
  bikeGroup.add(makeTube([0, 0.82, -0.35], [0, 0.94, -0.38], 0.016, rimMat));
  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.48, 10), rimMat);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, 0.94, -0.38);
  bikeGroup.add(handlebar);

  [-0.22, 0.22].forEach((gx) => {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.1, 8), wheelMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(gx, 0.94, -0.38);
    bikeGroup.add(grip);
  });

  // Rear Red Taillight
  const tailLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.0 })
  );
  tailLed.position.set(0, 0.72, 0.30);
  bikeGroup.add(tailLed);

  // Crankset / Pedals Group
  const pedalsGroup = new THREE.Group();
  pedalsGroup.position.set(0, 0.36, 0.06);
  const crankRing = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 14), rimMat);
  crankRing.rotation.z = Math.PI / 2;
  pedalsGroup.add(crankRing);
  bikeGroup.add(pedalsGroup);

  // 2. Sculpted Human Rider Group
  const riderGroup = new THREE.Group();
  root.add(riderGroup);

  // Pelvis seated on saddle
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), shortsMat);
  pelvis.scale.set(1.1, 0.72, 0.85);
  pelvis.position.set(0, 0.89, 0.17);
  riderGroup.add(pelvis);

  // Leaning Sculpted Torso
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.90, 0.16);
  torsoPivot.rotation.x = -0.58; // leans forward (-Z) toward handlebars!
  const torsoMesh = new THREE.Mesh(makeHumanTorsoGeometry(0.46, 0.155, 0.125), jerseyMat);
  torsoMesh.castShadow = true;
  torsoPivot.add(torsoMesh);

  // Head + Aero Helmet + Sunglasses
  const head = createSculptedHead(skinMat, hairMat, true);
  head.position.set(0, 0.45, -0.02);
  head.rotation.x = 0.48; // looks up & forward along the road
  const helmetGeo = new THREE.SphereGeometry(0.132, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  helmetGeo.scale(0.94, 0.95, 1.18);
  const helmet = new THREE.Mesh(helmetGeo, helmetMat);
  helmet.position.set(0, 0.165, 0.01);
  head.add(helmet);
  torsoPivot.add(head);
  riderGroup.add(torsoPivot);

  // Articulated Arms reaching forward to handlebars
  const upperArmGeo = new THREE.CapsuleGeometry(0.042, 0.19, 6, 10);
  upperArmGeo.translate(0, -0.11, 0);
  const forearmGeo = new THREE.CapsuleGeometry(0.036, 0.19, 6, 10);
  forearmGeo.translate(0, -0.11, 0);
  const handGeo = new THREE.SphereGeometry(0.038, 8, 8);

  const makeCyclistArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.175, 1.21, -0.08);
    arm.rotation.x = 0.72;
    arm.rotation.z = side * -0.08;
    const upper = new THREE.Mesh(upperArmGeo, jerseyMat);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.22, 0);
    elbow.rotation.x = 0.25;
    elbow.add(new THREE.Mesh(forearmGeo, skinMat));
    const hand = new THREE.Mesh(handGeo, shortsMat); // cycling gloves
    hand.position.set(0, -0.22, 0);
    elbow.add(hand);
    arm.add(upper, elbow);
    riderGroup.add(arm);
    return arm;
  };
  const leftArm = makeCyclistArm(-1);
  const rightArm = makeCyclistArm(1);

  // Articulated Legs straddling the frame & pedaling
  const thighGeo = new THREE.CapsuleGeometry(0.064, 0.24, 6, 10);
  thighGeo.translate(0, -0.14, 0);
  const calfGeo = new THREE.CapsuleGeometry(0.046, 0.24, 6, 10);
  calfGeo.translate(0, -0.14, 0);
  const shoeGeo = new THREE.CapsuleGeometry(0.042, 0.11, 6, 8);
  shoeGeo.rotateX(Math.PI / 2);

  const makeCyclistLeg = (side: -1 | 1, startPhase: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.11, 0.87, 0.15);
    hip.rotation.x = startPhase;
    const thigh = new THREE.Mesh(thighGeo, shortsMat);
    const knee = new THREE.Group();
    knee.position.set(0, -0.29, 0);
    knee.rotation.x = -0.65;
    const calf = new THREE.Mesh(calfGeo, skinMat);
    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(0, -0.29, -0.04);
    knee.add(calf, shoe);
    hip.add(thigh, knee);
    riderGroup.add(hip);
    return hip;
  };
  const leftLeg = makeCyclistLeg(-1, 0.55);
  const rightLeg = makeCyclistLeg(1, 0.05);

  const { traumaRing, traumaMat, beaconMesh, beaconMat } = createIncidentOverlays(root);

  return {
    root,
    bikeGroup,
    riderGroup,
    frontWheel,
    rearWheel,
    pedalsGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    traumaRing,
    traumaMat,
    beaconMesh,
    beaconMat,
  };
}

export function buildPedestrianRig(shirtHex: string): PedestrianRig {
  const root = new THREE.Group();
  const seed = hashColorSeed(shirtHex);
  const skinHex = HUMAN_SKIN_PALETTE[seed % HUMAN_SKIN_PALETTE.length];
  const hairHex = HUMAN_HAIR_PALETTE[(seed + 1) % HUMAN_HAIR_PALETTE.length];
  const pantHex = HUMAN_PANT_PALETTE[(seed + 3) % HUMAN_PANT_PALETTE.length];
  const accentColors = ['#1e3a8a', '#9f1239', '#0f766e', '#d97706', '#f1f5f9', '#4b5563', '#b45309'];
  const accentHex = accentColors[(seed + 5) % accentColors.length];

  // Diverse realistic builds & heights matching crosswalk reference photos
  const heightScale = 0.91 + (seed % 5) * 0.04;
  const buildScale = 0.93 + ((seed >> 2) % 4) * 0.07;
  const wearsHeadscarf = seed % 6 === 0;
  const wearsCap = !wearsHeadscarf && seed % 5 === 2;
  const wearsGlasses = seed % 4 === 1;
  const wearsJacket = seed % 3 === 0;
  const wearsSkirt = !wearsCap && seed % 4 === 3;
  const wearsBackpack = seed % 3 === 1;
  const carriesTote = !wearsBackpack && seed % 4 === 2;

  const shirtMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(shirtHex),
    roughness: 0.72,
    metalness: 0.04,
  });
  const layerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    roughness: 0.76,
    metalness: 0.04,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantHex, roughness: 0.84 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.86 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: seed % 2 === 0 ? 0x18181b : 0x57534e, roughness: 0.58 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.75 });
  const bagMat = new THREE.MeshStandardMaterial({ color: seed % 2 === 0 ? 0x27272a : 0x3f2e22, roughness: 0.8 });

  // Ground Contact Shadow
  const shadowGeo = new THREE.CircleGeometry(0.36 * buildScale, 18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.36, depthWrite: false })
  );
  shadowMesh.position.y = 0.025;
  root.add(shadowMesh);

  // Body pivot group (allows clean whole-body tumble, kneel, sprawl on crash)
  const bodyGroup = new THREE.Group();
  bodyGroup.scale.set(buildScale, heightScale, buildScale);
  root.add(bodyGroup);

  // Torso Group (Pelvis + Anatomical Lathe Shirt + optional layered cardigan/jacket + belt)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.84, 0);
  bodyGroup.add(torsoGroup);

  const pelvisMesh = new THREE.Mesh(new THREE.SphereGeometry(0.148, 12, 10), wearsSkirt ? layerMat : pantsMat);
  pelvisMesh.scale.set(1.12, 0.65, 0.80);
  pelvisMesh.position.set(0, 0.02, 0);
  torsoGroup.add(pelvisMesh);

  if (wearsSkirt) {
    const skirtGeo = new THREE.CylinderGeometry(0.15, 0.22, 0.36, 16);
    const skirt = new THREE.Mesh(skirtGeo, layerMat);
    skirt.position.set(0, -0.14, 0);
    skirt.castShadow = true;
    torsoGroup.add(skirt);
  } else {
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.148, 0.036, 14), shoeMat);
    belt.scale.set(1.06, 1, 0.72);
    belt.position.set(0, 0.06, 0);
    torsoGroup.add(belt);
  }

  const torsoMesh = new THREE.Mesh(makeHumanTorsoGeometry(0.50, 0.168, 0.138), shirtMat);
  torsoMesh.position.set(0, 0.02, 0);
  torsoMesh.castShadow = true;
  torsoGroup.add(torsoMesh);

  if (wearsJacket) {
    // Open cardigan/jacket side panels
    [-1, 1].forEach((side) => {
      const panel = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.34, 6, 10), layerMat);
      panel.scale.set(0.95, 1.0, 1.38);
      panel.position.set(side * 0.115, 0.25, 0.02);
      panel.castShadow = true;
      torsoGroup.add(panel);
    });
  }

  if (wearsBackpack) {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.13), bagMat);
    pack.position.set(0, 0.28, 0.145);
    pack.castShadow = true;
    torsoGroup.add(pack);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.04), layerMat);
    pocket.position.set(0, 0.19, 0.215);
    torsoGroup.add(pocket);
  }

  // Head + Hair + Face + realistic headwear variations
  const headGroup = createSculptedHead(skinMat, hairMat, wearsGlasses);
  headGroup.position.set(0, 0.51, 0);
  if (wearsHeadscarf) {
    const scarfMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 });
    const wrap = new THREE.Mesh(new THREE.SphereGeometry(0.132, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.72), scarfMat);
    wrap.scale.set(0.98, 1.08, 1.04);
    wrap.position.set(0, 0.155, 0.015);
    const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.15, 0.18, 12), scarfMat);
    drape.position.set(0, 0.02, 0.015);
    headGroup.add(wrap, drape);
  } else if (wearsCap) {
    const capCrown = new THREE.Mesh(new THREE.SphereGeometry(0.124, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), layerMat);
    capCrown.position.set(0, 0.168, 0.004);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.016, 0.11), layerMat);
    visor.position.set(0, 0.17, -0.115);
    visor.rotation.x = 0.14;
    headGroup.add(capCrown, visor);
  }
  torsoGroup.add(headGroup);

  // Articulated 2-segment Legs (Thigh -> Knee -> Calf -> Sneaker + Light Sole)
  const thighGeo = new THREE.CapsuleGeometry(0.068, 0.25, 6, 10);
  thighGeo.translate(0, -0.145, 0);
  const calfGeo = new THREE.CapsuleGeometry(0.052, 0.25, 6, 10);
  calfGeo.translate(0, -0.145, 0);
  const shoeGeo = new THREE.CapsuleGeometry(0.048, 0.115, 6, 10);
  shoeGeo.rotateX(Math.PI / 2);
  const soleGeo = new THREE.BoxGeometry(0.095, 0.022, 0.21);

  const makePedLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.10, 0.84, 0);
    const thigh = new THREE.Mesh(thighGeo, wearsSkirt ? skinMat : pantsMat);
    thigh.castShadow = true;

    const knee = new THREE.Group();
    knee.position.set(0, -0.34, 0);
    const calf = new THREE.Mesh(calfGeo, wearsSkirt ? skinMat : pantsMat);
    calf.castShadow = true;

    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(0, -0.385, -0.045);
    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.set(0, -0.422, -0.045);
    knee.add(calf, shoe, sole);

    hip.add(thigh, knee);
    bodyGroup.add(hip);
    return { hip, knee };
  };

  const leftL = makePedLeg(-1);
  const rightL = makePedLeg(1);

  // Articulated 2-segment Arms (Shoulder -> Upper Arm -> Forearm -> Hand + optional tote bag)
  const shoulderGeo = new THREE.SphereGeometry(0.058, 10, 8);
  const upperArmGeo = new THREE.CapsuleGeometry(0.048, 0.18, 6, 10);
  upperArmGeo.translate(0, -0.11, 0);
  const forearmGeo = new THREE.CapsuleGeometry(0.040, 0.18, 6, 10);
  forearmGeo.translate(0, -0.11, 0);
  const handGeo = new THREE.SphereGeometry(0.040, 8, 8);

  const makePedArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.20, 1.30, 0);
    arm.rotation.z = side * 0.08;
    const armMat = wearsJacket ? layerMat : shirtMat;
    const shoulder = new THREE.Mesh(shoulderGeo, armMat);
    const upper = new THREE.Mesh(upperArmGeo, armMat);
    upper.castShadow = true;

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.22, 0);
    elbow.rotation.x = 0.16;
    const forearm = new THREE.Mesh(forearmGeo, wearsJacket ? layerMat : skinMat);
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(0, -0.23, 0);
    elbow.add(forearm, hand);

    if (carriesTote && side === 1) {
      const tote = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.28), bagMat);
      tote.position.set(0.04, -0.34, 0);
      elbow.add(tote);
    }

    arm.add(shoulder, upper, elbow);
    bodyGroup.add(arm);
    return arm;
  };

  const leftArm = makePedArm(-1);
  const rightArm = makePedArm(1);

  const { traumaRing, traumaMat, beaconMesh, beaconMat } = createIncidentOverlays(root);

  return {
    root,
    bodyGroup,
    torsoGroup,
    headGroup,
    leftLeg: leftL.hip,
    rightLeg: rightL.hip,
    leftKnee: leftL.knee,
    rightKnee: rightL.knee,
    leftArm,
    rightArm,
    traumaRing,
    traumaMat,
    beaconMesh,
    beaconMat,
  };
}

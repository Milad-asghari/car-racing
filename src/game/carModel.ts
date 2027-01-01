import * as THREE from 'three';
import { CarArchetype, CarLivery } from './types';

export interface CarMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group; // pitches & rolls on suspension independently of wheels
  wheelPivots: THREE.Group[]; // front-left, front-right for steering yaw
  wheelMeshes: THREE.Group[]; // all 4 wheel assemblies that spin
  brakeMaterials: THREE.MeshStandardMaterial[];
  exhaustFlames: THREE.Mesh[];
  headlightBeams: THREE.Mesh[];
  setLivery: (livery: CarLivery) => void;
  dispose: () => void;
}

interface BodyStation {
  z: number; // longitudinal coordinate (-front .. +rear)
  yBot: number; // underbody height
  yBelt: number; // beltline / shoulder crest height
  yTop: number; // hood / roof / deck center height
  halfWBot: number; // lower rocker width
  halfWMid: number; // wide muscular haunch / fender width
  halfWTop: number; // tumblehome upper crown width
  crown: number; // subtle dome arch across roof/hood
}

/**
 * Smooth multi-station automotive surface lofting.
 * Produces continuous curved fenders, rounded nose, muscular rear haunches,
 * inward-sloping cabin tumblehome, and silky unbroken sunset clearcoat reflections!
 */
function buildSmoothBodyGeometry(
  stations: BodyStation[],
  uSegs = 28,
  vSegs = 20,
  options?: { sidePower?: number; upperPower?: number; frontTaper?: number; rearTaper?: number },
): THREE.BufferGeometry {
  const sidePower = options?.sidePower ?? 0.34;
  const upperPower = options?.upperPower ?? 0.44;
  const frontTaper = options?.frontTaper ?? 0.92;
  const rearTaper = options?.rearTaper ?? 0.96;

  const sampleField = (vals: number[], t: number): number => {
    const n = vals.length - 1;
    const scaled = Math.max(0, Math.min(n, t * n));
    const i = Math.min(n - 1, Math.floor(scaled));
    const lt = scaled - i;
    const p0 = vals[Math.max(0, i - 1)];
    const p1 = vals[i];
    const p2 = vals[i + 1];
    const p3 = vals[Math.min(n, i + 2)];
    const t2 = lt * lt;
    const t3 = t2 * lt;
    return (
      0.5 *
      (2 * p1 +
        (-p0 + p2) * lt +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
    );
  };

  const zs = stations.map((s) => s.z);
  const yBots = stations.map((s) => s.yBot);
  const yBelts = stations.map((s) => s.yBelt);
  const yTops = stations.map((s) => s.yTop);
  const wBots = stations.map((s) => s.halfWBot);
  const wMids = stations.map((s) => s.halfWMid);
  const wTops = stations.map((s) => s.halfWTop);
  const crowns = stations.map((s) => s.crown);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    const z = sampleField(zs, u);
    const yBot = sampleField(yBots, u);
    const yBelt = sampleField(yBelts, u);
    const yTop = Math.max(yBelt, sampleField(yTops, u));
    const wBot = Math.max(0.02, sampleField(wBots, u));
    const wMid = Math.max(0.02, sampleField(wMids, u));
    const wTop = Math.max(0.02, sampleField(wTops, u));
    const crown = Math.max(0, sampleField(crowns, u));

    // Gentle bumper chamfer at nose/tail instead of pinching into a narrow boat-tail
    const capTaper = i === 0 ? frontTaper : i === uSegs ? rearTaper : 1.0;

    for (let j = 0; j <= vSegs; j++) {
      // theta goes 0 (bottom center) -> PI/2 (right side) -> PI (top center) -> 3PI/2 (left side) -> 2PI
      const v = j / vSegs;
      const theta = v * Math.PI * 2;
      const s = Math.sin(theta); // +1 right, -1 left
      const c = Math.cos(theta); // +1 bottom, -1 top

      const signX = s >= 0 ? 1 : -1;
      const absS = Math.abs(s);

      let x = 0;
      let y = 0;

      if (c > 0) {
        // Lower half: wide flat underbody floor, tight rounded rocker corner, full muscular side wall
        const rise = Math.pow(Math.max(0, 1 - c), 1.42);
        y = yBot + (yBelt - yBot) * rise;
        const w = wBot + (wMid - wBot) * Math.pow(rise, 0.62);
        x = signX * w * Math.pow(absS, sidePower) * capTaper;
      } else {
        // Upper half: full sculpted fender shoulder curving smoothly into hood/deck/roof
        const topFrac = Math.pow(-c, 1.12);
        y = yBelt + (yTop - yBelt) * Math.sin(topFrac * Math.PI * 0.5);
        y += crown * Math.pow(-c, 1.5) * (1 - absS * 0.25);
        const w = wMid + (wTop - wMid) * Math.pow(topFrac, 0.78);
        x = signX * w * Math.pow(absS, upperPower) * capTaper;
      }

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const row = vSegs + 1;
  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      // Outward-facing counter-clockwise winding: (b - a) x (c - a) points +normal
      indices.push(a, b, c, b, d, c);
    }
  }

  // Close front nose (i = 0, normal -Z) and rear transom (i = uSegs, normal +Z)
  // Duplicate ring vertices so transom edges keep crisp flush normals with zero hollow gaps.
  const addEndCap = (stationIdx: number, outwardFront: boolean) => {
    const baseOffset = stationIdx * row;
    let sumY = 0;
    const zVal = positions[baseOffset * 3 + 2];
    for (let j = 0; j < vSegs; j++) {
      sumY += positions[(baseOffset + j) * 3 + 1];
    }
    const centerIdx = positions.length / 3;
    positions.push(0, sumY / vSegs, zVal);
    uvs.push(0.5, 0.5);

    const ringStart = positions.length / 3;
    for (let j = 0; j <= vSegs; j++) {
      const src = (baseOffset + j) * 3;
      positions.push(positions[src], positions[src + 1], positions[src + 2]);
      uvs.push(0.5 + positions[src] * 0.4, 0.5 + positions[src + 1] * 0.4);
    }

    for (let j = 0; j < vSegs; j++) {
      const p0 = ringStart + j;
      const p1 = ringStart + j + 1;
      if (outwardFront) {
        // Front cap faces -Z
        indices.push(centerIdx, p1, p0);
      } else {
        // Rear cap faces +Z
        indices.push(centerIdx, p0, p1);
      }
    }
  };

  addEndCap(0, true);
  addEndCap(uSegs, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * High-craft silky-smooth sculpted exotic GT coupe.
 * Built via multi-station lofted curved surfaces (zero boxy extruded slabs!),
 * curved airfoil GT wing, deep-dish forged alloy wheels, and flush clearcoat glazing.
 * Local coordinates: forward is -Z, up is +Y, right is +X, ground contact at y = 0.
 */
export function createCarModel(
  livery: CarLivery,
  contactShadowMap: THREE.Texture,
  isPlayer: boolean,
  archetype: CarArchetype = 'gt',
): CarMeshRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  // Physically calibrated automotive PBR materials
  const paintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: livery.bodyColor,
      metalness: 0.56,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 0.78,
    }),
  );

  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: livery.accentColor,
      metalness: 0.3,
      roughness: 0.45,
      envMapIntensity: 0.5,
    }),
  );

  const carbonMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x141317,
      metalness: 0.38,
      roughness: 0.38,
      envMapIntensity: 0.5,
    }),
  );

  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0a0d12,
      metalness: 0.15,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.45,
    }),
  );

  const rubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x121114,
      metalness: 0.02,
      roughness: 0.9,
      envMapIntensity: 0.2,
    }),
  );

  const alloyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd0d4da,
      metalness: 0.92,
      roughness: 0.18,
      envMapIntensity: 1.2,
    }),
  );

  const rotorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6c7078,
      metalness: 0.85,
      roughness: 0.35,
    }),
  );

  const caliperMat = track(
    new THREE.MeshStandardMaterial({
      color: livery.caliperColor,
      metalness: 0.35,
      roughness: 0.28,
    }),
  );

  const exhaustMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2c7cf,
      metalness: 0.95,
      roughness: 0.18,
    }),
  );

  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff8e6,
      emissive: new THREE.Color(0xffe6b0),
      emissiveIntensity: isPlayer ? 2.8 : 2.1,
      roughness: 0.1,
    }),
  );

  const tailLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4d0606,
      emissive: new THREE.Color(0xff1818),
      emissiveIntensity: 1.45,
      roughness: 0.16,
    }),
  );

  const brakeMaterials = [tailLightMat];

  // 1. Primary sculpted smooth body shell tailored per archetype
  const bodyStations: BodyStation[] =
    archetype === 'hyper'
      ? [
          { z: -2.36, yBot: 0.22, yBelt: 0.39, yTop: 0.42, halfWBot: 0.90, halfWMid: 0.98, halfWTop: 0.80, crown: 0.015 },
          { z: -2.04, yBot: 0.19, yBelt: 0.54, yTop: 0.58, halfWBot: 0.98, halfWMid: 1.09, halfWTop: 0.91, crown: 0.02 },
          { z: -1.42, yBot: 0.19, yBelt: 0.72, yTop: 0.73, halfWBot: 1.02, halfWMid: 1.15, halfWTop: 0.97, crown: 0.025 },
          { z: -0.75, yBot: 0.18, yBelt: 0.74, yTop: 0.76, halfWBot: 0.92, halfWMid: 1.03, halfWTop: 0.88, crown: 0.025 },
          { z: 0.10, yBot: 0.18, yBelt: 0.77, yTop: 0.79, halfWBot: 0.95, halfWMid: 1.07, halfWTop: 0.90, crown: 0.025 },
          { z: 0.88, yBot: 0.18, yBelt: 0.84, yTop: 0.86, halfWBot: 1.04, halfWMid: 1.18, halfWTop: 1.00, crown: 0.02 },
          { z: 1.42, yBot: 0.20, yBelt: 0.88, yTop: 0.89, halfWBot: 1.08, halfWMid: 1.22, halfWTop: 1.02, crown: 0.02 },
          { z: 2.02, yBot: 0.22, yBelt: 0.82, yTop: 0.84, halfWBot: 1.04, halfWMid: 1.16, halfWTop: 0.98, crown: 0.015 },
          { z: 2.34, yBot: 0.26, yBelt: 0.74, yTop: 0.76, halfWBot: 0.98, halfWMid: 1.08, halfWTop: 0.93, crown: 0.01 },
        ]
      : archetype === 'muscle'
        ? [
            { z: -2.30, yBot: 0.25, yBelt: 0.56, yTop: 0.60, halfWBot: 0.94, halfWMid: 1.02, halfWTop: 0.92, crown: 0.02 },
            { z: -2.02, yBot: 0.22, yBelt: 0.72, yTop: 0.78, halfWBot: 1.00, halfWMid: 1.09, halfWTop: 0.98, crown: 0.03 },
            { z: -1.40, yBot: 0.22, yBelt: 0.84, yTop: 0.88, halfWBot: 1.02, halfWMid: 1.14, halfWTop: 1.02, crown: 0.04 },
            { z: -0.72, yBot: 0.21, yBelt: 0.86, yTop: 0.90, halfWBot: 0.99, halfWMid: 1.10, halfWTop: 0.99, crown: 0.045 },
            { z: 0.08, yBot: 0.21, yBelt: 0.88, yTop: 0.91, halfWBot: 0.99, halfWMid: 1.10, halfWTop: 0.98, crown: 0.03 },
            { z: 0.88, yBot: 0.21, yBelt: 0.92, yTop: 0.94, halfWBot: 1.04, halfWMid: 1.16, halfWTop: 1.03, crown: 0.025 },
            { z: 1.44, yBot: 0.23, yBelt: 0.95, yTop: 0.96, halfWBot: 1.06, halfWMid: 1.19, halfWTop: 1.05, crown: 0.02 },
            { z: 2.02, yBot: 0.25, yBelt: 0.91, yTop: 0.93, halfWBot: 1.03, halfWMid: 1.14, halfWTop: 1.01, crown: 0.02 },
            { z: 2.30, yBot: 0.28, yBelt: 0.86, yTop: 0.88, halfWBot: 0.98, halfWMid: 1.08, halfWTop: 0.96, crown: 0.015 },
          ]
        : archetype === 'rally'
          ? [
              { z: -2.06, yBot: 0.26, yBelt: 0.54, yTop: 0.59, halfWBot: 0.90, halfWMid: 0.98, halfWTop: 0.88, crown: 0.025 },
              { z: -1.80, yBot: 0.24, yBelt: 0.72, yTop: 0.76, halfWBot: 0.98, halfWMid: 1.08, halfWTop: 0.96, crown: 0.03 },
              { z: -1.28, yBot: 0.24, yBelt: 0.84, yTop: 0.87, halfWBot: 1.00, halfWMid: 1.12, halfWTop: 0.98, crown: 0.035 },
              { z: -0.62, yBot: 0.23, yBelt: 0.86, yTop: 0.89, halfWBot: 0.96, halfWMid: 1.06, halfWTop: 0.95, crown: 0.03 },
              { z: 0.14, yBot: 0.23, yBelt: 0.88, yTop: 0.91, halfWBot: 0.96, halfWMid: 1.06, halfWTop: 0.95, crown: 0.03 },
              { z: 0.86, yBot: 0.23, yBelt: 0.90, yTop: 0.93, halfWBot: 1.00, halfWMid: 1.11, halfWTop: 0.99, crown: 0.03 },
              { z: 1.36, yBot: 0.25, yBelt: 0.92, yTop: 0.95, halfWBot: 1.02, halfWMid: 1.14, halfWTop: 1.00, crown: 0.025 },
              { z: 1.82, yBot: 0.27, yBelt: 0.90, yTop: 0.93, halfWBot: 0.97, halfWMid: 1.08, halfWTop: 0.95, crown: 0.02 },
              { z: 2.02, yBot: 0.30, yBelt: 0.86, yTop: 0.89, halfWBot: 0.92, halfWMid: 1.02, halfWTop: 0.90, crown: 0.015 },
            ]
          : [
              { z: -2.28, yBot: 0.25, yBelt: 0.45, yTop: 0.49, halfWBot: 0.88, halfWMid: 0.96, halfWTop: 0.82, crown: 0.02 },
              { z: -2.02, yBot: 0.21, yBelt: 0.62, yTop: 0.67, halfWBot: 0.96, halfWMid: 1.06, halfWTop: 0.92, crown: 0.03 },
              { z: -1.42, yBot: 0.22, yBelt: 0.79, yTop: 0.81, halfWBot: 0.98, halfWMid: 1.12, halfWTop: 0.96, crown: 0.035 },
              { z: -0.78, yBot: 0.20, yBelt: 0.82, yTop: 0.84, halfWBot: 0.94, halfWMid: 1.04, halfWTop: 0.92, crown: 0.04 },
              { z: 0.05, yBot: 0.20, yBelt: 0.84, yTop: 0.86, halfWBot: 0.94, halfWMid: 1.03, halfWTop: 0.90, crown: 0.03 },
              { z: 0.82, yBot: 0.20, yBelt: 0.87, yTop: 0.89, halfWBot: 0.98, halfWMid: 1.10, halfWTop: 0.95, crown: 0.03 },
              { z: 1.38, yBot: 0.22, yBelt: 0.91, yTop: 0.92, halfWBot: 1.02, halfWMid: 1.16, halfWTop: 0.99, crown: 0.025 },
              { z: 1.98, yBot: 0.24, yBelt: 0.87, yTop: 0.89, halfWBot: 0.99, halfWMid: 1.11, halfWTop: 0.96, crown: 0.02 },
              { z: 2.26, yBot: 0.28, yBelt: 0.82, yTop: 0.84, halfWBot: 0.94, halfWMid: 1.05, halfWTop: 0.92, crown: 0.015 },
            ];

  const mainBodyGeo = track(
    buildSmoothBodyGeometry(bodyStations, 32, 24, {
      sidePower: archetype === 'rally' ? 0.28 : 0.34,
      upperPower: archetype === 'muscle' ? 0.36 : 0.44,
      frontTaper: archetype === 'hyper' ? 0.90 : 0.93,
      rearTaper: archetype === 'rally' ? 0.98 : 0.96,
    }),
  );
  const mainBody = new THREE.Mesh(mainBodyGeo, paintMat);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  bodyGroup.add(mainBody);

  // 2. Smoothly lofted fastback / hyper / rally cabin greenhouse
  const canopyStations: BodyStation[] =
    archetype === 'hyper'
      ? [
          { z: -1.10, yBot: 0.72, yBelt: 0.74, yTop: 0.76, halfWBot: 0.72, halfWMid: 0.74, halfWTop: 0.64, crown: 0.01 },
          { z: -0.45, yBot: 0.74, yBelt: 0.99, yTop: 1.09, halfWBot: 0.78, halfWMid: 0.74, halfWTop: 0.58, crown: 0.035 },
          { z: 0.16, yBot: 0.76, yBelt: 1.04, yTop: 1.15, halfWBot: 0.79, halfWMid: 0.74, halfWTop: 0.56, crown: 0.045 },
          { z: 0.92, yBot: 0.80, yBelt: 0.98, yTop: 1.08, halfWBot: 0.76, halfWMid: 0.72, halfWTop: 0.54, crown: 0.035 },
          { z: 1.72, yBot: 0.83, yBelt: 0.87, yTop: 0.90, halfWBot: 0.68, halfWMid: 0.65, halfWTop: 0.50, crown: 0.02 },
        ]
      : archetype === 'rally'
        ? [
            { z: -0.86, yBot: 0.84, yBelt: 0.87, yTop: 0.90, halfWBot: 0.82, halfWMid: 0.82, halfWTop: 0.74, crown: 0.015 },
            { z: -0.34, yBot: 0.86, yBelt: 1.24, yTop: 1.36, halfWBot: 0.86, halfWMid: 0.83, halfWTop: 0.70, crown: 0.035 },
            { z: 0.42, yBot: 0.88, yBelt: 1.28, yTop: 1.40, halfWBot: 0.86, halfWMid: 0.83, halfWTop: 0.70, crown: 0.035 },
            { z: 1.24, yBot: 0.88, yBelt: 1.26, yTop: 1.37, halfWBot: 0.84, halfWMid: 0.81, halfWTop: 0.68, crown: 0.03 },
            { z: 1.78, yBot: 0.88, yBelt: 0.95, yTop: 1.00, halfWBot: 0.78, halfWMid: 0.76, halfWTop: 0.66, crown: 0.02 },
          ]
        : [
            { z: -0.92, yBot: 0.78, yBelt: 0.80, yTop: 0.82, halfWBot: 0.74, halfWMid: 0.76, halfWTop: 0.68, crown: 0.01 },
            { z: -0.32, yBot: 0.80, yBelt: 1.04, yTop: 1.17, halfWBot: 0.80, halfWMid: 0.76, halfWTop: 0.62, crown: 0.04 },
            { z: 0.28, yBot: 0.82, yBelt: 1.08, yTop: 1.24, halfWBot: 0.81, halfWMid: 0.77, halfWTop: 0.61, crown: 0.05 },
            { z: 0.98, yBot: 0.84, yBelt: 1.02, yTop: 1.14, halfWBot: 0.79, halfWMid: 0.75, halfWTop: 0.60, crown: 0.04 },
            { z: 1.66, yBot: 0.85, yBelt: 0.89, yTop: 0.93, halfWBot: 0.73, halfWMid: 0.70, halfWTop: 0.58, crown: 0.02 },
          ];
  const canopyGeo = track(
    buildSmoothBodyGeometry(canopyStations, 22, 20, {
      sidePower: archetype === 'rally' ? 0.5 : 0.66,
      upperPower: archetype === 'rally' ? 0.52 : 0.68,
      frontTaper: 0.9,
      rearTaper: 0.88,
    }),
  );
  const canopyMesh = new THREE.Mesh(canopyGeo, glassMat);
  bodyGroup.add(canopyMesh);

  // Painted curved roof shell floating flush over the glass canopy top
  const roofStations: BodyStation[] =
    archetype === 'hyper'
      ? [
          { z: -0.28, yBot: 1.05, yBelt: 1.10, yTop: 1.13, halfWBot: 0.54, halfWMid: 0.56, halfWTop: 0.48, crown: 0.03 },
          { z: 0.22, yBot: 1.09, yBelt: 1.14, yTop: 1.17, halfWBot: 0.56, halfWMid: 0.58, halfWTop: 0.50, crown: 0.03 },
          { z: 0.68, yBot: 1.04, yBelt: 1.10, yTop: 1.13, halfWBot: 0.53, halfWMid: 0.55, halfWTop: 0.47, crown: 0.025 },
        ]
      : archetype === 'rally'
        ? [
            { z: -0.26, yBot: 1.31, yBelt: 1.36, yTop: 1.40, halfWBot: 0.68, halfWMid: 0.70, halfWTop: 0.62, crown: 0.02 },
            { z: 0.44, yBot: 1.34, yBelt: 1.39, yTop: 1.43, halfWBot: 0.70, halfWMid: 0.72, halfWTop: 0.64, crown: 0.025 },
            { z: 1.20, yBot: 1.31, yBelt: 1.36, yTop: 1.40, halfWBot: 0.68, halfWMid: 0.70, halfWTop: 0.62, crown: 0.02 },
          ]
        : [
            { z: -0.22, yBot: 1.13, yBelt: 1.19, yTop: 1.22, halfWBot: 0.58, halfWMid: 0.60, halfWTop: 0.52, crown: 0.03 },
            { z: 0.28, yBot: 1.17, yBelt: 1.24, yTop: 1.27, halfWBot: 0.61, halfWMid: 0.63, halfWTop: 0.54, crown: 0.035 },
            { z: 0.78, yBot: 1.12, yBelt: 1.19, yTop: 1.22, halfWBot: 0.58, halfWMid: 0.60, halfWTop: 0.51, crown: 0.025 },
          ];
  const roofGeo = track(
    buildSmoothBodyGeometry(roofStations, 12, 16, {
      sidePower: 0.58,
      upperPower: 0.62,
      frontTaper: 0.9,
      rearTaper: 0.9,
    }),
  );
  const roofMesh = new THREE.Mesh(roofGeo, paintMat);
  roofMesh.castShadow = true;
  bodyGroup.add(roofMesh);

  // Archetype-distinctive hood, roof & body signature details
  if (archetype === 'muscle') {
    // Raised V8 power-dome hood bulge + twin racing stripes
    const domeGeo = track(new THREE.BoxGeometry(0.62, 0.08, 0.96));
    const dome = new THREE.Mesh(domeGeo, carbonMat);
    dome.position.set(0, 0.925, -1.42);
    dome.rotation.x = -0.15;
    bodyGroup.add(dome);
    const twinGeo = track(new THREE.BoxGeometry(0.14, 0.02, 1.04));
    for (const sx of [-0.22, 0.22]) {
      const st = new THREE.Mesh(twinGeo, accentMat);
      st.position.set(sx, 0.915, -1.42);
      st.rotation.x = -0.15;
      bodyGroup.add(st);
    }
  } else if (archetype === 'hyper') {
    // Le Mans dorsal shark fin + roof snorkel intake scoop
    const finGeo = track(new THREE.BoxGeometry(0.05, 0.24, 1.15));
    const fin = new THREE.Mesh(finGeo, carbonMat);
    fin.position.set(0, 1.04, 1.25);
    fin.rotation.x = -0.14;
    bodyGroup.add(fin);

    const scoopGeo = track(new THREE.BoxGeometry(0.32, 0.14, 0.54));
    const scoop = new THREE.Mesh(scoopGeo, carbonMat);
    scoop.position.set(0, 1.20, 0.20);
    bodyGroup.add(scoop);

    const stripeGeo = track(new THREE.BoxGeometry(0.16, 0.022, 0.94));
    const stripe = new THREE.Mesh(stripeGeo, accentMat);
    stripe.position.set(0, 0.725, -1.52);
    stripe.rotation.x = -0.245;
    bodyGroup.add(stripe);
  } else if (archetype === 'rally') {
    // Rally roof air intake vent + quad amber/white auxiliary rally fog pod bar!
    const roofVent = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.10, 0.42)), carbonMat);
    roofVent.position.set(0, 1.44, 0.14);
    bodyGroup.add(roofVent);

    const podBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 0.12, 0.16)), carbonMat);
    podBar.position.set(0, 0.68, -1.96);
    bodyGroup.add(podBar);

    const fogGeo = track(new THREE.CylinderGeometry(0.072, 0.072, 0.08, 14));
    fogGeo.rotateX(Math.PI / 2);
    for (const fx of [-0.34, -0.12, 0.12, 0.34]) {
      const pod = new THREE.Mesh(fogGeo, headlightMat);
      pod.position.set(fx, 0.68, -2.02);
      bodyGroup.add(pod);
    }
  } else if (archetype === 'gt3') {
    // Wide GT3 hood extractor vent + twin endurance stripes
    const vent = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.04, 0.56)), carbonMat);
    vent.position.set(0, 0.835, -1.48);
    vent.rotation.x = -0.22;
    bodyGroup.add(vent);

    const stripeGeo = track(new THREE.BoxGeometry(0.11, 0.022, 0.98));
    for (const sx of [-0.46, 0.46]) {
      const s = new THREE.Mesh(stripeGeo, accentMat);
      s.position.set(sx, 0.805, -1.48);
      s.rotation.x = -0.23;
      bodyGroup.add(s);
    }

    // Front bumper dive-plane canards
    const canardGeo = track(new THREE.BoxGeometry(0.24, 0.025, 0.34));
    for (const side of [-1, 1]) {
      const can = new THREE.Mesh(canardGeo, carbonMat);
      can.position.set(side * 0.96, 0.36, -2.04);
      can.rotation.z = side * 0.28;
      bodyGroup.add(can);
    }
  } else {
    // Classic GT single hood accent stripe
    const stripeGeo = track(new THREE.BoxGeometry(0.20, 0.022, 0.98));
    const stripe = new THREE.Mesh(stripeGeo, accentMat);
    stripe.position.set(0, 0.825, -1.50);
    stripe.rotation.x = -0.24;
    bodyGroup.add(stripe);
  }

  // 3. Smooth Carbon-Fiber Aerodynamic Front Splitter, Side Skirts & Rear Diffuser
  const splitterShape = new THREE.Shape();
  splitterShape.moveTo(-0.96, 0.18);
  splitterShape.quadraticCurveTo(0, -0.28, 0.96, 0.18);
  splitterShape.lineTo(0.88, 0.36);
  splitterShape.lineTo(-0.88, 0.36);
  splitterShape.closePath();
  const splitterGeo = track(
    new THREE.ExtrudeGeometry(splitterShape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.015, bevelSegments: 2 }),
  );
  splitterGeo.rotateX(Math.PI / 2);
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, archetype === 'hyper' ? 0.19 : 0.22, archetype === 'rally' ? -1.86 : -2.06);
  bodyGroup.add(splitter);

  // Side aerodynamic rocker blades
  const skirtGeo = track(new THREE.BoxGeometry(0.14, 0.055, archetype === 'rally' ? 1.82 : 2.04));
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(side * 0.94, 0.20, 0.02);
    bodyGroup.add(skirt);
  }

  // Sculpted front intake opening flush in closed nose cap
  const intakeGeo = track(new THREE.BoxGeometry(1.18, 0.17, 0.08));
  const intake = new THREE.Mesh(intakeGeo, carbonMat);
  intake.position.set(0, 0.34, archetype === 'rally' ? -2.05 : -2.27);
  bodyGroup.add(intake);

  // 4. Archetype-specific Rear Wing / Spoiler
  if (archetype === 'muscle') {
    // Sleek aggressive wide ducktail lip spoiler
    const lipGeo = track(new THREE.BoxGeometry(1.88, 0.16, 0.24));
    const lip = new THREE.Mesh(lipGeo, carbonMat);
    lip.position.set(0, 0.96, 2.22);
    lip.rotation.x = 0.42;
    lip.castShadow = true;
    bodyGroup.add(lip);
  } else if (archetype === 'rally') {
    // Sleek WRC dual-plane tarmac rally wing hugging the hatch roofline
    const topWing = new THREE.Mesh(track(new THREE.BoxGeometry(1.68, 0.055, 0.30)), paintMat);
    topWing.position.set(0, 1.38, 1.66);
    topWing.rotation.x = 0.12;
    topWing.castShadow = true;
    bodyGroup.add(topWing);

    const lowerWing = new THREE.Mesh(track(new THREE.BoxGeometry(1.64, 0.045, 0.20)), carbonMat);
    lowerWing.position.set(0, 1.18, 1.70);
    bodyGroup.add(lowerWing);

    const sidePlateGeo = track(new THREE.BoxGeometry(0.036, 0.42, 0.32));
    for (const side of [-1, 1]) {
      const sp = new THREE.Mesh(sidePlateGeo, carbonMat);
      sp.position.set(side * 0.84, 1.20, 1.66);
      bodyGroup.add(sp);
    }
  } else {
    // Curved Airfoil GT / GT3 / Hyper Rear Wing Spoiler + Swan-Neck Uprights
    const wingW = archetype === 'hyper' ? 2.18 : archetype === 'gt3' ? 2.24 : 1.98;
    const wingY = archetype === 'hyper' ? 1.18 : archetype === 'gt3' ? 1.24 : 1.13;
    const wingZ = archetype === 'hyper' ? 2.16 : archetype === 'gt3' ? 2.14 : 2.02;
    const foil = new THREE.Shape();
    foil.moveTo(-0.16, 0.01);
    foil.quadraticCurveTo(-0.02, 0.045, 0.16, 0.018);
    foil.quadraticCurveTo(0.02, -0.008, -0.16, 0.01);
    const wingGeo = track(
      new THREE.ExtrudeGeometry(foil, {
        depth: wingW,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.008,
        bevelSegments: 2,
      }),
    );
    wingGeo.translate(0, 0, -wingW * 0.5);
    wingGeo.rotateY(Math.PI / 2);
    const wingBlade = new THREE.Mesh(wingGeo, carbonMat);
    wingBlade.position.set(0, wingY, wingZ);
    wingBlade.rotation.x = archetype === 'hyper' ? 0.18 : archetype === 'gt3' ? 0.2 : 0.14;
    wingBlade.castShadow = true;
    bodyGroup.add(wingBlade);

    const endPlateGeo = track(
      new THREE.BoxGeometry(0.036, archetype === 'gt3' ? 0.28 : archetype === 'hyper' ? 0.24 : 0.16, 0.44),
    );
    const uprightGeo = track(new THREE.BoxGeometry(0.04, archetype === 'gt3' ? 0.44 : 0.36, 0.18));
    for (const side of [-1, 1]) {
      const ep = new THREE.Mesh(endPlateGeo, paintMat);
      ep.position.set(side * (wingW * 0.5 + 0.01), wingY - 0.01, wingZ);
      bodyGroup.add(ep);

      const up = new THREE.Mesh(uprightGeo, carbonMat);
      up.position.set(side * 0.46, wingY - (archetype === 'gt3' ? 0.21 : 0.18), wingZ - 0.06);
      up.rotation.x = -0.2;
      bodyGroup.add(up);
    }
  }

  const rearZ = archetype === 'hyper' ? 2.34 : archetype === 'muscle' ? 2.30 : archetype === 'rally' ? 2.02 : 2.26;
  const frontZ = archetype === 'hyper' ? -2.36 : archetype === 'muscle' ? -2.30 : archetype === 'rally' ? -2.06 : -2.28;
  const tailY = archetype === 'hyper' ? 0.62 : archetype === 'muscle' ? 0.72 : archetype === 'rally' ? 0.73 : 0.68;

  // 5. Rear Diffuser + Titanium Exhaust Pipes
  const diffuserGeo = track(new THREE.BoxGeometry(archetype === 'hyper' ? 1.72 : 1.64, 0.22, 0.28));
  const diffuser = new THREE.Mesh(diffuserGeo, carbonMat);
  diffuser.position.set(0, 0.33, rearZ - 0.13);
  bodyGroup.add(diffuser);

  const finGeo = track(new THREE.BoxGeometry(0.025, 0.18, 0.22));
  for (const fx of [-0.54, -0.22, 0.22, 0.54]) {
    const fin = new THREE.Mesh(finGeo, carbonMat);
    fin.position.set(fx, 0.30, rearZ - 0.04);
    bodyGroup.add(fin);
  }

  const pipeGeo = track(new THREE.CylinderGeometry(0.052, 0.056, 0.2, 16));
  pipeGeo.rotateX(Math.PI / 2);
  const exhaustInnerGeo = track(new THREE.CylinderGeometry(0.04, 0.04, 0.21, 14));
  exhaustInnerGeo.rotateX(Math.PI / 2);
  const exhaustInnerMat = track(new THREE.MeshBasicMaterial({ color: 0x050506 }));

  const exhaustFlames: THREE.Mesh[] = [];
  const flameGeo = track(new THREE.ConeGeometry(0.065, 0.78, 12));
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x5cd6ff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const pipeXs = archetype === 'hyper' ? [-0.14, 0.0, 0.14] : archetype === 'rally' ? [-0.46, 0.46] : [-0.42, -0.30, 0.30, 0.42];
  for (const ex of pipeXs) {
    const pipe = new THREE.Mesh(pipeGeo, exhaustMat);
    pipe.position.set(ex, 0.33, rearZ - 0.02);
    bodyGroup.add(pipe);

    const inner = new THREE.Mesh(exhaustInnerGeo, exhaustInnerMat);
    inner.position.set(ex, 0.33, rearZ - 0.01);
    bodyGroup.add(inner);
  }
  const flameXs = archetype === 'hyper' ? [0.0] : archetype === 'rally' ? [-0.46, 0.46] : [-0.36, 0.36];
  for (const ex of flameXs) {
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ex, 0.33, rearZ + 0.38);
    flame.visible = false;
    bodyGroup.add(flame);
    exhaustFlames.push(flame);
  }

  // 6. Sculpted teardrop side wing mirrors
  const mirrorStemGeo = track(new THREE.BoxGeometry(0.16, 0.028, 0.07));
  const mirrorCapGeo = track(new THREE.SphereGeometry(0.075, 14, 10));
  mirrorCapGeo.scale(1.25, 0.62, 0.85);
  const mirrorY = archetype === 'hyper' ? 0.80 : archetype === 'rally' ? 0.94 : 0.88;
  for (const side of [-1, 1]) {
    const stem = new THREE.Mesh(mirrorStemGeo, carbonMat);
    stem.position.set(side * 0.88, mirrorY, -0.44);
    bodyGroup.add(stem);

    const cap = new THREE.Mesh(mirrorCapGeo, paintMat);
    cap.position.set(side * 0.98, mirrorY + 0.02, -0.44);
    bodyGroup.add(cap);
  }

  // 7. Sleek LED Headlights + soft flush tarmac light pools
  const hlGeo = track(new THREE.SphereGeometry(0.14, 14, 10));
  hlGeo.scale(1.35, 0.38, 0.72);
  const poolGeo = track(new THREE.PlaneGeometry(1.85, 8.5));
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = track(
    new THREE.MeshBasicMaterial({
      map: contactShadowMap,
      color: 0xffe4ad,
      transparent: true,
      opacity: isPlayer ? 0.14 : 0.09,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const headlightBeams: THREE.Mesh[] = [];
  const hlY = archetype === 'hyper' ? 0.54 : archetype === 'muscle' ? 0.69 : archetype === 'rally' ? 0.68 : 0.60;
  const hlZ = frontZ + (archetype === 'rally' ? 0.14 : 0.15);
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(side * 0.65, hlY, hlZ);
    hl.rotation.y = side * -0.26;
    hl.rotation.x = 0.32;
    bodyGroup.add(hl);

    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.position.set(side * 0.72, 0.06, -6.5);
    root.add(pool);
    headlightBeams.push(pool);
  }

  // 8. Recessed full-width sculpted LED rear taillight blade + license plate recess (flush inside closed transom)
  const rearBezel = new THREE.Mesh(track(new THREE.BoxGeometry(1.66, 0.14, 0.08)), carbonMat);
  rearBezel.position.set(0, tailY, rearZ - 0.01);
  bodyGroup.add(rearBezel);

  const tailBar = new THREE.Mesh(track(new THREE.BoxGeometry(1.54, 0.044, 0.05)), tailLightMat);
  tailBar.position.set(0, tailY, rearZ + 0.025);
  bodyGroup.add(tailBar);

  for (const side of [-1, 1]) {
    const tc = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.085, 0.06)), tailLightMat);
    tc.position.set(side * 0.58, tailY, rearZ + 0.025);
    bodyGroup.add(tc);
  }

  const plateRecess = new THREE.Mesh(track(new THREE.BoxGeometry(0.50, 0.13, 0.06)), accentMat);
  plateRecess.position.set(0, tailY - 0.16, rearZ - 0.01);
  bodyGroup.add(plateRecess);

  const plateMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.42, 0.095, 0.03)),
    track(new THREE.MeshStandardMaterial({ color: 0xe9e1d4, roughness: 0.42, metalness: 0.15 })),
  );
  plateMesh.position.set(0, tailY - 0.16, rearZ + 0.025);
  bodyGroup.add(plateMesh);

  // Wheel placements flush with each archetype's sculpted fenders
  const wheelXFront = archetype === 'hyper' ? 1.02 : archetype === 'muscle' ? 1.01 : 0.99;
  const wheelXRear = archetype === 'hyper' ? 1.08 : archetype === 'muscle' ? 1.06 : archetype === 'rally' ? 1.0 : 1.03;
  const wheelZFront = archetype === 'rally' ? -1.24 : -1.38;
  const wheelZRear = archetype === 'rally' ? 1.24 : archetype === 'hyper' ? 1.40 : 1.34;
  const wheelPositions: Array<[number, number, number, boolean]> = [
    [-wheelXFront, 0.34, wheelZFront, true],  // FL
    [wheelXFront, 0.34, wheelZFront, true],   // FR
    [-wheelXRear, 0.35, wheelZRear, false],   // RL
    [wheelXRear, 0.35, wheelZRear, false],    // RR
  ];

  // 10. Four silky-smooth 32-segment articulated Wheel Assemblies with deep-dish forged alloys
  const tireGeo = track(new THREE.CylinderGeometry(0.34, 0.34, 0.28, 32));
  tireGeo.rotateZ(Math.PI / 2);
  const sidewallGeo = track(new THREE.TorusGeometry(0.29, 0.05, 12, 32));
  sidewallGeo.rotateY(Math.PI / 2);
  const rimBarrelGeo = track(new THREE.CylinderGeometry(0.245, 0.245, 0.29, 28));
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const rimLipGeo = track(new THREE.TorusGeometry(0.24, 0.022, 10, 28));
  rimLipGeo.rotateY(Math.PI / 2);
  const spokeGeo = track(new THREE.BoxGeometry(0.295, 0.03, 0.45));
  const rotorGeo = track(new THREE.CylinderGeometry(0.185, 0.185, 0.055, 20));
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = track(new THREE.BoxGeometry(0.10, 0.15, 0.11));

  const wheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];

  for (const [wx, wy, wz, isFront] of wheelPositions) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wx, wy, wz);
    root.add(steerPivot);

    const spinGroup = new THREE.Group();
    steerPivot.add(spinGroup);

    const tire = new THREE.Mesh(tireGeo, rubberMat);
    tire.castShadow = true;
    spinGroup.add(tire);

    const sideSign = wx < 0 ? -1 : 1;
    const sidewall = new THREE.Mesh(sidewallGeo, rubberMat);
    sidewall.position.x = sideSign * 0.12;
    spinGroup.add(sidewall);

    const barrel = new THREE.Mesh(rimBarrelGeo, carbonMat);
    spinGroup.add(barrel);

    const lip = new THREE.Mesh(rimLipGeo, alloyMat);
    lip.position.x = sideSign * 0.135;
    spinGroup.add(lip);

    // 5-pair (10-spoke) sculpted alloy rim
    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(spokeGeo, alloyMat);
      spoke.rotation.x = (s * Math.PI) / 5;
      spinGroup.add(spoke);
    }

    const hub = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.06, 0.06, 0.305, 16)).rotateZ(Math.PI / 2),
      alloyMat,
    );
    spinGroup.add(hub);

    // Static brake disc + painted caliper on the steer pivot
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.x = wx < 0 ? 0.05 : -0.05;
    steerPivot.add(rotor);

    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(wx < 0 ? 0.035 : -0.035, 0.08, 0.12);
    steerPivot.add(caliper);

    if (isFront) wheelPivots.push(steerPivot);
    wheelMeshes.push(spinGroup);
  }

  // 11. Soft radial contact shadow plane directly beneath the car
  const shadowPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.85, 5.2)),
    track(
      new THREE.MeshBasicMaterial({
        map: contactShadowMap,
        transparent: true,
        opacity: 0.74,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    ),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  return {
    root,
    bodyGroup,
    wheelPivots,
    wheelMeshes,
    brakeMaterials,
    exhaustFlames,
    headlightBeams,
    setLivery(next: CarLivery) {
      paintMat.color.setHex(next.bodyColor);
      accentMat.color.setHex(next.accentColor);
      caliperMat.color.setHex(next.caliperColor);
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

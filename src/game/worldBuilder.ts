import * as THREE from 'three';
import { TrackData, isInsideGap, sampleTrackAt } from './track';
import { ProceduralTextureSet } from './textures';
import { MapThemePalette, TRACK_MAPS } from './types';

export interface BuiltWorld {
  group: THREE.Group;
  update: (time: number) => void;
  dispose: () => void;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function valueNoise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);

  const h = (a: number, b: number) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  const a = h(xi, zi);
  const b = h(xi + 1, zi);
  const c = h(xi, zi + 1);
  const d = h(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2D(x: number, z: number): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    v += amp * valueNoise(x * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return v;
}

function ridgeNoise(x: number, z: number): number {
  const n = fbm2D(x, z);
  const r = 1 - Math.abs(n * 2 - 1);
  return r * r;
}

export function buildMountainWorld(
  track: TrackData,
  textures: ProceduralTextureSet,
  sunDirection: THREE.Vector3,
  theme: MapThemePalette = TRACK_MAPS[0].theme,
): BuiltWorld {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const reg = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };
  const rand = seededRandom(20260711);

  const n = track.samples.length;
  const halfW = track.halfWidth;
  const trackCenterX = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const trackCenterZ = (track.bounds.minZ + track.bounds.maxZ) * 0.5;

  // Fast coarse sample table for terrain-to-road distance queries (every 3rd sample = 160 points)
  const coarseSamples: TrackData['samples'] = [];
  for (let i = 0; i < n; i += 3) {
    coarseSamples.push(track.samples[i]);
  }

  function nearestTrackInfo(x: number, z: number): { dist: number; roadY: number; s: number } {
    let bestD2 = Infinity;
    let bestY = 18;
    let bestS = 0;
    for (let i = 0; i < coarseSamples.length; i++) {
      const p = coarseSamples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestY = p.y;
        bestS = coarseSamples[i].s;
      }
    }
    return { dist: Math.sqrt(bestD2), roadY: bestY, s: bestS };
  }

  function terrainHeightAt(x: number, z: number): number {
    const { dist, roadY, s } = nearestTrackInfo(x, z);

    // Wide dramatic sunset valley vista straight north-west (-Z) so the blazing sun orb crowns the mountain pass!
    const relX = x - trackCenterX;
    const relZ = z - trackCenterZ;
    const radial = Math.hypot(relX, relZ);
    const valleyDirDot = (relX * sunDirection.x + relZ * sunDirection.z) / (radial || 1);
    const sunsetNotch = Math.pow(Math.max(0, valleyDirDot), 1.6) * Math.max(0, 1 - Math.abs(radial - 250) / 420);

    // Also carve a gentle opening directly down the start/finish straight (-Z)
    const startCorridor = Math.exp(-(x * x) / (155 * 155)) * Math.max(0, Math.min(1, (-z - 30) / 140));

    // Base rolling alpine terrain + sharp granite ridge peaks around outer ring
    const baseHills = fbm2D(x * 0.0065 + 4.1, z * 0.0065 - 2.3) * 28 - 10;
    const outerRise = Math.max(0, (radial - 210) / 190);
    const alpinePeaks = ridgeNoise(x * 0.0056 + 1.7, z * 0.0056 + 8.3) * (48 + outerRise * 102);

    // Dramatic alpine cliffside peaks flanking left & right of the circuit
    const leftPeak = Math.exp(-((x + 150) * (x + 150) + (z + 60) * (z + 60)) / (95 * 95)) * 46;
    const rightPeak = Math.exp(-((x - 165) * (x - 165) + (z + 100) * (z + 100)) / (115 * 115)) * 68;

    let rawY = 4.0 + baseHills + alpinePeaks * Math.min(1.0, outerRise * 0.8 + 0.14) + leftPeak + rightPeak;
    rawY -= sunsetNotch * 72 + startCorridor * 52;

    // Carve deep abyss under jump gaps so players look straight down into the canyon / magma fissure
    const gap = isInsideGap(track, s, -3.5);
    const flatMargin = halfW + 2.6;
    const blendZone = 26.0;
    const targetBedY = gap ? roadY - gap.depth : roadY - 0.82;
    if (dist <= flatMargin) {
      return targetBedY;
    }
    if (dist < flatMargin + blendZone) {
      const u = (dist - flatMargin) / blendZone;
      const smooth = u * u * (3 - 2 * u);
      return targetBedY * (1 - smooth) + rawY * smooth;
    }
    return rawY;
  }

  // ---------------------------------------------------------------------------
  // 1. Banked Asphalt Road Surface Ribbon
  // ---------------------------------------------------------------------------
  const roadVerts: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const smp = track.samples[i % n];
    const uDist = (i / n) * track.length;
    const vCoord = uDist / 16.0; // tile asphalt markings every 16m

    const lx = smp.pos.x - smp.right.x * halfW;
    const ly = smp.pos.y - smp.right.y * halfW;
    const lz = smp.pos.z - smp.right.z * halfW;

    const rx = smp.pos.x + smp.right.x * halfW;
    const ry = smp.pos.y + smp.right.y * halfW;
    const rz = smp.pos.z + smp.right.z * halfW;

    roadVerts.push(lx, ly, lz, rx, ry, rz);
    roadUvs.push(0, vCoord, 1, vCoord);

    if (i < n && !isInsideGap(track, smp.s, -0.5)) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      roadIndices.push(a, b, c, b, d, c);
    }
  }

  const roadGeo = reg(new THREE.BufferGeometry());
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();

  const roadMat = reg(
    new THREE.MeshStandardMaterial({
      color: theme.roadTintHex,
      map: textures.asphaltMap,
      roughnessMap: textures.asphaltRoughness,
      bumpMap: textures.asphaltBump,
      bumpScale: 0.1,
      roughness: 0.78,
      metalness: 0.1,
      envMapIntensity: 0.32,
    }),
  );

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // ---------------------------------------------------------------------------
  // 2. Red/White Apex Rumble Curbs + Stone Retaining Walls beneath shoulders
  // ---------------------------------------------------------------------------
  const shoulderW = halfW + 1.05;
  const wallDepth = 22.0;

  const curbVerts: number[] = [];
  const curbUvs: number[] = [];
  const curbIndices: number[] = [];
  let curbQuadCount = 0;

  const wallVerts: number[] = [];
  const wallUvs: number[] = [];
  const wallIndices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const smp = track.samples[i % n];
    const uDist = (i / n) * track.length;

    // Retaining stone embankment wall down both sides
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1;
      const topX = smp.pos.x + smp.right.x * sign * shoulderW;
      const topY = smp.pos.y + smp.right.y * sign * shoulderW - 0.14;
      const topZ = smp.pos.z + smp.right.z * sign * shoulderW;

      // Top vertex
      wallVerts.push(topX, topY, topZ);
      // Slight batter outward at bottom for realistic terraced masonry
      wallVerts.push(topX + smp.right.x * sign * 3.8, topY - wallDepth, topZ + smp.right.z * sign * 3.8);

      const wu = uDist / 20.0;
      wallUvs.push(wu, 0, wu, 1.5);
    }

    const inGap = isInsideGap(track, smp.s, -0.5);
    if (i < n && !inGap) {
      for (let side = 0; side < 2; side++) {
        const base = i * 4 + side * 2;
        const next = base + 4;
        if (side === 0) {
          wallIndices.push(base, next, base + 1, base + 1, next, next + 1);
        } else {
          wallIndices.push(base, base + 1, next, base + 1, next + 1, next);
        }
      }
    }

    // Add rumble curbing strips along moderate-to-sharp curves
    if (i < n && !inGap) {
      const nextSmp = track.samples[(i + 1) % n];
      const absC = Math.abs(smp.curvature);
      if (absC > 0.008) {
        for (const sign of [-1, 1]) {
          // Place curbs more prominently on inside apex & outside exit
          const inner = halfW - 0.12;
          const outer = halfW + 0.65;
          const yLift = 0.045;

          const p0x = smp.pos.x + smp.right.x * sign * inner;
          const p0y = smp.pos.y + smp.right.y * sign * inner + yLift;
          const p0z = smp.pos.z + smp.right.z * sign * inner;

          const p1x = smp.pos.x + smp.right.x * sign * outer;
          const p1y = smp.pos.y + smp.right.y * sign * outer + yLift;
          const p1z = smp.pos.z + smp.right.z * sign * outer;

          const q0x = nextSmp.pos.x + nextSmp.right.x * sign * inner;
          const q0y = nextSmp.pos.y + nextSmp.right.y * sign * inner + yLift;
          const q0z = nextSmp.pos.z + nextSmp.right.z * sign * inner;

          const q1x = nextSmp.pos.x + nextSmp.right.x * sign * outer;
          const q1y = nextSmp.pos.y + nextSmp.right.y * sign * outer + yLift;
          const q1z = nextSmp.pos.z + nextSmp.right.z * sign * outer;

          const idx = curbQuadCount * 4;
          curbVerts.push(p0x, p0y, p0z, p1x, p1y, p1z, q0x, q0y, q0z, q1x, q1y, q1z);
          const v0 = uDist / 5.5;
          const v1 = v0 + track.length / n / 5.5;
          curbUvs.push(0, v0, 1, v0, 0, v1, 1, v1);
          if (sign === 1) {
            curbIndices.push(idx, idx + 1, idx + 2, idx + 1, idx + 3, idx + 2);
          } else {
            curbIndices.push(idx, idx + 2, idx + 1, idx + 1, idx + 2, idx + 3);
          }
          curbQuadCount++;
        }
      }
    }
  }

  const wallGeo = reg(new THREE.BufferGeometry());
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallVerts, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUvs, 2));
  wallGeo.setIndex(wallIndices);
  wallGeo.computeVertexNormals();
  const wallMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.rockMap,
      bumpMap: textures.rockBump,
      bumpScale: 0.25,
      roughness: 0.92,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );
  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  wallMesh.receiveShadow = true;
  group.add(wallMesh);

  if (curbQuadCount > 0) {
    const curbGeo = reg(new THREE.BufferGeometry());
    curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbVerts, 3));
    curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
    curbGeo.setIndex(curbIndices);
    curbGeo.computeVertexNormals();
    const curbMat = reg(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.curbMap,
        roughness: 0.84,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    const curbMesh = new THREE.Mesh(curbGeo, curbMat);
    curbMesh.receiveShadow = true;
    group.add(curbMesh);
  }

  // ---------------------------------------------------------------------------
  // 3. Double-Sided Corrugated Steel Guardrails + Posts + Sunset Reflectors
  // ---------------------------------------------------------------------------
  const railOffset = halfW + 0.72;
  const railVerts: number[] = [];
  const railIndices: number[] = [];
  for (let i = 0; i <= n; i++) {
    const smp = track.samples[i % n];
    for (const sign of [-1, 1]) {
      const bx = smp.pos.x + smp.right.x * sign * railOffset;
      const by = smp.pos.y + smp.right.y * sign * railOffset;
      const bz = smp.pos.z + smp.right.z * sign * railOffset;
      railVerts.push(bx, by + 0.36, bz);
      railVerts.push(bx, by + 0.76, bz);
    }
    if (i < n && !isInsideGap(track, smp.s, -0.5)) {
      for (let side = 0; side < 2; side++) {
        const b = i * 4 + side * 2;
        const nx = b + 4;
        railIndices.push(b, b + 1, nx, b + 1, nx + 1, nx);
      }
    }
  }
  const railGeo = reg(new THREE.BufferGeometry());
  railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railVerts, 3));
  railGeo.setIndex(railIndices);
  railGeo.computeVertexNormals();
  const railMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xb6b9bf,
      metalness: 0.72,
      roughness: 0.38,
      side: THREE.DoubleSide,
    }),
  );
  group.add(new THREE.Mesh(railGeo, railMat));

  // Instanced guardrail posts & subtle amber/red sunset reflectors
  const postStep = 4;
  const postCount = Math.floor(n / postStep) * 2;
  const postGeo = reg(new THREE.BoxGeometry(0.11, 0.92, 0.11));
  const postMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x565a62,
      metalness: 0.6,
      roughness: 0.62,
    }),
  );
  const postInst = new THREE.InstancedMesh(postGeo, postMat, postCount);

  const reflGeo = reg(new THREE.BoxGeometry(0.08, 0.12, 0.14));
  const reflMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffaa44,
      emissive: new THREE.Color(0xff7722),
      emissiveIntensity: 0.85,
      roughness: 0.25,
    }),
  );
  const reflInst = new THREE.InstancedMesh(reflGeo, reflMat, postCount);

  const dummy = new THREE.Object3D();
  let pIdx = 0;
  for (let i = 0; i < n; i += postStep) {
    const smp = track.samples[i];
    if (isInsideGap(track, smp.s, -0.5)) continue;
    const yaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
    for (const sign of [-1, 1]) {
      if (pIdx >= postCount) break;
      const px = smp.pos.x + smp.right.x * sign * (railOffset + 0.08);
      const py = smp.pos.y + smp.right.y * sign * (railOffset + 0.08);
      const pz = smp.pos.z + smp.right.z * sign * (railOffset + 0.08);

      dummy.position.set(px, py + 0.40, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(pIdx, dummy.matrix);

      dummy.position.set(
        px - smp.right.x * sign * 0.11,
        py + 0.64,
        pz - smp.right.z * sign * 0.11,
      );
      dummy.updateMatrix();
      reflInst.setMatrixAt(pIdx, dummy.matrix);
      pIdx++;
    }
  }
  postInst.instanceMatrix.needsUpdate = true;
  postInst.computeBoundingSphere();
  reflInst.instanceMatrix.needsUpdate = true;
  reflInst.computeBoundingSphere();
  group.add(postInst, reflInst);

  // ---------------------------------------------------------------------------
  // 4. Sculpted Alpine Mountain Terrain Mesh (with Vertex Albedo & Snow Peaks)
  // ---------------------------------------------------------------------------
  const tSize = 1040;
  const tSegs = 128;
  const terrainGeo = reg(new THREE.PlaneGeometry(tSize, tSize, tSegs, tSegs));
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate(trackCenterX, 0, trackCenterZ);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cGrass = new THREE.Color(theme.grassHex);
  const cScree = new THREE.Color(theme.screeHex);
  const cCliff = new THREE.Color(theme.cliffHex);
  const cSnow = new THREE.Color(theme.snowHex);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = terrainHeightAt(x, z);
    posAttr.setY(i, y);
  }
  terrainGeo.computeVertexNormals();

  const normAttr = terrainGeo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i);
    const ny = normAttr.getY(i); // 1 = flat, < 0.72 = steep rock cliff
    const nVal = valueNoise(posAttr.getX(i) * 0.055, posAttr.getZ(i) * 0.055);

    if (y > 76 - nVal * 12 && ny > 0.5) {
      const snowMix = Math.min(1, (y - (68 - nVal * 10)) / 22);
      cTmp.copy(cScree).lerp(cSnow, snowMix);
    } else if (ny < 0.78) {
      const cliffMix = Math.min(1, (0.78 - ny) / 0.22);
      cTmp.copy(cScree).lerp(cCliff, cliffMix);
    } else if (y > 36) {
      const sMix = Math.min(1, (y - 36) / 26);
      cTmp.copy(cGrass).lerp(cScree, sMix * 0.85);
    } else {
      cTmp.copy(cGrass).offsetHSL(0, 0, (nVal - 0.5) * 0.04);
    }
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMat = reg(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.02,
      envMapIntensity: 0.14,
      flatShading: false,
    }),
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // ---------------------------------------------------------------------------
  // 5. Glistening Sunset Alpine Lake in Valley Floor
  // ---------------------------------------------------------------------------
  const lakeGeo = reg(new THREE.CircleGeometry(280, 48));
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeMat = reg(
    new THREE.MeshPhysicalMaterial({
      color: theme.lakeHex,
      roughness: theme.lakeHex === 0x6b1d0d ? 0.32 : 0.14,
      metalness: theme.lakeHex === 0x6b1d0d ? 0.25 : 0.85,
      emissive: theme.lakeHex === 0x6b1d0d ? new THREE.Color(0x99240b) : new THREE.Color(0x000000),
      emissiveIntensity: theme.lakeHex === 0x6b1d0d ? 0.85 : 0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.4,
    }),
  );
  const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
  lakeMesh.position.set(trackCenterX - 30, 5.2, trackCenterZ - 260);
  group.add(lakeMesh);

  // ---------------------------------------------------------------------------
  // 6. Distant Panoramic Snow-Capped Mountain Silhouette Ring
  // ---------------------------------------------------------------------------
  const ringSegs = 120;
  const ringVerts: number[] = [];
  const ringColors: number[] = [];
  const ringIndices: number[] = [];
  const rInner = 540;
  const rPeak = 680;
  const peakBase = new THREE.Color(0x2a1f2d);
  const peakAlpen = new THREE.Color(0xb85e4e);

  for (let i = 0; i <= ringSegs; i++) {
    const ang = (i / ringSegs) * Math.PI * 2;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);

    // Deeper, wider scenic notch in front of the blazing sun disk so golden orb sits majestically above the peaks
    const dirDot = dx * sunDirection.x + dz * sunDirection.z;
    const notchFactor = dirDot > 0.55 ? Math.max(0.28, 1.0 - (dirDot - 0.55) * 1.75) : 1.0;

    const ridge =
      (0.45 + 0.42 * Math.sin(ang * 7.0 + 1.2) + 0.3 * Math.sin(ang * 13.0 - 0.8) + 0.22 * Math.cos(ang * 21.0)) *
      notchFactor;
    const peakH = 56 + Math.max(8, ridge * 92);

    ringVerts.push(trackCenterX + dx * rInner, -8, trackCenterZ + dz * rInner);
    ringVerts.push(trackCenterX + dx * rPeak, peakH, trackCenterZ + dz * rPeak);

    const sunLit = Math.max(0, dirDot * 0.5 + 0.5);
    const ringBase = new THREE.Color(theme.ringBaseHex);
    const ringPeak = new THREE.Color(theme.ringPeakHex);
    cTmp.copy(ringBase).lerp(ringPeak, Math.pow(sunLit, 2.0) * 0.72);
    ringColors.push(ringBase.r, ringBase.g, ringBase.b);
    ringColors.push(cTmp.r, cTmp.g, cTmp.b);

    if (i < ringSegs) {
      const a = i * 2;
      ringIndices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const ringGeo = reg(new THREE.BufferGeometry());
  ringGeo.setAttribute('position', new THREE.Float32BufferAttribute(ringVerts, 3));
  ringGeo.setAttribute('color', new THREE.Float32BufferAttribute(ringColors, 3));
  ringGeo.setIndex(ringIndices);
  ringGeo.computeVertexNormals();
  const ringMat = reg(
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      fog: true,
      side: THREE.DoubleSide,
    }),
  );
  group.add(new THREE.Mesh(ringGeo, ringMat));

  // ---------------------------------------------------------------------------
  // 7. Instanced Alpine Pine / Spruce Forests (multi-tiered silhouettes)
  // ---------------------------------------------------------------------------
  const treeCount = 340;
  const trunkGeo = reg(new THREE.CylinderGeometry(0.2, 0.38, 4.6, 6));
  const trunkMat = reg(new THREE.MeshStandardMaterial({ color: 0x261a14, roughness: 0.96, envMapIntensity: 0.1 }));
  const cone1Geo = reg(new THREE.ConeGeometry(2.85, 5.4, 7));
  const cone2Geo = reg(new THREE.ConeGeometry(2.2, 4.8, 7));
  const cone3Geo = reg(new THREE.ConeGeometry(1.45, 4.1, 7));
  const foliageMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.1,
      flatShading: true,
    }),
  );

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const c1Inst = new THREE.InstancedMesh(cone1Geo, foliageMat, treeCount);
  const c2Inst = new THREE.InstancedMesh(cone2Geo, foliageMat, treeCount);
  const c3Inst = new THREE.InstancedMesh(cone3Geo, foliageMat, treeCount);

  const treeColor = new THREE.Color();
  let tPlaced = 0;
  for (let attempt = 0; attempt < 2600 && tPlaced < treeCount; attempt++) {
    const tx = trackCenterX + (rand() - 0.5) * 680;
    const tz = trackCenterZ + (rand() - 0.5) * 680;
    const { dist } = nearestTrackInfo(tx, tz);
    if (dist < halfW + 7.2 || dist > 235) continue;

    const ty = terrainHeightAt(tx, tz);
    if (ty < 7.5 || ty > 68) continue;

    const sc = 0.78 + rand() * 0.78;
    const rotY = rand() * Math.PI * 2;

    dummy.position.set(tx, ty + 1.5 * sc, tz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(tPlaced, dummy.matrix);

    dummy.position.set(tx, ty + 4.8 * sc, tz);
    dummy.updateMatrix();
    c1Inst.setMatrixAt(tPlaced, dummy.matrix);

    dummy.position.set(tx, ty + 7.4 * sc, tz);
    dummy.rotation.set(0, rotY + 0.5, 0);
    dummy.updateMatrix();
    c2Inst.setMatrixAt(tPlaced, dummy.matrix);

    dummy.position.set(tx, ty + 9.9 * sc, tz);
    dummy.rotation.set(0, rotY + 1.1, 0);
    dummy.updateMatrix();
    c3Inst.setMatrixAt(tPlaced, dummy.matrix);

    // Map-matched foliage hues (pine evergreens or frosted twilight spruces)
    treeColor.setHSL(theme.treeHue + (rand() - 0.5) * 0.05, theme.treeSat + rand() * 0.14, theme.treeLight + rand() * 0.048);
    c1Inst.setColorAt(tPlaced, treeColor);
    c2Inst.setColorAt(tPlaced, treeColor);
    treeColor.offsetHSL(0.0, 0.02, 0.018);
    c3Inst.setColorAt(tPlaced, treeColor);

    tPlaced++;
  }
  trunkInst.count = theme.showTrees ? tPlaced : 0;
  c1Inst.count = theme.showTrees ? tPlaced : 0;
  c2Inst.count = theme.showTrees ? tPlaced : 0;
  c3Inst.count = theme.showTrees ? tPlaced : 0;
  [trunkInst, c1Inst, c2Inst, c3Inst].forEach((m) => {
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  });
  if (c1Inst.instanceColor) c1Inst.instanceColor.needsUpdate = true;
  if (c2Inst.instanceColor) c2Inst.instanceColor.needsUpdate = true;
  if (c3Inst.instanceColor) c3Inst.instanceColor.needsUpdate = true;
  if (theme.showTrees) {
    group.add(trunkInst, c1Inst, c2Inst, c3Inst);
  }

  // ---------------------------------------------------------------------------
  // 8. Instanced Alpine Granite Boulders
  // ---------------------------------------------------------------------------
  const rockCount = 120;
  const rockGeo = reg(new THREE.DodecahedronGeometry(2.2, 0));
  const rockInstMat = reg(
    new THREE.MeshStandardMaterial({
      color: theme.rockTintHex,
      map: textures.rockMap,
      roughness: 0.94,
      envMapIntensity: 0.14,
      flatShading: true,
    }),
  );
  const rockInst = new THREE.InstancedMesh(rockGeo, rockInstMat, rockCount);
  const rockColor = new THREE.Color();
  let rPlaced = 0;
  for (let attempt = 0; attempt < 900 && rPlaced < rockCount; attempt++) {
    const rx = trackCenterX + (rand() - 0.5) * 560;
    const rz = trackCenterZ + (rand() - 0.5) * 560;
    const { dist } = nearestTrackInfo(rx, rz);
    if (dist < halfW + 5.6 || dist > 180) continue;

    const ry = terrainHeightAt(rx, rz);
    // Avoid placing boulders on ultra-steep cliff faces where one edge could protrude
    const hyX = terrainHeightAt(rx + 2, rz);
    const hyZ = terrainHeightAt(rx, rz + 2);
    if (Math.abs(hyX - ry) > 1.8 || Math.abs(hyZ - ry) > 1.8) continue;

    const sx = 0.7 + rand() * 1.9;
    const sy = 0.55 + rand() * 1.25;
    const sz = 0.7 + rand() * 1.8;
    // Sink boulder firmly into ground
    dummy.position.set(rx, ry + sy * 0.25, rz);
    dummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(rPlaced, dummy.matrix);

    const shade = 0.48 + rand() * 0.26;
    rockColor.setRGB(shade, shade * 0.9, shade * 0.85);
    rockInst.setColorAt(rPlaced, rockColor);
    rPlaced++;
  }
  rockInst.count = rPlaced;
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // ---------------------------------------------------------------------------
  // 9. Start / Finish Steel Truss Gantry, Checkered Line & Sunset Lamps
  // ---------------------------------------------------------------------------
  const startSmp = sampleTrackAt(track, 0);
  const startYaw = Math.atan2(-startSmp.tangent.x, -startSmp.tangent.z);
  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(startSmp.pos.x, startSmp.pos.y, startSmp.pos.z);
  gantryGroup.rotation.y = startYaw;

  const trussMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x2a272d,
      metalness: 0.76,
      roughness: 0.34,
    }),
  );
  const pillarGeo = reg(new THREE.BoxGeometry(0.65, 9.2, 0.65));
  for (const side of [-1, 1]) {
    const p = new THREE.Mesh(pillarGeo, trussMat);
    p.position.set(side * (halfW + 1.55), 4.4, 0);
    p.castShadow = true;
    gantryGroup.add(p);
  }
  const beam = new THREE.Mesh(reg(new THREE.BoxGeometry(halfW * 2 + 3.8, 0.55, 0.75)), trussMat);
  beam.position.set(0, 8.75, 0);
  gantryGroup.add(beam);

  const bannerGeo = reg(new THREE.BoxGeometry(halfW * 2 + 1.8, 2.35, 0.25));
  const bannerMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.finishBannerMap,
      roughness: 0.52,
      emissive: new THREE.Color(0x2a140c),
      emissiveIntensity: 0.35,
    }),
  );
  const bannerMesh = new THREE.Mesh(bannerGeo, bannerMat);
  bannerMesh.position.set(0, 7.6, 0);
  gantryGroup.add(bannerMesh);

  // Checkered start/finish painted line flush on tarmac
  const finishLineGeo = reg(new THREE.PlaneGeometry(halfW * 2 - 0.8, 3.2));
  finishLineGeo.rotateX(-Math.PI / 2);
  const finishLineMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.finishLineMap,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const finishLine = new THREE.Mesh(finishLineGeo, finishLineMat);
  finishLine.position.set(0, 0.04, 0);
  gantryGroup.add(finishLine);

  group.add(gantryGroup);

  // Warm roadside pass lamps flanking the start/finish straight
  const lampPoleGeo = reg(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6));
  const lampHeadGeo = reg(new THREE.BoxGeometry(0.65, 0.16, 0.35));
  const lampBulbMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffe0a6,
      emissive: new THREE.Color(theme.lampEmissiveHex),
      emissiveIntensity: 2.0,
      roughness: 0.2,
    }),
  );
  for (let offset = -55; offset <= 75; offset += 26) {
    if (Math.abs(offset) < 8) continue;
    const ls = sampleTrackAt(track, track.length + offset);
    const lYaw = Math.atan2(-ls.tangent.x, -ls.tangent.z);
    for (const side of [-1, 1]) {
      const lg = new THREE.Group();
      lg.position.set(
        ls.pos.x + ls.right.x * side * (halfW + 1.45),
        ls.pos.y,
        ls.pos.z + ls.right.z * side * (halfW + 1.45),
      );
      lg.rotation.y = lYaw;
      const pole = new THREE.Mesh(lampPoleGeo, trussMat);
      pole.position.y = 3.1;
      lg.add(pole);

      const arm = new THREE.Mesh(reg(new THREE.BoxGeometry(1.4, 0.12, 0.12)), trussMat);
      arm.position.set(-side * 0.65, 6.1, 0);
      lg.add(arm);

      const head = new THREE.Mesh(lampHeadGeo, lampBulbMat);
      head.position.set(-side * 1.15, 5.95, 0);
      lg.add(head);
      group.add(lg);
    }
  }

  // ---------------------------------------------------------------------------
  // 10. Corner Chevron Turn Warning Signs on Outer Apex of Sharp Curves
  // ---------------------------------------------------------------------------
  const signPostGeo = reg(new THREE.BoxGeometry(0.12, 2.2, 0.12));
  const signBoardGeo = reg(new THREE.BoxGeometry(1.9, 1.15, 0.08));
  const signMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.chevronSignMap,
      roughness: 0.45,
      emissive: new THREE.Color(0x4a2e0b),
      emissiveIntensity: 0.42,
    }),
  );

  for (let i = 0; i < n; i += 7) {
    const smp = track.samples[i];
    if (Math.abs(smp.curvature) > 0.0135) {
      // Outside edge of the turn
      const outSide = smp.curvature > 0 ? -1 : 1;
      const sg = new THREE.Group();
      sg.position.set(
        smp.pos.x + smp.right.x * outSide * (halfW + 1.55),
        smp.pos.y,
        smp.pos.z + smp.right.z * outSide * (halfW + 1.55),
      );
      const yaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
      sg.rotation.y = yaw + (outSide === -1 ? 0.18 : -0.18);

      const p = new THREE.Mesh(signPostGeo, postMat);
      p.position.y = 1.05;
      sg.add(p);

      const board = new THREE.Mesh(signBoardGeo, signMat);
      board.position.y = 2.05;
      // Flip arrow horizontally so chevron always points in turn direction
      if (smp.curvature < 0) board.rotation.y = Math.PI;
      sg.add(board);
      group.add(sg);
    }
  }

  // ---------------------------------------------------------------------------
  // 11. Unique Map Signature Landmarks (Tunnel / Ice Arches / Speed Gates / Spires)
  // ---------------------------------------------------------------------------
  if (track.mapId === 'glacier-ridge') {
    const iceArchMat = reg(
      new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd,
        emissive: new THREE.Color(0x0284c7),
        emissiveIntensity: 0.55,
        roughness: 0.14,
        metalness: 0.15,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      }),
    );
    const iceArchGeo = reg(new THREE.TorusGeometry(halfW + 1.8, 0.85, 6, 16, Math.PI));
    for (const frac of [0.16, 0.36, 0.52, 0.74]) {
      const ts = track.samples[Math.floor(n * frac) % n];
      const arch = new THREE.Mesh(iceArchGeo, iceArchMat);
      arch.position.set(ts.pos.x, ts.pos.y - 0.3, ts.pos.z);
      arch.rotation.y = Math.atan2(-ts.tangent.x, -ts.tangent.z);
      group.add(arch);
    }
  } else if (track.mapId === 'sunburst-sprint') {
    const gateMat = reg(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: new THREE.Color(0xd97706),
        emissiveIntensity: 0.75,
        roughness: 0.3,
        metalness: 0.65,
      }),
    );
    const gateGeo = reg(new THREE.TorusGeometry(halfW + 1.5, 0.48, 6, 18, Math.PI));
    for (const frac of [0.18, 0.42, 0.68]) {
      const ts = track.samples[Math.floor(n * frac) % n];
      const gate = new THREE.Mesh(gateGeo, gateMat);
      gate.position.set(ts.pos.x, ts.pos.y - 0.2, ts.pos.z);
      gate.rotation.y = Math.atan2(-ts.tangent.x, -ts.tangent.z);
      group.add(gate);
    }
  } else if (track.mapId === 'volcanic-caldera') {
    const spireGeo = reg(new THREE.ConeGeometry(2.6, 18, 5));
    const spireMat = reg(
      new THREE.MeshStandardMaterial({
        color: 0x1e1819,
        roughness: 0.92,
        metalness: 0.1,
        flatShading: true,
      }),
    );
    for (let i = 16; i < n; i += 28) {
      const ts = track.samples[i];
      if (isInsideGap(track, ts.s, -12)) continue;
      for (const side of [-1, 1]) {
        const sp = new THREE.Mesh(spireGeo, spireMat);
        sp.position.set(
          ts.pos.x + ts.right.x * side * (halfW + 6.5),
          ts.pos.y + 6.5,
          ts.pos.z + ts.right.z * side * (halfW + 6.5),
        );
        sp.rotation.z = side * -0.14;
        group.add(sp);
      }
    }
  } else if (track.mapId === 'alpenglow-pass') {
    const tunnelStartIdx = Math.floor(n * 0.44);
    const tunnelLen = 14;
    const archMat = reg(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.rockMap,
        bumpMap: textures.rockBump,
        bumpScale: 0.35,
        roughness: 0.9,
        side: THREE.DoubleSide,
      }),
    );
    const archRibGeo = reg(new THREE.TorusGeometry(halfW + 2.1, 1.35, 7, 14, Math.PI));
    for (let k = 0; k < tunnelLen; k++) {
      const ts = track.samples[(tunnelStartIdx + k) % n];
      const tYaw = Math.atan2(-ts.tangent.x, -ts.tangent.z);
      const rib = new THREE.Mesh(archRibGeo, archMat);
      rib.position.set(ts.pos.x, ts.pos.y - 0.5, ts.pos.z);
      rib.rotation.y = tYaw;
      group.add(rib);

      if (k % 3 === 0) {
        const lightBar = new THREE.Mesh(reg(new THREE.BoxGeometry(1.6, 0.18, 0.45)), lampBulbMat);
        lightBar.position.set(ts.pos.x, ts.pos.y + halfW + 0.1, ts.pos.z);
        lightBar.rotation.y = tYaw;
        group.add(lightBar);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 11b. Jump Gap Abyss Hazards (glowing lava / canyon pit + hazard beacon bars)
  // ---------------------------------------------------------------------------
  const lavaMats: THREE.MeshStandardMaterial[] = [];
  for (const gap of track.gaps) {
    const centerSmp = sampleTrackAt(track, gap.s);
    const gYaw = Math.atan2(-centerSmp.tangent.x, -centerSmp.tangent.z);
    const isLava = gap.theme === 'lava';

    // Glowing bottom pit floor
    const pitMat = reg(
      new THREE.MeshStandardMaterial({
        color: isLava ? 0xff4500 : 0x26120c,
        emissive: new THREE.Color(isLava ? 0xff3b00 : 0x451a03),
        emissiveIntensity: isLava ? 2.1 : 0.45,
        roughness: isLava ? 0.35 : 0.95,
      }),
    );
    if (isLava) lavaMats.push(pitMat);
    const pitGeo = reg(new THREE.PlaneGeometry(halfW * 2 + 24, gap.length + 14));
    pitGeo.rotateX(-Math.PI / 2);
    const pitMesh = new THREE.Mesh(pitGeo, pitMat);
    pitMesh.position.set(centerSmp.pos.x, centerSmp.pos.y - Math.min(gap.depth - 6, 18), centerSmp.pos.z);
    pitMesh.rotation.y = gYaw;
    group.add(pitMesh);

    // Bright hazard warning bars & edge beacons on both jump takeoff and landing lips
    const hazardMat = reg(
      new THREE.MeshStandardMaterial({
        color: isLava ? 0xff6b2b : 0xfbbf24,
        emissive: new THREE.Color(isLava ? 0xef4444 : 0xf59e0b),
        emissiveIntensity: 1.6,
        roughness: 0.25,
      }),
    );
    const lipBarGeo = reg(new THREE.BoxGeometry(halfW * 2 + 1.0, 0.32, 0.9));
    const beaconPoleGeo = reg(new THREE.CylinderGeometry(0.18, 0.24, 5.5, 6));
    const beaconOrbGeo = reg(new THREE.SphereGeometry(0.65, 10, 8));
    for (const edgeSign of [-1, 1]) {
      const edgeSmp = sampleTrackAt(track, gap.s + edgeSign * gap.length * 0.5);
      const eYaw = Math.atan2(-edgeSmp.tangent.x, -edgeSmp.tangent.z);
      const lipBar = new THREE.Mesh(lipBarGeo, hazardMat);
      lipBar.position.set(edgeSmp.pos.x, edgeSmp.pos.y - 0.1, edgeSmp.pos.z);
      lipBar.rotation.y = eYaw;
      group.add(lipBar);

      for (const side of [-1, 1]) {
        const bx = edgeSmp.pos.x + edgeSmp.right.x * side * (halfW + 0.85);
        const bz = edgeSmp.pos.z + edgeSmp.right.z * side * (halfW + 0.85);
        const pole = new THREE.Mesh(beaconPoleGeo, trussMat);
        pole.position.set(bx, edgeSmp.pos.y + 2.6, bz);
        group.add(pole);
        const orb = new THREE.Mesh(beaconOrbGeo, hazardMat);
        orb.position.set(bx, edgeSmp.pos.y + 5.7, bz);
        group.add(orb);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 12. Sculpted Curved Launch Ramps (single source of truth: track.ramps)
  // ---------------------------------------------------------------------------
  const rampCanvas = document.createElement('canvas');
  rampCanvas.width = 256;
  rampCanvas.height = 512;
  const rCtx = rampCanvas.getContext('2d');
  if (rCtx) {
    rCtx.fillStyle = '#2c292e';
    rCtx.fillRect(0, 0, 256, 512);
    // Steel diamond deck grooves
    rCtx.strokeStyle = 'rgba(255,255,255,0.09)';
    rCtx.lineWidth = 3;
    for (let y = 0; y < 512; y += 28) {
      rCtx.beginPath();
      rCtx.moveTo(0, y);
      rCtx.lineTo(256, y);
      rCtx.stroke();
    }
    // Bold amber chevron arrows pointing toward launch lip (top = v=1 = front)
    rCtx.strokeStyle = '#f59e0b';
    rCtx.lineWidth = 18;
    rCtx.lineJoin = 'miter';
    for (const cy of [420, 300, 180]) {
      rCtx.beginPath();
      rCtx.moveTo(46, cy + 44);
      rCtx.lineTo(128, cy - 22);
      rCtx.lineTo(210, cy + 44);
      rCtx.stroke();
    }
    // Bright launch-lip safety stripe at top edge
    for (let x = -32; x < 288; x += 48) {
      rCtx.fillStyle = '#f5b26b';
      rCtx.beginPath();
      rCtx.moveTo(x, 0);
      rCtx.lineTo(x + 26, 0);
      rCtx.lineTo(x + 12, 46);
      rCtx.lineTo(x - 14, 46);
      rCtx.closePath();
      rCtx.fill();
    }
  }
  const rampDeckTex = reg(new THREE.CanvasTexture(rampCanvas));
  rampDeckTex.colorSpace = THREE.SRGBColorSpace;
  rampDeckTex.anisotropy = 4;

  const rampDeckMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rampDeckTex,
      roughness: 0.56,
      metalness: 0.42,
      emissive: new THREE.Color(0x3a1d06),
      emissiveIntensity: 0.55,
    }),
  );
  const rampSideMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x3b3538,
      metalness: 0.68,
      roughness: 0.45,
    }),
  );
  const rampRailMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: new THREE.Color(0xf97316),
      emissiveIntensity: 1.55,
      roughness: 0.25,
    }),
  );

  for (const ramp of track.ramps) {
    const smp = sampleTrackAt(track, ramp.s);
    const rYaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
    const rg = new THREE.Group();
    const baseY = smp.pos.y - ramp.lateral * Math.sin(smp.bankAngle);
    rg.position.set(
      smp.pos.x + smp.right.x * ramp.lateral,
      baseY,
      smp.pos.z + smp.right.z * ramp.lateral,
    );
    rg.rotation.set(Math.asin(Math.max(-0.4, Math.min(0.4, smp.tangent.y))), rYaw, -smp.bankAngle, 'YXZ');

    // Extrude smooth curved kicker profile matching physics height curve: height * progress^1.35
    const segs = 12;
    const shape = new THREE.Shape();
    shape.moveTo(-ramp.length * 0.5, 0);
    for (let k = 0; k <= segs; k++) {
      const p = k / segs;
      const lx = -ramp.length * 0.5 + p * ramp.length;
      const ly = ramp.height * Math.pow(p, 1.35);
      shape.lineTo(lx, ly);
    }
    shape.lineTo(ramp.length * 0.5, 0);
    shape.closePath();

    const bodyGeo = reg(new THREE.ExtrudeGeometry(shape, { depth: ramp.width, bevelEnabled: false }));
    // Extrude runs along +Z; rotate so width spans X and length spans -Z (forward)
    bodyGeo.translate(0, 0, -ramp.width * 0.5);
    bodyGeo.rotateY(Math.PI / 2);
    const bodyMesh = new THREE.Mesh(bodyGeo, rampSideMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    rg.add(bodyMesh);

    // Top textured launch surface ribbon
    const deckVerts: number[] = [];
    const deckUvs: number[] = [];
    const deckIdx: number[] = [];
    const hw = ramp.width * 0.49;
    for (let k = 0; k <= segs; k++) {
      const p = k / segs;
      const lz = ramp.length * 0.5 - p * ramp.length; // +len/2 (entry) -> -len/2 (lip)
      const ly = ramp.height * Math.pow(p, 1.35) + 0.025;
      deckVerts.push(-hw, ly, lz, hw, ly, lz);
      deckUvs.push(0, p, 1, p);
      if (k < segs) {
        const a = k * 2;
        deckIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const deckGeo = reg(new THREE.BufferGeometry());
    deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckVerts, 3));
    deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUvs, 2));
    deckGeo.setIndex(deckIdx);
    deckGeo.computeVertexNormals();
    rg.add(new THREE.Mesh(deckGeo, rampDeckMat));

    // Glowing amber edge guide strips along left/right ramp borders
    const railGeo = reg(new THREE.BoxGeometry(0.14, 0.14, 1.0));
    for (const side of [-1, 1]) {
      for (let k = 0; k < segs; k += 2) {
        const p0 = k / segs;
        const p1 = (k + 1) / segs;
        const pm = (p0 + p1) * 0.5;
        const y0 = ramp.height * Math.pow(p0, 1.35);
        const y1 = ramp.height * Math.pow(p1, 1.35);
        const dz = ramp.length / segs;
        const slopeAng = Math.atan2(y1 - y0, dz);
        const marker = new THREE.Mesh(railGeo, rampRailMat);
        marker.position.set(
          side * (ramp.width * 0.5 + 0.02),
          (y0 + y1) * 0.5 + 0.11,
          ramp.length * 0.5 - pm * ramp.length,
        );
        marker.rotation.x = slopeAng;
        rg.add(marker);
      }
    }

    group.add(rg);
  }

  // ---------------------------------------------------------------------------
  // 13. Animated Glowing Nitro Boost Pads (single source of truth: track.nitroPads)
  // ---------------------------------------------------------------------------
  const padCanvas = document.createElement('canvas');
  padCanvas.width = 256;
  padCanvas.height = 512;
  const pCtx = padCanvas.getContext('2d');
  if (pCtx) {
    pCtx.fillStyle = '#081b2a';
    pCtx.fillRect(0, 0, 256, 512);
    // Glowing electric cyan chevrons
    for (let i = 0; i < 4; i++) {
      const cy = 78 + i * 124;
      pCtx.strokeStyle = i % 2 === 0 ? '#38bdf8' : '#7dd3fc';
      pCtx.lineWidth = 22;
      pCtx.lineCap = 'round';
      pCtx.lineJoin = 'round';
      pCtx.beginPath();
      pCtx.moveTo(42, cy + 36);
      pCtx.lineTo(128, cy - 28);
      pCtx.lineTo(214, cy + 36);
      pCtx.stroke();
    }
    // Outer bright edge rails
    pCtx.fillStyle = '#38bdf8';
    pCtx.fillRect(0, 0, 14, 512);
    pCtx.fillRect(242, 0, 14, 512);
  }
  const nitroPadTex = reg(new THREE.CanvasTexture(padCanvas));
  nitroPadTex.colorSpace = THREE.SRGBColorSpace;
  nitroPadTex.wrapS = THREE.ClampToEdgeWrapping;
  nitroPadTex.wrapT = THREE.RepeatWrapping;
  nitroPadTex.anisotropy = 4;

  const nitroPadMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: nitroPadTex,
      emissive: new THREE.Color(theme.padEmissiveHex),
      emissiveMap: nitroPadTex,
      emissiveIntensity: 1.9,
      roughness: 0.25,
      metalness: 0.4,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const nitroFrameMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.72,
      roughness: 0.35,
    }),
  );

  for (const pad of track.nitroPads) {
    const smp = sampleTrackAt(track, pad.s);
    const pYaw = Math.atan2(-smp.tangent.x, -smp.tangent.z);
    const pg = new THREE.Group();
    const baseY = smp.pos.y - pad.lateral * Math.sin(smp.bankAngle);
    pg.position.set(
      smp.pos.x + smp.right.x * pad.lateral,
      baseY + 0.045,
      smp.pos.z + smp.right.z * pad.lateral,
    );
    pg.rotation.set(Math.asin(Math.max(-0.4, Math.min(0.4, smp.tangent.y))), pYaw, -smp.bankAngle, 'YXZ');

    const padGeo = reg(new THREE.PlaneGeometry(pad.width, pad.length));
    padGeo.rotateX(-Math.PI / 2);
    pg.add(new THREE.Mesh(padGeo, nitroPadMat));

    const sideFrameGeo = reg(new THREE.BoxGeometry(0.18, 0.09, pad.length + 0.2));
    for (const side of [-1, 1]) {
      const f = new THREE.Mesh(sideFrameGeo, nitroFrameMat);
      f.position.set(side * (pad.width * 0.5 + 0.09), 0.01, 0);
      pg.add(f);
    }

    group.add(pg);
  }

  return {
    group,
    update(time: number) {
      // Animate forward-scrolling electric cyan chevrons on nitro boost pads
      nitroPadTex.offset.y = -(time * 1.45) % 1;
      nitroPadMat.emissiveIntensity = 1.65 + Math.sin(time * 5.2) * 0.35;
      for (const lm of lavaMats) {
        lm.emissiveIntensity = 1.85 + Math.sin(time * 3.4) * 0.45;
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

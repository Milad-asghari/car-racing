import * as THREE from 'three';
import { CarLivery } from './types';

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

/**
 * High-craft composite procedural GT sports coupe (25+ parts across primary,
 * secondary, and accent silhouette scales).
 * Local coordinate convention: forward is -Z, up is +Y, right is +X.
 * Ground contact is at y = 0.
 */
export function createCarModel(
  livery: CarLivery,
  contactShadowMap: THREE.Texture,
  isPlayer: boolean,
): CarMeshRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  // Materials — rich PBR contrast between deep glossy clearcoat paint, matte carbon trim, rubber, alloys, and glass
  const paintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: livery.bodyColor,
      metalness: 0.56,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 0.9,
    }),
  );

  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: livery.accentColor,
      metalness: 0.28,
      roughness: 0.52,
      envMapIntensity: 0.45,
    }),
  );

  const carbonMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x151418,
      metalness: 0.35,
      roughness: 0.44,
      envMapIntensity: 0.4,
    }),
  );

  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b0e14,
      metalness: 0.12,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.25,
    }),
  );

  const rubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x121114,
      metalness: 0.02,
      roughness: 0.92,
      envMapIntensity: 0.2,
    }),
  );

  const alloyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc8ccd2,
      metalness: 0.9,
      roughness: 0.22,
      envMapIntensity: 1.1,
    }),
  );

  const rotorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6f737b,
      metalness: 0.82,
      roughness: 0.38,
    }),
  );

  const caliperMat = track(
    new THREE.MeshStandardMaterial({
      color: livery.caliperColor,
      metalness: 0.35,
      roughness: 0.3,
    }),
  );

  const exhaustMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb7bcc4,
      metalness: 0.94,
      roughness: 0.22,
    }),
  );

  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff6e0,
      emissive: new THREE.Color(0xffe7b8),
      emissiveIntensity: isPlayer ? 2.8 : 2.0,
      roughness: 0.12,
    }),
  );

  const tailLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x520808,
      emissive: new THREE.Color(0xff1a1a),
      emissiveIntensity: 1.35,
      roughness: 0.18,
    }),
  );

  const brakeMaterials = [tailLightMat];

  // 1. Primary sculpted GT body shell (extruded side profile along Z, centered on X)
  // Shape lies in (z, y) before rotating so shape X -> -Z (front)
  const sideProfile = new THREE.Shape();
  sideProfile.moveTo(-2.12, 0.24); // front splitter lip
  sideProfile.lineTo(-2.18, 0.44); // aggressive nose
  sideProfile.lineTo(-1.92, 0.62); // front bumper brow
  sideProfile.quadraticCurveTo(-1.35, 0.78, -0.78, 0.80); // sleek sloped hood
  sideProfile.lineTo(-0.18, 1.21); // raked windshield base to roof
  sideProfile.quadraticCurveTo(0.45, 1.30, 1.15, 1.16); // fastback roof arch
  sideProfile.lineTo(1.75, 0.88); // rear hatch slope
  sideProfile.lineTo(2.12, 0.82); // rear ducktail lip
  sideProfile.lineTo(2.18, 0.50); // rear fascia
  sideProfile.lineTo(2.05, 0.24); // rear diffuser bottom
  sideProfile.lineTo(-2.12, 0.24);

  const bodyGeo = track(
    new THREE.ExtrudeGeometry(sideProfile, {
      depth: 1.76,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.08,
      bevelSegments: 3,
      curveSegments: 10,
    }),
  );
  bodyGeo.translate(0, 0, -0.88);
  bodyGeo.rotateY(-Math.PI / 2); // now shape X maps to +Z? wait: rotating (x,y,0) by -PI/2 around Y maps +X to +Z, -X to -Z! Perfect (-2.18 is front -Z!).

  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);

  // 2. Sculpted cabin greenhouse glass overlay (inset dark reflective canopy)
  const glassProfile = new THREE.Shape();
  glassProfile.moveTo(-0.68, 0.83);
  glassProfile.lineTo(-0.14, 1.19);
  glassProfile.quadraticCurveTo(0.46, 1.27, 1.06, 1.14);
  glassProfile.lineTo(1.58, 0.90);
  glassProfile.lineTo(-0.68, 0.83);
  const glassGeo = track(
    new THREE.ExtrudeGeometry(glassProfile, {
      depth: 1.56,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 2,
    }),
  );
  glassGeo.translate(0, 0, -0.78);
  glassGeo.rotateY(-Math.PI / 2);
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  glassMesh.position.y = 0.025;
  bodyGroup.add(glassMesh);

  // Roof paint strip capping the glass greenhouse for authentic A/C-pillar framing
  const roofCapGeo = track(new THREE.BoxGeometry(1.36, 0.075, 1.05));
  const roofCap = new THREE.Mesh(roofCapGeo, paintMat);
  roofCap.position.set(0, 1.27, 0.32);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  // Racing hood & roof stripe accent
  const stripeGeo = track(new THREE.BoxGeometry(0.24, 0.02, 1.25));
  const hoodStripe = new THREE.Mesh(stripeGeo, accentMat);
  hoodStripe.position.set(0, 0.77, -1.36);
  hoodStripe.rotation.x = 0.14;
  bodyGroup.add(hoodStripe);

  // 3. Carbon-fiber front splitter & radiator intake grille
  const splitterGeo = track(new THREE.BoxGeometry(2.04, 0.05, 0.42));
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, 0.21, -2.06);
  bodyGroup.add(splitter);

  const grilleGeo = track(new THREE.BoxGeometry(1.42, 0.24, 0.08));
  const grille = new THREE.Mesh(grilleGeo, carbonMat);
  grille.position.set(0, 0.38, -2.23);
  bodyGroup.add(grille);

  // Side skirts along lower sill
  const skirtGeo = track(new THREE.BoxGeometry(0.12, 0.08, 2.32));
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(side * 1.01, 0.23, 0.02);
    bodyGroup.add(skirt);
  }

  // 4. Muscular rear fender haunches & front wheel arches
  const archGeo = track(new THREE.BoxGeometry(0.16, 0.36, 0.94));
  const wheelPositions: Array<[number, number, number, boolean]> = [
    [-0.95, 0.34, -1.36, true], // FL
    [0.95, 0.34, -1.36, true],  // FR
    [-0.97, 0.35, 1.32, false], // RL
    [0.97, 0.35, 1.32, false],  // RR
  ];
  for (const [wx, , wz] of wheelPositions) {
    const flare = new THREE.Mesh(archGeo, paintMat);
    flare.position.set(wx * 1.03, 0.56, wz);
    flare.castShadow = true;
    bodyGroup.add(flare);
  }

  // 5. Rear GT Wing Spoiler + Twin CNC Uprights
  const wingBladeGeo = track(new THREE.BoxGeometry(2.06, 0.045, 0.30));
  const wingBlade = new THREE.Mesh(wingBladeGeo, carbonMat);
  wingBlade.position.set(0, 1.18, 2.02);
  wingBlade.rotation.x = 0.14;
  wingBlade.castShadow = true;
  bodyGroup.add(wingBlade);

  const endPlateGeo = track(new THREE.BoxGeometry(0.035, 0.16, 0.36));
  const uprightGeo = track(new THREE.BoxGeometry(0.045, 0.34, 0.22));
  for (const side of [-1, 1]) {
    const ep = new THREE.Mesh(endPlateGeo, paintMat);
    ep.position.set(side * 1.03, 1.17, 2.02);
    bodyGroup.add(ep);

    const up = new THREE.Mesh(uprightGeo, carbonMat);
    up.position.set(side * 0.52, 0.99, 1.98);
    up.rotation.x = -0.18;
    bodyGroup.add(up);
  }

  // 6. Rear Diffuser + Twin Titanium Exhaust Tips
  const diffuserGeo = track(new THREE.BoxGeometry(1.68, 0.20, 0.26));
  const diffuser = new THREE.Mesh(diffuserGeo, carbonMat);
  diffuser.position.set(0, 0.30, 2.13);
  bodyGroup.add(diffuser);

  const finGeo = track(new THREE.BoxGeometry(0.03, 0.18, 0.24));
  for (const fx of [-0.52, -0.22, 0.22, 0.52]) {
    const fin = new THREE.Mesh(finGeo, carbonMat);
    fin.position.set(fx, 0.28, 2.20);
    bodyGroup.add(fin);
  }

  const pipeGeo = track(new THREE.CylinderGeometry(0.058, 0.064, 0.22, 12));
  pipeGeo.rotateX(Math.PI / 2);
  const exhaustFlames: THREE.Mesh[] = [];
  const flameGeo = track(new THREE.ConeGeometry(0.065, 0.65, 10));
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x60d8ff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  for (const ex of [-0.38, 0.38]) {
    const pipe = new THREE.Mesh(pipeGeo, exhaustMat);
    pipe.position.set(ex, 0.31, 2.24);
    bodyGroup.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ex, 0.31, 2.60);
    flame.visible = false;
    bodyGroup.add(flame);
    exhaustFlames.push(flame);
  }

  // 7. Side Wing Mirrors
  const mirrorStemGeo = track(new THREE.BoxGeometry(0.18, 0.035, 0.08));
  const mirrorCapGeo = track(new THREE.BoxGeometry(0.17, 0.09, 0.12));
  for (const side of [-1, 1]) {
    const stem = new THREE.Mesh(mirrorStemGeo, carbonMat);
    stem.position.set(side * 0.94, 0.87, -0.45);
    bodyGroup.add(stem);

    const cap = new THREE.Mesh(mirrorCapGeo, paintMat);
    cap.position.set(side * 1.03, 0.90, -0.45);
    bodyGroup.add(cap);
  }

  // 8. LED Headlights & subtle ground-level light pools flush ahead of the front bumper (zero ghost cones!)
  const hlGeo = track(new THREE.BoxGeometry(0.38, 0.09, 0.08));
  const poolGeo = track(new THREE.PlaneGeometry(1.85, 8.5));
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = track(
    new THREE.MeshBasicMaterial({
      map: contactShadowMap,
      color: 0xffe4ad,
      transparent: true,
      opacity: isPlayer ? 0.16 : 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const headlightBeams: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(side * 0.68, 0.56, -2.26);
    hl.rotation.y = side * -0.18;
    bodyGroup.add(hl);

    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.position.set(side * 0.72, 0.06, -6.5);
    root.add(pool);
    headlightBeams.push(pool);
  }

  // 9. Recessed dark rear lightbar bezel + crisp LED brake taillight strip + license plate recess
  const rearBezel = new THREE.Mesh(track(new THREE.BoxGeometry(1.78, 0.16, 0.08)), carbonMat);
  rearBezel.position.set(0, 0.67, 2.27);
  bodyGroup.add(rearBezel);

  const tailBarGeo = track(new THREE.BoxGeometry(1.68, 0.055, 0.06));
  const tailBar = new THREE.Mesh(tailBarGeo, tailLightMat);
  tailBar.position.set(0, 0.67, 2.31);
  bodyGroup.add(tailBar);

  const tailCornerGeo = track(new THREE.BoxGeometry(0.36, 0.105, 0.07));
  for (const side of [-1, 1]) {
    const tc = new THREE.Mesh(tailCornerGeo, tailLightMat);
    tc.position.set(side * 0.68, 0.68, 2.31);
    bodyGroup.add(tc);
  }

  const plateRecess = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.14, 0.05)), accentMat);
  plateRecess.position.set(0, 0.50, 2.26);
  bodyGroup.add(plateRecess);

  const plateMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe9e1d4,
      roughness: 0.45,
      metalness: 0.15,
    }),
  );
  const plateMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.11, 0.03)), plateMat);
  plateMesh.position.set(0, 0.50, 2.285);
  bodyGroup.add(plateMesh);

  // Rear window dark louvered deck so the rear silhouette looks unmistakably like an exotic GT coupe
  const rearWindow = new THREE.Mesh(track(new THREE.BoxGeometry(1.42, 0.03, 0.72)), glassMat);
  rearWindow.position.set(0, 1.07, 1.32);
  rearWindow.rotation.x = 0.44;
  bodyGroup.add(rearWindow);

  // 10. Four articulated Wheel Assemblies (Tire + 5-spoke Alloy + Brake Disc + Caliper)
  const tireGeo = track(new THREE.CylinderGeometry(0.34, 0.34, 0.27, 20));
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = track(new THREE.CylinderGeometry(0.24, 0.24, 0.28, 16));
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = track(new THREE.BoxGeometry(0.285, 0.045, 0.44));
  const rotorGeo = track(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 14));
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = track(new THREE.BoxGeometry(0.11, 0.15, 0.11));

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

    const rim = new THREE.Mesh(rimGeo, carbonMat);
    spinGroup.add(rim);

    // 5 metallic alloy spokes arranged radially
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(spokeGeo, alloyMat);
      spoke.rotation.x = (s * Math.PI) / 3;
      spinGroup.add(spoke);
    }

    // Center hub cap
    const hub = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.065, 0.065, 0.30, 10)).rotateZ(Math.PI / 2),
      alloyMat,
    );
    spinGroup.add(hub);

    // Static brake disc + painted caliper on the steer pivot
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.x = wx < 0 ? 0.06 : -0.06;
    steerPivot.add(rotor);

    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(wx < 0 ? 0.04 : -0.04, 0.08, 0.12);
    steerPivot.add(caliper);

    if (isFront) wheelPivots.push(steerPivot);
    wheelMeshes.push(spinGroup);
  }

  // 11. Grounded soft radial contact shadow plane directly beneath the car
  const shadowPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.8, 5.1)),
    track(
      new THREE.MeshBasicMaterial({
        map: contactShadowMap,
        transparent: true,
        opacity: 0.72,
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

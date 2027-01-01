import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AI_LIVERIES,
  CAR_LIVERIES,
  CAR_MODELS,
  CameraMode,
  CarLivery,
  CarModelSpec,
  ControlInput,
  GamePhase,
  HudSnapshot,
  MapId,
  MinimapDot,
  PlayerTelemetrySample,
  RaceFinishSummary,
  RaceMode,
  RaceStandingsEntry,
  RemoteRacerState,
  TRACK_MAPS,
  getMapById,
} from './types';
import { TrackData, buildTrackData, sampleTrackAt } from './track';
import {
  CarState,
  computeAiInput,
  createCarAtGrid,
  resolveCarCollisions,
  sortStandings,
  stepCarPhysics,
} from './physics';
import { computeAiDifficultyTuning } from './progression';
import { createProceduralTextures } from './textures';
import { createSunsetSky } from './sky';
import { CarMeshRig, createCarModel } from './carModel';
import { buildMountainWorld } from './worldBuilder';
import { RaceAudioEngine } from './audio';

const BEST_TIME_KEY = 'alpenglow_pass_best_time_v1';
const AI_NAMES = ['V. Lindqvist', 'K. Tanaka', 'M. Moretti'];

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

export type TitlePreviewMode = 'car' | 'map';

export interface RaceEngineController {
  startRace: (skipCountdown?: boolean, modeOverride?: RaceMode) => void;
  togglePause: () => void;
  resumeRace: () => void;
  restartRace: () => void;
  returnToTitle: () => void;
  setLivery: (livery: CarLivery) => void;
  setCarModel: (model: CarModelSpec) => void;
  setMap: (mapId: MapId) => void;
  setTitlePreviewMode: (mode: TitlePreviewMode) => void;
  setDifficulty: (level: number, winsAtLevel: number) => void;
  setRaceMode: (mode: RaceMode) => void;
  setRemoteRacers: (racers: RemoteRacerState[]) => void;
  setTelemetryCallback: (cb: ((sample: PlayerTelemetrySample) => void) | null) => void;
  cycleCamera: () => void;
  toggleMute: () => void;
  setTouchInput: (patch: Partial<ControlInput>) => void;
  getTrackMinimapPath: () => { path: string; viewBox: string; project: (x: number, z: number) => { x: number; y: number } };
  dispose: () => void;
}

export function createRaceEngine(
  container: HTMLElement,
  initialLivery: CarLivery,
  onHudUpdate: (snapshot: HudSnapshot) => void,
  autoStart: boolean,
  initialModel: CarModelSpec = CAR_MODELS[0],
  initialMapId: MapId = TRACK_MAPS[0].id,
): RaceEngineController {
  const isSoftwareGl = detectSoftwareGl();

  // Core Three.js renderer setup (ACES Filmic + SRGB + safe software-GL path)
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.setAttribute('data-testid', 'race-canvas');
  container.appendChild(renderer.domElement);

  // Active map & lighting setup
  let activeMapId: MapId = initialMapId;
  let activeMapSpec = getMapById(activeMapId);
  let raceMode: RaceMode = 'solo';
  let difficultyLevel = 1;
  let winsAtDifficulty = 0;
  let fallingHazardBanner: string | null = null;
  let fallRestartTimer = 0;
  let titlePreviewMode: TitlePreviewMode = 'car';
  let demoTrackS = 0;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(activeMapSpec.theme.fogHex, activeMapSpec.theme.fogDensity);
  scene.background = new THREE.Color(activeMapSpec.theme.fogHex);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(
    60,
    (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
    0.25,
    1800,
  );

  // Build Sky, Textures, Track, World
  const sky = createSunsetSky(activeMapSpec.theme);
  scene.add(sky.mesh);

  const textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());
  let track: TrackData = buildTrackData(480, activeMapId);
  let world = buildMountainWorld(track, textures, sky.sunDirection, activeMapSpec.theme);
  scene.add(world.group);

  // Balanced 3-point lighting rig
  const sunLight = new THREE.DirectionalLight(activeMapSpec.theme.sunLightHex, activeMapSpec.theme.sunLightIntensity);
  sunLight.position.copy(sky.sunDirection).multiplyScalar(180);
  sunLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 280;
    const d = 52;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.03;
  }
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(
    activeMapSpec.theme.hemiSkyHex,
    activeMapSpec.theme.hemiGroundHex,
    activeMapSpec.theme.hemiIntensity,
  );
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(activeMapSpec.theme.rimHex, 0.56);
  rimLight.position.set(80, 45, 110);
  scene.add(rimLight);

  // Dark Studio Showroom (active on title screen when previewing a car — dark by default!)
  const SHOWROOM_BG = 0x050508;
  const showroomGroup = new THREE.Group();
  showroomGroup.visible = false;
  scene.add(showroomGroup);

  const srFloorGeo = new THREE.CircleGeometry(28, 48);
  const srFloorMat = new THREE.MeshStandardMaterial({
    color: 0x050508,
    roughness: 0.28,
    metalness: 0.68,
  });
  const srFloor = new THREE.Mesh(srFloorGeo, srFloorMat);
  srFloor.rotation.x = -Math.PI / 2;
  srFloor.position.y = -0.02;
  srFloor.receiveShadow = true;
  showroomGroup.add(srFloor);

  const srPadGeo = new THREE.CylinderGeometry(4.1, 4.45, 0.14, 48);
  const srPadMat = new THREE.MeshStandardMaterial({
    color: 0x0c0c12,
    roughness: 0.22,
    metalness: 0.78,
  });
  const srPad = new THREE.Mesh(srPadGeo, srPadMat);
  srPad.position.y = 0.07;
  srPad.receiveShadow = true;
  showroomGroup.add(srPad);

  const srRingGeo = new THREE.RingGeometry(4.02, 4.12, 64);
  const srRingMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  const srRing = new THREE.Mesh(srRingGeo, srRingMat);
  srRing.rotation.x = -Math.PI / 2;
  srRing.position.y = 0.145;
  showroomGroup.add(srRing);

  const srOuterRingGeo = new THREE.RingGeometry(4.82, 4.88, 64);
  const srOuterRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  const srOuterRing = new THREE.Mesh(srOuterRingGeo, srOuterRingMat);
  srOuterRing.rotation.x = -Math.PI / 2;
  srOuterRing.position.y = 0.01;
  showroomGroup.add(srOuterRing);

  const srTurntable = new THREE.Group();
  srTurntable.position.y = 0.14;
  showroomGroup.add(srTurntable);

  // Crisp luxury dark-studio key & rim lighting so car clearcoat pops against obsidian dark floor
  const srKeyLight = new THREE.DirectionalLight(0xfff1d6, 3.25);
  srKeyLight.position.set(6, 8, 9);
  showroomGroup.add(srKeyLight);

  const srCoolRim = new THREE.DirectionalLight(0x38bdf8, 2.25);
  srCoolRim.position.set(-7, 4.5, -5);
  showroomGroup.add(srCoolRim);

  const srWarmRim = new THREE.DirectionalLight(0xf59e0b, 1.55);
  srWarmRim.position.set(8, 3.5, -5);
  showroomGroup.add(srWarmRim);

  const srHemi = new THREE.HemisphereLight(0x28354a, 0x040407, 0.65);
  showroomGroup.add(srHemi);

  let showroomCarRig: CarMeshRig | null = null;

  // Audio synthesizer
  const audio = new RaceAudioEngine();

  // Build Cars & Rigs (multi-class grid with varied models!)
  let selectedLivery: CarLivery = initialLivery;
  let selectedModel: CarModelSpec = initialModel;
  const aiModels: CarModelSpec[] = [CAR_MODELS[2], CAR_MODELS[0], CAR_MODELS[1]];
  let cars: CarState[] = [];
  const carRigs: CarMeshRig[] = [];

  // Remote multiplayer friend rigs (real players synced via Firestore)
  interface RemoteRigEntry {
    rig: CarMeshRig;
    modelId: string;
    liveryId: string;
    state: RemoteRacerState;
    displayX: number;
    displayY: number;
    displayZ: number;
    displayYaw: number;
    wheelSpin: number;
  }
  const remoteEntries = new Map<string, RemoteRigEntry>();
  let telemetryCallback: ((sample: PlayerTelemetrySample) => void) | null = null;
  let lastTelemetryEmit = 0;

  function rebuildShowroomCar(): void {
    if (showroomCarRig) {
      srTurntable.remove(showroomCarRig.root);
      showroomCarRig.dispose();
    }
    showroomCarRig = createCarModel(selectedLivery, textures.contactShadowMap, false, selectedModel.id);
    showroomCarRig.root.position.set(0, 0, 0);
    // Keep turntable crisp without faint additive light-pool rectangles on the dark pad
    for (const beam of showroomCarRig.headlightBeams) {
      beam.visible = false;
    }
    srTurntable.add(showroomCarRig.root);
  }

  function applySceneMode(): void {
    const inDarkShowroom = phase === 'title' && titlePreviewMode === 'car';
    showroomGroup.visible = inDarkShowroom;
    world.group.visible = !inDarkShowroom;
    sky.mesh.visible = !inDarkShowroom;
    particlePoints.visible = !inDarkShowroom;
    sunLight.visible = !inDarkShowroom;
    hemiLight.visible = !inDarkShowroom;
    rimLight.visible = !inDarkShowroom;

    for (let i = 0; i < carRigs.length; i++) {
      if (inDarkShowroom) {
        carRigs[i].root.visible = false;
      } else if (phase === 'title' && titlePreviewMode === 'map') {
        carRigs[i].root.visible = false;
      } else {
        carRigs[i].root.visible = i === 0 || raceMode !== 'versus' || remoteEntries.size === 0;
      }
    }

    if (inDarkShowroom) {
      (scene.background as THREE.Color).setHex(SHOWROOM_BG);
      (scene.fog as THREE.FogExp2).color.setHex(SHOWROOM_BG);
      (scene.fog as THREE.FogExp2).density = 0.036;
      scene.environmentIntensity = 0.72;
      if (!showroomCarRig) rebuildShowroomCar();
    } else {
      (scene.background as THREE.Color).setHex(activeMapSpec.theme.fogHex);
      (scene.fog as THREE.FogExp2).color.setHex(activeMapSpec.theme.fogHex);
      (scene.fog as THREE.FogExp2).density = activeMapSpec.theme.fogDensity;
      scene.environmentIntensity = 0.45;
    }
  }

  function rebuildPlayerRig(): void {
    const oldRig = carRigs[0];
    if (oldRig) {
      scene.remove(oldRig.root);
      oldRig.dispose();
    }
    const nextRig = createCarModel(selectedLivery, textures.contactShadowMap, true, selectedModel.id);
    scene.add(nextRig.root);
    carRigs[0] = nextRig;
    if (cars[0]) {
      cars[0].modelId = selectedModel.id;
      cars[0].topSpeedMs = selectedModel.topSpeedMs;
      cars[0].nitroTopSpeedMs = selectedModel.nitroTopSpeedMs;
      cars[0].accelMult = selectedModel.accelMult;
      cars[0].handlingMult = selectedModel.handlingMult;
      cars[0].nitroPower = selectedModel.nitroPower;
    }
    rebuildShowroomCar();
    applySceneMode();
    syncCarMeshes();
  }

  function initGrid(): void {
    // Clear existing rigs if any
    if (carRigs.length === 0) {
      for (let i = 0; i < 4; i++) {
        const livery = i === 0 ? selectedLivery : AI_LIVERIES[i - 1];
        const model = i === 0 ? selectedModel : aiModels[i - 1];
        const rig = createCarModel(livery, textures.contactShadowMap, i === 0, model.id);
        scene.add(rig.root);
        carRigs.push(rig);
      }
    }
    const tuning = computeAiDifficultyTuning(difficultyLevel, winsAtDifficulty);
    cars = [
      createCarAtGrid(track, 'player', 'You', true, selectedLivery.hex, 0, 1.0, selectedModel),
      createCarAtGrid(track, 'ai-1', AI_NAMES[0], false, AI_LIVERIES[0].hex, 1, tuning.aiSkillMult, aiModels[0]),
      createCarAtGrid(track, 'ai-2', AI_NAMES[1], false, AI_LIVERIES[1].hex, 2, tuning.aiSkillMult * 0.97, aiModels[1]),
      createCarAtGrid(track, 'ai-3', AI_NAMES[2], false, AI_LIVERIES[2].hex, 3, tuning.aiSkillMult * 0.94, aiModels[2]),
    ];
    carRigs[0].setLivery(selectedLivery);
    syncCarMeshes();
  }

  // Zero-GC Pooled Particle System (smoke, sparks, sunset dust motes)
  const MAX_PARTICLES = 180;
  const particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
    active: false,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    size: 1,
    r: 1,
    g: 1,
    b: 1,
  }));
  let particleCursor = 0;

  const partGeo = new THREE.BufferGeometry();
  const partPositions = new Float32Array(MAX_PARTICLES * 3);
  const partColors = new Float32Array(MAX_PARTICLES * 3);
  partGeo.setAttribute('position', new THREE.BufferAttribute(partPositions, 3));
  partGeo.setAttribute('color', new THREE.BufferAttribute(partColors, 3));

  const partMat = new THREE.PointsMaterial({
    size: 1.6,
    map: textures.particleGlowMap,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    sizeAttenuation: true,
    blending: THREE.NormalBlending,
  });
  const particlePoints = new THREE.Points(partGeo, partMat);
  particlePoints.frustumCulled = false;
  scene.add(particlePoints);

  function emitParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const p = particles[particleCursor];
    particleCursor = (particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.r = r;
    p.g = g;
    p.b = b;
  }

  function updateParticles(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) {
        partPositions[i * 3 + 1] = -999;
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        partPositions[i * 3 + 1] = -999;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy += 0.35 * dt;
      p.vx *= Math.exp(-1.5 * dt);
      p.vz *= Math.exp(-1.5 * dt);
      const fade = p.life / p.maxLife;
      partPositions[i * 3] = p.x;
      partPositions[i * 3 + 1] = p.y;
      partPositions[i * 3 + 2] = p.z;
      partColors[i * 3] = p.r * fade;
      partColors[i * 3 + 1] = p.g * fade;
      partColors[i * 3 + 2] = p.b * fade;
    }
    partGeo.attributes.position.needsUpdate = true;
    partGeo.attributes.color.needsUpdate = true;
  }

  // Minimap pre-projection helper (recomputed whenever map switches!)
  const mapPad = 24;
  const mapW = 160;
  const mapH = 128;
  let mapScale = 1;
  let mapOffsetX = 0;
  let mapOffsetY = 0;
  let minimapPath = '';

  function rebuildMinimap(): void {
    const spanX = Math.max(1, track.bounds.maxX - track.bounds.minX);
    const spanZ = Math.max(1, track.bounds.maxZ - track.bounds.minZ);
    mapScale = Math.min((mapW - mapPad * 2) / spanX, (mapH - mapPad * 2) / spanZ);
    mapOffsetX = (mapW - spanX * mapScale) * 0.5 - track.bounds.minX * mapScale;
    mapOffsetY = (mapH - spanZ * mapScale) * 0.5 - track.bounds.minZ * mapScale;
    let pStr = '';
    for (let i = 0; i <= track.samples.length; i += 4) {
      const p = track.samples[i % track.samples.length].pos;
      const mx = p.x * mapScale + mapOffsetX;
      const my = p.z * mapScale + mapOffsetY;
      pStr += (i === 0 ? 'M' : 'L') + `${mx.toFixed(1)},${my.toFixed(1)} `;
    }
    minimapPath = pStr + 'Z';
  }
  rebuildMinimap();

  function projectToMinimap(wx: number, wz: number): { x: number; y: number } {
    return {
      x: wx * mapScale + mapOffsetX,
      y: wz * mapScale + mapOffsetY,
    };
  }

  function loadBestRecord(mapId: MapId): number | null {
    try {
      const saved = window.localStorage.getItem(`${BEST_TIME_KEY}_${mapId}`);
      if (saved) return Number(saved) || null;
      if (mapId === 'alpenglow-pass') {
        const legacy = window.localStorage.getItem(BEST_TIME_KEY);
        if (legacy) return Number(legacy) || null;
      }
    } catch {
      return null;
    }
    return null;
  }

  function saveBestRecord(mapId: MapId, timeSec: number): void {
    try {
      window.localStorage.setItem(`${BEST_TIME_KEY}_${mapId}`, String(timeSec));
    } catch {
      // ignore storage errors
    }
  }

  // Game state & timing
  let phase: GamePhase = autoStart ? 'playing' : 'title';
  let cameraMode: CameraMode = 'chase';
  let raceTime = 0;
  let countdownTimer = autoStart ? 0 : 3.0;
  let lastBeepStep = 4;
  let worldTime = 0;
  let trauma = 0;
  let lastHudEmit = 0;
  let airCount = 0;
  let prevAirborne = false;
  let driftTime = 0;
  let finishSummary: RaceFinishSummary | null = null;
  let bestRecordTime: number | null = loadBestRecord(activeMapId);

  // Reusable math helpers outside animation loop (zero GC!)
  const _camTarget = new THREE.Vector3();
  const _camDesired = new THREE.Vector3();
  const _camCurrent = new THREE.Vector3(6, 22, 145);
  const _lookCurrent = new THREE.Vector3(0, 19.5, 110);
  const _fwdVec = new THREE.Vector3();
  const _rightVec = new THREE.Vector3();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

  // Input management
  const keys = new Set<string>();
  const touchInput: ControlInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };

  function readInput(): ControlInput {
    let throttle = touchInput.throttle;
    let brake = touchInput.brake;
    let steer = touchInput.steer;
    let handbrake = touchInput.handbrake;
    let nitro = touchInput.nitro;

    if (keys.has('KeyW') || keys.has('ArrowUp')) throttle = 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) brake = 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) steer -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) steer += 1;
    if (keys.has('Space')) handbrake = true;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyN')) nitro = true;

    steer = Math.max(-1, Math.min(1, steer));
    return { throttle, brake, steer, handbrake, nitro };
  }

  function clearInputs(): void {
    keys.clear();
    touchInput.throttle = 0;
    touchInput.brake = 0;
    touchInput.steer = 0;
    touchInput.handbrake = false;
    touchInput.nitro = false;
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;

    audio.unlock();

    if (phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      startRace(false);
      return;
    }
    if (phase === 'gameover' && e.code === 'Enter') {
      restartRace();
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (phase === 'playing') togglePause();
      else if (phase === 'paused') resumeRace();
      return;
    }
    if (e.code === 'KeyC') {
      cycleCamera();
      return;
    }
    if (e.code === 'KeyM') {
      toggleMute();
      return;
    }
    if (e.code === 'KeyR' && (phase === 'playing' || phase === 'paused' || phase === 'gameover')) {
      restartRace();
      return;
    }

    keys.add(e.code);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onBlur = () => clearInputs();
  const onVisibilityChange = () => {
    if (document.hidden) clearInputs();
  };

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('resize', onResize);

  const onContextLost = (e: Event) => {
    e.preventDefault();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

  function setBodyState(next: GamePhase): void {
    phase = next;
    document.body.dataset.state = next;
  }

  function syncCarMeshes(): void {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const rig = carRigs[i];
      rig.root.position.set(c.x, c.y, c.z);
      _euler.set(c.roadPitch + c.airPitch, c.yaw, -c.roadRoll);
      rig.root.quaternion.setFromEuler(_euler);

      // Suspension squat/dive/lean on body shell
      rig.bodyGroup.rotation.x = c.pitch;
      rig.bodyGroup.rotation.z = c.roll;

      // Steer front wheel pivots
      rig.wheelPivots[0].rotation.y = -c.steerAngle;
      rig.wheelPivots[1].rotation.y = -c.steerAngle;

      // Spin all 4 wheels according to rolling distance
      for (const wm of rig.wheelMeshes) {
        wm.rotation.x = -c.wheelSpin;
      }

      // Dynamic LED brake light flare
      const bIntensity = 0.8 + c.brakeLight * 3.8;
      for (const mat of rig.brakeMaterials) {
        mat.emissiveIntensity = bIntensity;
      }

      // Exhaust nitro flames
      for (const fl of rig.exhaustFlames) {
        fl.visible = c.nitroActive;
        if (c.nitroActive) {
          fl.scale.set(1, 0.75 + Math.random() * 0.6, 1);
        }
      }
    }
  }

  function buildHudSnapshot(): HudSnapshot {
    const activeRemoteEntries = raceMode === 'solo' ? [] : Array.from(remoteEntries.values());
    const localStandings = sortStandings(cars);
    const combined: Array<{
      id: string;
      name: string;
      isPlayer: boolean;
      isFriend: boolean;
      finished: boolean;
      finishTime: number;
      totalProgress: number;
      bestLap: number;
      colorHex: string;
    }> = [];

    for (const r of localStandings) {
      // In versus mode with friends, hide AI fillers from podium count if desired or keep them as pack
      if (raceMode === 'versus' && !r.isPlayer && activeRemoteEntries.length > 0) continue;
      combined.push({
        id: r.id,
        name: r.name,
        isPlayer: r.isPlayer,
        isFriend: false,
        finished: r.finished,
        finishTime: r.finishTime,
        totalProgress: r.totalProgress,
        bestLap: r.bestLapTime,
        colorHex: r.colorHex,
      });
    }
    for (const rem of activeRemoteEntries) {
      const liv = CAR_LIVERIES.find((l) => l.id === rem.liveryId) ?? CAR_LIVERIES[4];
      combined.push({
        id: rem.state.uid,
        name: rem.state.name,
        isPlayer: false,
        isFriend: true,
        finished: rem.state.finished,
        finishTime: rem.state.finishTime,
        totalProgress: rem.state.progress,
        bestLap: 0,
        colorHex: liv.hex,
      });
    }

    combined.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });

    const player = cars[0];
    const playerPos = Math.max(1, combined.findIndex((r) => r.isPlayer) + 1);
    const standings: RaceStandingsEntry[] = combined.map((r, idx) => ({
      id: r.id,
      name: r.name,
      isPlayer: r.isPlayer,
      isFriend: r.isFriend,
      position: idx + 1,
      totalTime: r.finished ? r.finishTime : raceTime,
      bestLap: r.bestLap,
      finished: r.finished,
      colorHex: r.colorHex,
    }));

    const dots: MinimapDot[] = [];
    for (const c of cars) {
      if (raceMode === 'versus' && !c.isPlayer && activeRemoteEntries.length > 0) continue;
      const mp = projectToMinimap(c.x, c.z);
      dots.push({ x: mp.x, y: mp.y, color: c.colorHex, isPlayer: c.isPlayer });
    }
    for (const rem of activeRemoteEntries) {
      const mp = projectToMinimap(rem.displayX, rem.displayZ);
      dots.push({ x: mp.x, y: mp.y, color: '#38bdf8', isPlayer: false, isFriend: true });
    }

    const cdDisplay =
      phase === 'playing' && countdownTimer > 0.05
        ? Math.min(3, Math.ceil(countdownTimer))
        : phase === 'playing' && raceTime < 0.7 && !autoStart
          ? 0
          : -1;

    return {
      phase,
      mapId: activeMapId,
      raceMode,
      difficultyLevel,
      countdown: cdDisplay,
      speedKmh: Math.max(0, Math.round(Math.abs(player.speed) * 3.6)),
      rpm: Math.round(player.rpm),
      gear: player.gear,
      nitro: Math.round(player.nitro),
      nitroActive: player.nitroActive,
      padBoostActive: player.padBoostTimer > 0,
      airborne: player.airborne,
      drifting: player.drifting,
      wrongWay: player.wrongWay,
      fallingHazard: fallingHazardBanner ?? (player.fallingIntoGap ? player.fallHazardLabel : null),
      position: playerPos,
      totalRacers: combined.length,
      lap: Math.min(activeMapSpec.laps, player.lap),
      totalLaps: activeMapSpec.laps,
      raceTime,
      currentLapTime: player.currentLapTime,
      bestLapTime: player.bestLapTime,
      bestRecordTime,
      cameraMode,
      muted: audio.isMuted(),
      standings,
      dots,
      finishSummary,
    };
  }

  function emitHud(force = false): void {
    const now = performance.now();
    if (!force && now - lastHudEmit < 90) return;
    lastHudEmit = now;
    onHudUpdate(buildHudSnapshot());
  }

  function snapCameraToGameplay(): void {
    const p = cars[0];
    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    _camCurrent.set(p.x - fwdX * 7.8, p.y + 3.15, p.z - fwdZ * 7.8);
    _lookCurrent.set(p.x + fwdX * 14, p.y + 1.45, p.z + fwdZ * 14);
    camera.fov = 58;
    camera.updateProjectionMatrix();
    camera.position.copy(_camCurrent);
    camera.lookAt(_lookCurrent);
  }

  function updateCamera(dt: number): void {
    const player = cars[0];

    if (phase === 'title') {
      if (titlePreviewMode === 'car') {
        // Front three-quarter hero angle on load (cars face -Z, so Math.PI turns the nose toward +Z camera)
        srTurntable.rotation.y = Math.PI - 0.56 + worldTime * 0.34;
        _camDesired.set(0.0, 2.38, 9.35);
        _camTarget.set(0.0, 0.38, 0.0);
        const k = 1 - Math.exp(-5.0 * dt);
        _camCurrent.lerp(_camDesired, k);
        _lookCurrent.lerp(_camTarget, k);
        camera.fov += (43 - camera.fov) * k;
        camera.updateProjectionMatrix();
        camera.position.copy(_camCurrent);
        camera.lookAt(_lookCurrent);
        return;
      }

      // Live cinematic flythrough demo gliding along the selected map's real 3D circuit!
      demoTrackS = (demoTrackS + dt * 44) % track.length;
      const camSample = sampleTrackAt(track, demoTrackS);
      const lookSample = sampleTrackAt(track, (demoTrackS + 34) % track.length);
      const sway = Math.sin(worldTime * 0.45) * 3.8;
      _camDesired.set(
        camSample.pos.x + camSample.right.x * sway,
        camSample.pos.y + 7.2 + Math.sin(worldTime * 0.6) * 0.8,
        camSample.pos.z + camSample.right.z * sway,
      );
      _camTarget.set(lookSample.pos.x, lookSample.pos.y + 1.8, lookSample.pos.z);

      const k = 1 - Math.exp(-3.6 * dt);
      _camCurrent.lerp(_camDesired, k);
      _lookCurrent.lerp(_camTarget, k);
      camera.fov += (58 - camera.fov) * k;
      camera.updateProjectionMatrix();
      camera.position.copy(_camCurrent);
      camera.lookAt(_lookCurrent);
      return;
    }

    _fwdVec.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    _rightVec.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

    if (cameraMode === 'hood') {
      _camDesired.set(
        player.x + _fwdVec.x * 0.55,
        player.y + 1.24,
        player.z + _fwdVec.z * 0.55,
      );
      _camTarget.set(
        player.x + _fwdVec.x * 26,
        player.y + 0.9 + player.roadPitch * 12,
        player.z + _fwdVec.z * 26,
      );
      _camCurrent.copy(_camDesired);
      _lookCurrent.copy(_camTarget);
    } else {
      const dist = cameraMode === 'far' ? 10.2 : 6.7;
      const height = cameraMode === 'far' ? 4.1 : 2.38;
      const lookAhead = cameraMode === 'far' ? 18 : 16;
      // Subtle dynamic lateral swing showing car drift angle!
      const sideLag = -player.angularVel * 0.85;

      _camDesired.set(
        player.x - _fwdVec.x * dist + _rightVec.x * sideLag,
        player.y + height - player.roadPitch * 2.2,
        player.z - _fwdVec.z * dist + _rightVec.z * sideLag,
      );
      _camTarget.set(
        player.x + _fwdVec.x * lookAhead,
        player.y + 1.25 + player.roadPitch * 5.0,
        player.z + _fwdVec.z * lookAhead,
      );

      const posDamp = 1 - Math.exp(-8.5 * dt);
      const lookDamp = 1 - Math.exp(-12.0 * dt);
      _camCurrent.lerp(_camDesired, posDamp);
      _lookCurrent.lerp(_camTarget, lookDamp);
    }

    // Dynamic FOV kick with speed + nitro boost
    const speedRatio = Math.max(0, Math.min(1, Math.abs(player.speed) / 68));
    const targetFov = (cameraMode === 'hood' ? 66 : 58) + speedRatio * 12 + (player.nitroActive ? 6 : 0);
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-6.0 * dt));
    camera.updateProjectionMatrix();

    // Decaying trauma shake on guardrail/car hits
    trauma = Math.max(0, trauma - 2.2 * dt);
    const shakeAmt = trauma * trauma;
    const sx = (Math.random() - 0.5) * shakeAmt * 0.55;
    const sy = (Math.random() - 0.5) * shakeAmt * 0.45;

    camera.position.set(_camCurrent.x + sx, _camCurrent.y + sy, _camCurrent.z);
    camera.lookAt(_lookCurrent);
  }

  function stepSimulation(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    worldTime += dt;

    const player = cars[0];

    if (phase === 'playing') {
      if (fallRestartTimer > 0) {
        fallRestartTimer = Math.max(0, fallRestartTimer - dt);
        audio.updateContinuous(false, 1200, 0, 0, 0, false);
        if (fallRestartTimer === 0) {
          fallingHazardBanner = null;
          restartRace();
        }
      } else if (countdownTimer > 0) {
        countdownTimer = Math.max(0, countdownTimer - dt);
        const step = Math.ceil(countdownTimer);
        if (step < lastBeepStep && step >= 1) {
          lastBeepStep = step;
          audio.playBeep(false);
        }
        if (countdownTimer === 0) {
          audio.playBeep(true);
        }
        // Subtle revving on grid while waiting for lights out
        const inp = readInput();
        player.rpm = 1400 + inp.throttle * 4200;
        audio.updateContinuous(true, player.rpm, inp.throttle, 0, 0, false, player.gear);
      } else {
        raceTime += dt;
        const playerInput = readInput();
        const tuning = computeAiDifficultyTuning(difficultyLevel, winsAtDifficulty);

        // Advance player car
        stepCarPhysics(player, playerInput, { track, raceTime, dt, totalLaps: activeMapSpec.laps });

        if (player.fallingIntoGap && !fallingHazardBanner) {
          fallingHazardBanner = player.fallHazardLabel ?? 'Canyon Abyss';
          emitHud(true);
        }
        if (player.fellInGap) {
          trauma = 1;
          audio.playImpact(0.95);
          fallingHazardBanner = player.fallHazardLabel ?? 'Canyon Abyss';
          fallRestartTimer = 0.72;
          emitHud(true);
        }

        // Track airtime jumps & drift seconds for XP style rewards
        if (player.airborne && !prevAirborne) airCount += 1;
        prevAirborne = player.airborne;
        if (player.drifting) driftTime += dt;

        // Advance AI rivals (shown in solo & co-op modes, or versus before a friend joins)
        const showAi = raceMode !== 'versus' || remoteEntries.size === 0;
        for (let i = 1; i < cars.length; i++) {
          carRigs[i].root.visible = showAi;
          if (!showAi) continue;
          const ai = cars[i];
          const aiInput = computeAiInput(
            ai,
            cars,
            track,
            dt,
            player.totalProgress,
            tuning.rubberBandStrength,
          );
          stepCarPhysics(ai, aiInput, {
            track,
            raceTime,
            dt,
            playerProgress: player.totalProgress,
            totalLaps: activeMapSpec.laps,
          });
        }

        if (showAi) {
          resolveCarCollisions(cars);
        }

        // Smoothly interpolate live remote friends
        const lerpAlpha = 1 - Math.exp(-9.0 * dt);
        remoteEntries.forEach((entry) => {
          entry.rig.root.visible = raceMode !== 'solo';
          entry.displayX += (entry.state.x - entry.displayX) * lerpAlpha;
          entry.displayY += (entry.state.y - entry.displayY) * lerpAlpha;
          entry.displayZ += (entry.state.z - entry.displayZ) * lerpAlpha;
          let yawDiff = entry.state.yaw - entry.displayYaw;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          entry.displayYaw += yawDiff * lerpAlpha;
          entry.wheelSpin += (entry.state.speed / 0.34) * dt;
          entry.rig.root.position.set(entry.displayX, entry.displayY, entry.displayZ);
          entry.rig.root.rotation.set(0, entry.displayYaw, 0);
          for (const wm of entry.rig.wheelMeshes) {
            wm.rotation.x = -entry.wheelSpin;
          }
        });

        // Emit throttled live telemetry to multiplayer room (~5 Hz)
        if (raceMode !== 'solo' && telemetryCallback && performance.now() - lastTelemetryEmit > 190) {
          lastTelemetryEmit = performance.now();
          telemetryCallback({
            x: player.x,
            y: player.y,
            z: player.z,
            yaw: player.yaw,
            speed: player.speed,
            lap: player.lap,
            progress: player.totalProgress,
            finished: player.finished,
            finishTime: player.finishTime,
          });
        }

        // Emit tire smoke during drifts and golden sparks on guardrail/car impacts
        for (const c of cars) {
          if (c.wallImpact > 0.08 || c.carImpact > 0.12) {
            const strength = Math.max(c.wallImpact, c.carImpact);
            if (c.isPlayer) {
              trauma = Math.min(1, trauma + strength * 0.65);
              audio.playImpact(strength);
            }
            for (let k = 0; k < 5; k++) {
              emitParticle(
                c.x + (Math.random() - 0.5) * 1.4,
                c.y + 0.45,
                c.z + (Math.random() - 0.5) * 1.4,
                (Math.random() - 0.5) * 8,
                1.5 + Math.random() * 4,
                (Math.random() - 0.5) * 8,
                0.35 + Math.random() * 0.25,
                1.0,
                0.72,
                0.28,
              );
            }
          }

          if (c.padTriggered) {
            if (c.isPlayer) {
              trauma = Math.min(0.65, trauma + 0.16);
              audio.playBeep(true);
            }
            for (let k = 0; k < 8; k++) {
              emitParticle(
                c.x + (Math.random() - 0.5) * 1.6,
                c.y + 0.35,
                c.z + (Math.random() - 0.5) * 1.6,
                (Math.random() - 0.5) * 6,
                1.0 + Math.random() * 2.5,
                (Math.random() - 0.5) * 6,
                0.45 + Math.random() * 0.25,
                0.22,
                0.76,
                1.0,
              );
            }
          }

          if (c.landingImpact > 0.22) {
            if (c.isPlayer) {
              trauma = Math.min(1, trauma + c.landingImpact * 0.45);
              audio.playImpact(c.landingImpact * 0.65);
            }
            for (let k = 0; k < 6; k++) {
              emitParticle(
                c.x + (Math.random() - 0.5) * 1.8,
                c.y + 0.15,
                c.z + (Math.random() - 0.5) * 1.8,
                (Math.random() - 0.5) * 4,
                0.6 + Math.random() * 1.4,
                (Math.random() - 0.5) * 4,
                0.45 + Math.random() * 0.25,
                0.88,
                0.78,
                0.66,
              );
            }
          }

          if (c.slipRatio > 0.26 && Math.abs(c.speed) > 8) {
            const fwdX = -Math.sin(c.yaw);
            const fwdZ = -Math.cos(c.yaw);
            const rightX = Math.cos(c.yaw);
            const rightZ = -Math.sin(c.yaw);
            for (const side of [-0.95, 0.95]) {
              emitParticle(
                c.x - fwdX * 1.38 + rightX * side,
                c.y + 0.22,
                c.z - fwdZ * 1.38 + rightZ * side,
                (Math.random() - 0.5) * 1.2,
                0.7 + Math.random() * 0.7,
                (Math.random() - 0.5) * 1.2,
                0.48 + Math.random() * 0.28,
                0.86,
                0.82,
                0.78,
              );
            }
          }
        }

        // Ambient golden sunset dust motes near camera
        if (Math.random() < 0.35) {
          const smp = sampleTrackAt(track, player.trackS + 25 + Math.random() * 40);
          emitParticle(
            smp.pos.x + (Math.random() - 0.5) * 28,
            smp.pos.y + 1.5 + Math.random() * 6,
            smp.pos.z + (Math.random() - 0.5) * 28,
            0.6,
            0.12,
            -0.3,
            2.2,
            1.0,
            0.78,
            0.52,
          );
        }

        audio.updateContinuous(
          true,
          player.rpm,
          playerInput.throttle,
          player.speed,
          player.slipRatio,
          player.nitroActive,
          player.gear,
        );

        // Check race completion
        if (player.finished) {
          const isNewRecord = bestRecordTime === null || player.finishTime < bestRecordTime;
          if (isNewRecord) {
            bestRecordTime = player.finishTime;
            saveBestRecord(activeMapId, bestRecordTime);
          }

          if (raceMode !== 'solo' && telemetryCallback) {
            telemetryCallback({
              x: player.x,
              y: player.y,
              z: player.z,
              yaw: player.yaw,
              speed: player.speed,
              lap: player.lap,
              progress: player.totalProgress,
              finished: true,
              finishTime: player.finishTime,
            });
          }

          const snapForRank = buildHudSnapshot();
          const aiEntries = snapForRank.standings.filter((e) => !e.isPlayer && !e.isFriend);
          const teamEntries = snapForRank.standings.filter((e) => e.isPlayer || e.isFriend);
          const bestTeamPos = teamEntries.reduce((min, e) => Math.min(min, e.position), 99);
          const bestAiPos = aiEntries.reduce((min, e) => Math.min(min, e.position), 99);
          const beatAiTeam = raceMode === 'coop' ? bestTeamPos < bestAiPos : snapForRank.position === 1;

          finishSummary = {
            mapId: activeMapId,
            mode: raceMode,
            difficultyLevel,
            position: snapForRank.position,
            totalRacers: snapForRank.totalRacers,
            totalTime: player.finishTime,
            bestLap: player.bestLapTime,
            isNewRecord,
            beatAiTeam,
            airCount,
            driftTime,
          };

          audio.playFinishFanfare();
          audio.updateContinuous(false, 1200, 0, 0, 0, false);
          setBodyState('gameover');
          emitHud(true);
        }
      }
    } else {
      audio.updateContinuous(false, 1200, 0, 0, 0, false);
      // Ambient golden motes only during live map demo flythrough
      if (phase === 'title' && titlePreviewMode === 'map' && Math.random() < 0.25) {
        const ms = sampleTrackAt(track, (demoTrackS + 26 + Math.random() * 20) % track.length);
        emitParticle(
          ms.pos.x + (Math.random() - 0.5) * 26,
          ms.pos.y + 1.2 + Math.random() * 6,
          ms.pos.z + (Math.random() - 0.5) * 26,
          0.35,
          0.18,
          -0.25,
          2.6,
          1.0,
          0.74,
          0.44,
        );
      }
    }

    syncCarMeshes();
    updateParticles(dt);
    updateCamera(dt);

    // Keep shadow frustum tightly centered around player car for razor-sharp dynamic shadows
    sunLight.position
      .set(player.x, player.y, player.z)
      .addScaledVector(sky.sunDirection, 120);
    sunLight.target.position.set(player.x, player.y, player.z);
    sunLight.target.updateMatrixWorld();

    world.update(worldTime);
    sky.update(worldTime, camera.position);
  }

  // Controls
  function startRace(skipCountdown = false, modeOverride?: RaceMode): void {
    if (modeOverride) raceMode = modeOverride;
    audio.unlock();
    clearInputs();
    (document.activeElement as HTMLElement | null)?.blur?.();
    raceTime = 0;
    airCount = 0;
    prevAirborne = false;
    driftTime = 0;
    fallingHazardBanner = null;
    fallRestartTimer = 0;
    finishSummary = null;
    countdownTimer = skipCountdown ? 0 : 3.0;
    lastBeepStep = 4;
    trauma = 0;
    initGrid();
    const showAi = raceMode !== 'versus' || remoteEntries.size === 0;
    for (let i = 1; i < carRigs.length; i++) {
      carRigs[i].root.visible = showAi;
    }
    setBodyState('playing');
    applySceneMode();
    snapCameraToGameplay();
    renderer.render(scene, camera);
    emitHud(true);
  }

  function restartRace(): void {
    startRace(false, raceMode);
  }

  function togglePause(): void {
    if (phase === 'playing') {
      clearInputs();
      audio.updateContinuous(false, 1200, 0, 0, 0, false);
      setBodyState('paused');
      emitHud(true);
    } else if (phase === 'paused') {
      resumeRace();
    }
  }

  function resumeRace(): void {
    if (phase === 'paused') {
      (document.activeElement as HTMLElement | null)?.blur?.();
      setBodyState('playing');
      lastFrameTime = performance.now();
      emitHud(true);
    }
  }

  function returnToTitle(): void {
    clearInputs();
    audio.updateContinuous(false, 1200, 0, 0, 0, false);
    raceTime = 0;
    countdownTimer = 0;
    fallingHazardBanner = null;
    fallRestartTimer = 0;
    finishSummary = null;
    initGrid();
    for (let i = 1; i < carRigs.length; i++) {
      carRigs[i].root.visible = true;
    }
    setBodyState('title');
    titlePreviewMode = 'car';
    applySceneMode();
    _camCurrent.set(0.0, 2.38, 9.35);
    _lookCurrent.set(0.0, 0.38, 0.0);
    camera.fov = 43;
    camera.updateProjectionMatrix();
    camera.position.copy(_camCurrent);
    camera.lookAt(_lookCurrent);
    renderer.render(scene, camera);
    emitHud(true);
  }

  function setLivery(livery: CarLivery): void {
    selectedLivery = livery;
    if (cars[0]) cars[0].colorHex = livery.hex;
    if (carRigs[0]) carRigs[0].setLivery(livery);
    if (showroomCarRig) showroomCarRig.setLivery(livery);
    emitHud(true);
  }

  function setCarModel(model: CarModelSpec): void {
    selectedModel = model;
    rebuildPlayerRig();
    emitHud(true);
  }

  function setTitlePreviewMode(mode: TitlePreviewMode): void {
    titlePreviewMode = mode;
    if (phase === 'title') {
      if (mode === 'car') {
        applySceneMode();
        _camCurrent.set(0.0, 2.38, 9.35);
        _lookCurrent.set(0.0, 0.38, 0.0);
        camera.fov = 43;
        camera.updateProjectionMatrix();
        camera.position.copy(_camCurrent);
        camera.lookAt(_lookCurrent);
      } else {
        // Jump straight to a dramatic stretch just before the start gantry / first ramp or gap
        demoTrackS = track.gaps.length > 0 ? Math.max(0, track.gaps[0].s - 110) : 12;
        applySceneMode();
        const camSample = sampleTrackAt(track, demoTrackS);
        const lookSample = sampleTrackAt(track, (demoTrackS + 34) % track.length);
        _camCurrent.set(camSample.pos.x, camSample.pos.y + 7.2, camSample.pos.z);
        _lookCurrent.set(lookSample.pos.x, lookSample.pos.y + 1.8, lookSample.pos.z);
        camera.fov = 58;
        camera.updateProjectionMatrix();
        camera.position.copy(_camCurrent);
        camera.lookAt(_lookCurrent);
      }
      renderer.render(scene, camera);
    }
  }

  function setMap(mapId: MapId): void {
    if (mapId !== activeMapId) {
      activeMapId = mapId;
      activeMapSpec = getMapById(mapId);

      // Swap terrain, road, ramps, pads & atmosphere cleanly
      scene.remove(world.group);
      world.dispose();

      track = buildTrackData(480, activeMapId);
      world = buildMountainWorld(track, textures, sky.sunDirection, activeMapSpec.theme);
      scene.add(world.group);

      sky.applyTheme(activeMapSpec.theme);
      sunLight.color.setHex(activeMapSpec.theme.sunLightHex);
      sunLight.intensity = activeMapSpec.theme.sunLightIntensity;
      hemiLight.color.setHex(activeMapSpec.theme.hemiSkyHex);
      hemiLight.groundColor.setHex(activeMapSpec.theme.hemiGroundHex);
      hemiLight.intensity = activeMapSpec.theme.hemiIntensity;
      rimLight.color.setHex(activeMapSpec.theme.rimHex);

      bestRecordTime = loadBestRecord(activeMapId);
      rebuildMinimap();
      initGrid();
    }

    if (phase === 'title') {
      if (titlePreviewMode === 'map') {
        demoTrackS = track.gaps.length > 0 ? Math.max(0, track.gaps[0].s - 110) : 12;
        const camSample = sampleTrackAt(track, demoTrackS);
        const lookSample = sampleTrackAt(track, (demoTrackS + 34) % track.length);
        _camCurrent.set(camSample.pos.x, camSample.pos.y + 7.2, camSample.pos.z);
        _lookCurrent.set(lookSample.pos.x, lookSample.pos.y + 1.8, lookSample.pos.z);
        camera.fov = 58;
        camera.updateProjectionMatrix();
        camera.position.copy(_camCurrent);
        camera.lookAt(_lookCurrent);
      }
      applySceneMode();
      renderer.render(scene, camera);
    } else {
      applySceneMode();
      snapCameraToGameplay();
      renderer.render(scene, camera);
    }
    emitHud(true);
  }

  function setDifficulty(level: number, winsAtLevel: number): void {
    difficultyLevel = Math.max(1, Math.min(20, Math.floor(level)));
    winsAtDifficulty = Math.max(0, Math.min(10, Math.floor(winsAtLevel)));
    initGrid();
    emitHud(true);
  }

  function setRaceMode(mode: RaceMode): void {
    raceMode = mode;
    emitHud(true);
  }

  function setRemoteRacers(racers: RemoteRacerState[]): void {
    const seen = new Set<string>();
    for (const r of racers) {
      seen.add(r.uid);
      const existingEntry = remoteEntries.get(r.uid);
      if (existingEntry && existingEntry.modelId === r.modelId) {
        existingEntry.state = r;
        if (existingEntry.liveryId !== r.liveryId) {
          existingEntry.liveryId = r.liveryId;
          const liv = CAR_LIVERIES.find((l) => l.id === r.liveryId) ?? CAR_LIVERIES[4];
          existingEntry.rig.setLivery(liv);
        }
      } else {
        if (existingEntry) {
          scene.remove(existingEntry.rig.root);
          existingEntry.rig.dispose();
        }
        const liv = CAR_LIVERIES.find((l) => l.id === r.liveryId) ?? CAR_LIVERIES[4];
        const rig = createCarModel(liv, textures.contactShadowMap, false, r.modelId);
        rig.root.position.set(r.x, r.y, r.z);
        rig.root.rotation.set(0, r.yaw, 0);
        scene.add(rig.root);
        remoteEntries.set(r.uid, {
          rig,
          modelId: r.modelId,
          liveryId: r.liveryId,
          state: r,
          displayX: r.x,
          displayY: r.y,
          displayZ: r.z,
          displayYaw: r.yaw,
          wheelSpin: 0,
        });
      }
    }
    Array.from(remoteEntries.keys()).forEach((uid) => {
      if (!seen.has(uid)) {
        const entry = remoteEntries.get(uid);
        if (entry) {
          scene.remove(entry.rig.root);
          entry.rig.dispose();
        }
        remoteEntries.delete(uid);
      }
    });
  }

  function setTelemetryCallback(cb: ((sample: PlayerTelemetrySample) => void) | null): void {
    telemetryCallback = cb;
  }

  function cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'far', 'hood'];
    cameraMode = order[(order.indexOf(cameraMode) + 1) % order.length];
    emitHud(true);
  }

  function toggleMute(): void {
    audio.unlock();
    audio.setMuted(!audio.isMuted());
    emitHud(true);
  }

  function setTouchInput(patch: Partial<ControlInput>): void {
    audio.unlock();
    Object.assign(touchInput, patch);
  }

  // Initialize scene & start loop (dark car studio showroom by default!)
  initGrid();
  rebuildShowroomCar();
  setBodyState(autoStart ? 'playing' : 'title');
  applySceneMode();
  if (autoStart) {
    snapCameraToGameplay();
  } else {
    _camCurrent.set(0.0, 2.38, 9.35);
    _lookCurrent.set(0.0, 0.38, 0.0);
    camera.fov = 43;
    camera.updateProjectionMatrix();
    camera.position.copy(_camCurrent);
    camera.lookAt(_lookCurrent);
  }

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // Emit initial HUD snapshot
  emitHud(true);

  let frameId = 0;
  let disposed = false;
  let lastFrameTime = performance.now();

  function afterDraw(cb: () => void): void {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    } else {
      frameId = window.setTimeout(cb, 90);
    }
  }

  function tick(): void {
    if (disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    stepSimulation(rawDt);
    renderer.render(scene, camera);
    emitHud(false);

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }
  }

  tick();

  return {
    startRace,
    togglePause,
    resumeRace,
    restartRace,
    returnToTitle,
    setLivery,
    setCarModel,
    setMap,
    setTitlePreviewMode,
    setDifficulty,
    setRaceMode,
    setRemoteRacers,
    setTelemetryCallback,
    cycleCamera,
    toggleMute,
    setTouchInput,
    getTrackMinimapPath: () => ({
      path: minimapPath,
      viewBox: `0 0 ${mapW} ${mapH}`,
      project: projectToMinimap,
    }),
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);

      audio.dispose();
      sky.dispose();
      world.dispose();
      textures.dispose();
      carRigs.forEach((r) => r.dispose());
      showroomCarRig?.dispose();
      srFloorGeo.dispose();
      srFloorMat.dispose();
      srPadGeo.dispose();
      srPadMat.dispose();
      srRingGeo.dispose();
      srRingMat.dispose();
      srOuterRingGeo.dispose();
      srOuterRingMat.dispose();
      remoteEntries.forEach((e) => e.rig.dispose());
      remoteEntries.clear();
      partGeo.dispose();
      partMat.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}

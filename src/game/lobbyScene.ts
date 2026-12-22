import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BRIDGE_SPANS,
  CHAPTER_BIOMES,
  LEVEL_SPACING,
  LEVEL_STATIONS,
  LevelStation,
  ROAD_END_Z,
  ROAD_HALF_WIDTH,
  ROAD_START_Z,
  SECRET_ROAD_START_Z,
  SECRET_STATION,
  TOTAL_LOBBY_LEVELS,
  findBridgeAt,
  getHighestUnlockedIndex,
  groundHeightAt,
  isLevelUnlocked,
  roadCenterX,
  roadHeightY,
  roadSlopeX,
  seededRng,
} from './lobbyLayout';
import { LevelProgress } from './types';

export type StationStatus = 'completed' | 'unlocked' | 'locked';

export interface LobbySceneCallbacks {
  onSelectLevel: (index: number) => void;
  onCameraLevelChange?: (approxLevelNumber: number) => void;
}

interface StationNode {
  station: LevelStation;
  group: THREE.Group;
  signBoardGroup: THREE.Group;
  signFaceMat: THREE.MeshStandardMaterial;
  signTex: THREE.CanvasTexture;
  hitbox: THREE.Mesh;
  padRingMat: THREE.MeshStandardMaterial;
  padRing: THREE.Mesh;
  starGroup: THREE.Group;
  checkGroup: THREE.Group;
  lockGroup: THREE.Group;
  status: StationStatus;
  stars: number;
  unlockAnim: number; // 0 = idle, >0 = animating pop (0..1.4)
  hoverScale: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer);
  } catch {
    return false;
  }
}

function createRoadTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Warm slate asphalt base
  ctx.fillStyle = '#47535e';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grain (deterministic)
  const rng = seededRng(1337);
  for (let i = 0; i < 4200; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const v = 58 + Math.floor(rng() * 34);
    ctx.fillStyle = `rgba(${v},${v + 4},${v + 9},0.28)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Light shoulder bands
  ctx.fillStyle = '#cfd8e0';
  ctx.fillRect(0, 0, 14, 512);
  ctx.fillRect(498, 0, 14, 512);

  // Crisp edge stripes
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(28, 0, 12, 512);
  ctx.fillRect(472, 0, 12, 512);

  // Dashed sunny yellow center markings
  ctx.fillStyle = '#f8d05a';
  const dashCount = 4;
  const step = 512 / dashCount;
  for (let i = 0; i < dashCount; i++) {
    ctx.fillRect(246, i * step + 18, 20, step * 0.56);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function drawSignCanvas(
  canvas: HTMLCanvasElement,
  levelNumber: number,
  status: StationStatus,
  stars: number
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Background plate
  ctx.fillStyle = status === 'locked' ? '#e5eaf0' : '#fffdf7';
  ctx.fillRect(0, 0, w, h);

  // Border frame
  const accentColor =
    status === 'completed'
      ? '#1d9b62'
      : status === 'unlocked'
        ? '#e0533c'
        : '#6f7e8d';

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  // Top header ribbon
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, w, 62);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 28px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    status === 'completed' ? 'GESCHAFFT' : status === 'unlocked' ? 'LEVEL' : 'GESPERRT',
    w / 2,
    33
  );

  // Big crisp number
  ctx.fillStyle = status === 'locked' ? '#526273' : '#142d42';
  const fontSize = levelNumber >= 100 ? 110 : 126;
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(String(levelNumber), w / 2, 146);

  // Bottom indicator strip (stars if completed, simple dashes otherwise)
  if (status === 'completed') {
    const cx = w / 2;
    const cy = 222;
    const gap = 52;
    for (let i = 0; i < 3; i++) {
      const sx = cx + (i - 1) * gap;
      drawStar2D(ctx, sx, cy, 17, 7.5, i < stars ? '#f5b301' : '#cbd5e1', i < stars ? '#b57b00' : '#94a3b8');
    }
  } else if (status === 'unlocked') {
    ctx.fillStyle = '#e0533c';
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    ctx.fillText('SPIELEN', w / 2, 224);
  } else {
    ctx.fillStyle = '#7b8a99';
    ctx.fillRect(w / 2 - 44, 218, 88, 8);
  }
}

function drawStar2D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  fill: string,
  stroke: string
) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

function createStarShape(outerR: number, innerR: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function blendColor(a: THREE.Color, b: THREE.Color, t: number, out: THREE.Color): THREE.Color {
  out.r = a.r + (b.r - a.r) * t;
  out.g = a.g + (b.g - a.g) * t;
  out.b = a.b + (b.b - a.b) * t;
  return out;
}

function sampleBiome(z: number, grassOut: THREE.Color, hillOut: THREE.Color) {
  const approxIdx = Math.max(0, Math.min(TOTAL_LOBBY_LEVELS - 1, -z / LEVEL_SPACING));
  const chapterF = Math.max(0, Math.min(CHAPTER_BIOMES.length - 1, approxIdx / 10));
  const i0 = Math.floor(chapterF);
  const i1 = Math.min(CHAPTER_BIOMES.length - 1, i0 + 1);
  const t = chapterF - i0;
  const g0 = new THREE.Color(CHAPTER_BIOMES[i0].grass);
  const g1 = new THREE.Color(CHAPTER_BIOMES[i1].grass);
  const h0 = new THREE.Color(CHAPTER_BIOMES[i0].hill);
  const h1 = new THREE.Color(CHAPTER_BIOMES[i1].hill);
  blendColor(g0, g1, t, grassOut);
  blendColor(h0, h1, t, hillOut);

  // Far behind Level 1 (z > 14): blend into dark volcanic basalt / ash
  if (z > 14) {
    const bt = Math.max(0, Math.min(1, (z - 14) / 74));
    const smooth = bt * bt * (3 - 2 * bt);
    const ashGrass = new THREE.Color(0x2f2933);
    const ashHill = new THREE.Color(0x1e1a24);
    blendColor(grassOut, ashGrass, smooth, grassOut);
    blendColor(hillOut, ashHill, smooth, hillOut);
  }
}

function drawSecretSignCanvas(
  canvas: HTMLCanvasElement,
  completed: boolean,
  stars: number
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Obsidian plate
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#1e1620');
  bg.addColorStop(1, '#0d090f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const accent = completed ? '#f59e0b' : '#dc2626';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, w, 62);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(completed ? 'BEZWUNGEN' : 'GEHEIM', w / 2, 33);

  ctx.fillStyle = '#fecaca';
  ctx.font = '900 128px system-ui, -apple-system, sans-serif';
  ctx.fillText('-1', w / 2, 146);

  if (completed) {
    const cx = w / 2;
    const cy = 222;
    const gap = 52;
    for (let i = 0; i < 3; i++) {
      const sx = cx + (i - 1) * gap;
      drawStar2D(ctx, sx, cy, 17, 7.5, i < stars ? '#f5b301' : '#3f3f46', i < stars ? '#92400e' : '#52525b');
    }
  } else {
    ctx.fillStyle = '#ef4444';
    ctx.font = '800 23px system-ui, -apple-system, sans-serif';
    ctx.fillText('DER ABGRUND', w / 2, 224);
  }
}

export class LobbySceneController {
  private container: HTMLElement;
  private callbacks: LobbySceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private envRT: THREE.WebGLRenderTarget;
  private maxAniso: number;

  private disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] } = {
    geometries: [],
    materials: [],
    textures: [],
  };

  private stationNodes: StationNode[] = [];
  private hitboxes: THREE.Mesh[] = [];
  private cloudGroups: { group: THREE.Group; baseX: number; speed: number; phase: number }[] = [];
  private waterMaterials: { mat: THREE.MeshStandardMaterial; emissiveHex: number }[] = [];
  private sparkParticles: SparkParticle[] = [];
  private sparkGeo: THREE.OctahedronGeometry;
  private sparkMat: THREE.MeshBasicMaterial;
  private roadTex: THREE.CanvasTexture;
  private secretBeaconMats: THREE.MeshStandardMaterial[] = [];
  private secretSignTex: THREE.CanvasTexture | null = null;
  private secretSignBoardGroup: THREE.Group | null = null;
  private secretPadRingMat: THREE.MeshStandardMaterial | null = null;
  private secretCrystal: THREE.Mesh | null = null;
  private secretHoverScale = 1;
  private secretCompleted = false;
  private secretStars = 0;
  private readonly daySkyColor = new THREE.Color(0xaed6f2);
  private readonly dayFogColor = new THREE.Color(0xbfe0f5);
  private readonly desertSkyColor = new THREE.Color(0xf4ca94);
  private readonly desertFogColor = new THREE.Color(0xf5d6ad);
  private readonly jungleSkyColor = new THREE.Color(0x9bd7c4);
  private readonly jungleFogColor = new THREE.Color(0xb0e1d1);
  private readonly abyssSkyColor = new THREE.Color(0x1f1722);
  private readonly abyssFogColor = new THREE.Color(0x2d1d26);
  private scratchBaseSky = new THREE.Color();
  private scratchBaseFog = new THREE.Color();
  private scratchSkyColor = new THREE.Color();
  private scratchFogColor = new THREE.Color();

  // Adventurer car that sits near the highest unlocked level
  private carGroup: THREE.Group;
  private carZ: number = 0;
  private carTargetZ: number = 0;

  // Camera state (smooth trailing follow along curved road at constant distance)
  private camZ: number = 0;
  private targetCamZ: number = 0;
  private camOffsetX: number = 0;
  private targetCamOffsetX: number = 0;
  private readonly fixedCamElev: number = 14.5;
  private readonly fixedCamBackZ: number = 24.64;

  // Interaction & state
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private activePointers = new Set<number>();
  private isDragging = false;
  private dragMoved = false;
  private hoveredIndex: number | null = null;
  private selectedIndex: number | null = null;
  private keysHeld = new Set<string>();
  private progress: Record<string, LevelProgress> = {};
  private lastReportedLevel = -1;

  // Reusable scratch objects (zero per-frame GC)
  private scratchVec = new THREE.Vector3();
  private scratchTarget = new THREE.Vector3();
  private scratchCamPos = new THREE.Vector3();
  private worldTime = 0;
  private lastFrameTime = 0;
  private rafId: number | null = null;
  private paceTimer: number | null = null;
  private disposed = false;
  private isTitleMode = false;
  private unlockQueue: number[] = [];

  constructor(
    container: HTMLElement,
    initialProgress: Record<string, LevelProgress>,
    callbacks: LobbySceneCallbacks,
    options?: { isTitleMode?: boolean; initialFocusIndex?: number; newlyUnlockedIndex?: number | null }
  ) {
    this.container = container;
    this.progress = initialProgress;
    this.callbacks = callbacks;
    this.isTitleMode = Boolean(options?.isTitleMode);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.isSoftwareGl = detectSoftwareWebGL(this.renderer.getContext());
    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.setAttribute('data-testid', 'lobby-canvas');
    container.appendChild(this.renderer.domElement);

    // Scene & atmosphere
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xaed6f2);
    this.scene.fog = new THREE.Fog(0xbfe0f5, 72, 260);

    // Environment reflections (kept subtle so colors stay rich and sunlit)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    if ('environmentIntensity' in this.scene) {
      (this.scene as unknown as { environmentIntensity: number }).environmentIntensity = 0.36;
    }
    pmrem.dispose();

    // Camera
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 420);

    // Lighting rig: warm sunlit key + cool sky/grass hemisphere + subtle rim fill
    const hemi = new THREE.HemisphereLight(0xdff0ff, 0x4b773c, 0.88);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff0d0, 2.0);
    sun.position.set(42, 68, 36);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 220;
      sun.shadow.camera.left = -80;
      sun.shadow.camera.right = 80;
      sun.shadow.camera.top = 80;
      sun.shadow.camera.bottom = -80;
      sun.shadow.bias = -0.0005;
    }
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xbfd9f5, 0.65);
    fill.position.set(-45, 30, -50);
    this.scene.add(fill);

    // Shared textures & spark geometry
    this.roadTex = createRoadTexture(this.maxAniso);
    this.disposables.textures.push(this.roadTex);

    this.sparkGeo = this.trackGeo(new THREE.OctahedronGeometry(0.24, 0));
    this.sparkMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffd042 }));

    // Build deterministic 3D world
    this.buildTerrain();
    this.buildRoad();
    this.buildBridges();
    this.buildMileposts();
    this.buildStations();
    this.buildSecretTrail();
    this.buildScenery();
    this.buildLandmarks();
    this.buildClouds();
    this.carGroup = this.buildAdventurerCar();
    this.scene.add(this.carGroup);

    // Initial camera & car placement
    const highest = getHighestUnlockedIndex(this.progress);
    const focusIdx =
      typeof options?.initialFocusIndex === 'number'
        ? options.initialFocusIndex
        : options?.newlyUnlockedIndex != null
          ? Math.max(0, options.newlyUnlockedIndex - 1)
          : highest;

    this.camZ = focusIdx === -1 ? SECRET_STATION.roadZ : LEVEL_STATIONS[Math.max(0, Math.min(TOTAL_LOBBY_LEVELS - 1, focusIdx))].roadZ;
    this.targetCamZ = this.camZ;
    this.carZ = LEVEL_STATIONS[highest].roadZ + 2.6;
    this.carTargetZ = LEVEL_STATIONS[highest].roadZ + 2.6;
    this.updateCarTransform();

    if (options?.newlyUnlockedIndex != null) {
      this.unlockQueue.push(options.newlyUnlockedIndex);
      this.setStationLockedVisually(options.newlyUnlockedIndex);
    }

    this.updateCameraImmediate();

    // Events
    this.bindEvents();

    // Kick off render loop
    this.lastFrameTime = performance.now();
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposables.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.disposables.materials.push(mat);
    return mat;
  }

  private buildTerrain() {
    const zStart = SECRET_ROAD_START_Z + 38;
    const zEnd = ROAD_END_Z - 48;
    const segZ = 720;
    const segX = 28;
    const halfWidth = 82;

    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    const grass = new THREE.Color();
    const hill = new THREE.Color();
    const sand = new THREE.Color(0xcab68b);
    const rockClassic = new THREE.Color(0x7c8691);
    const rockDesert = new THREE.Color(0xb25432);
    const rockJungle = new THREE.Color(0x385844);
    const rock = new THREE.Color();
    const snowClassic = new THREE.Color(0xf2f6fb);
    const capDesert = new THREE.Color(0xeac88a);
    const capJungle = new THREE.Color(0x5c8b6e);
    const peakCap = new THREE.Color();
    const riverbedClassic = new THREE.Color(0x4c7c7d);
    const riverbedDesert = new THREE.Color(0x2d7f7a);
    const riverbedJungle = new THREE.Color(0x215c48);
    const riverbed = new THREE.Color();
    const tmp = new THREE.Color();

    for (let iz = 0; iz <= segZ; iz++) {
      const tz = iz / segZ;
      const z = zStart + (zEnd - zStart) * tz;
      const rx = roadCenterX(z);
      const ry = roadHeightY(z);
      sampleBiome(z, grass, hill);

      const ch = Math.max(0, -z / (LEVEL_SPACING * 10));
      const dIn = Math.max(0, Math.min(1, (ch - 9.3) / 0.9));
      const dOut = Math.max(0, Math.min(1, (ch - 19.3) / 0.9));
      const desertW = dIn * (1 - dOut);
      const jungleW = dOut;
      const classicW = Math.max(0, 1 - desertW - jungleW);

      rock.setRGB(
        rockClassic.r * classicW + rockDesert.r * desertW + rockJungle.r * jungleW,
        rockClassic.g * classicW + rockDesert.g * desertW + rockJungle.g * jungleW,
        rockClassic.b * classicW + rockDesert.b * desertW + rockJungle.b * jungleW
      );
      peakCap.setRGB(
        snowClassic.r * classicW + capDesert.r * desertW + capJungle.r * jungleW,
        snowClassic.g * classicW + capDesert.g * desertW + capJungle.g * jungleW,
        snowClassic.b * classicW + capDesert.b * desertW + capJungle.b * jungleW
      );
      riverbed.setRGB(
        riverbedClassic.r * classicW + riverbedDesert.r * desertW + riverbedJungle.r * jungleW,
        riverbedClassic.g * classicW + riverbedDesert.g * desertW + riverbedJungle.g * jungleW,
        riverbedClassic.b * classicW + riverbedDesert.b * desertW + riverbedJungle.b * jungleW
      );

      for (let ix = 0; ix <= segX; ix++) {
        // Non-linear X spacing: denser near road, wider on distant mountains
        const u = (ix / segX) * 2 - 1;
        const spread = Math.sign(u) * (Math.abs(u) * 0.52 + u * u * 0.48);
        const x = rx + spread * halfWidth;
        const y = groundHeightAt(x, z);

        positions.push(x, y, z);

        const dist = Math.abs(x - rx);
        const relH = y - ry;

        if (relH < -2.6) {
          tmp.copy(riverbed);
        } else if (relH < -1.1) {
          const t = (relH + 2.6) / 1.5;
          blendColor(riverbed, sand, t, tmp);
        } else if (dist > 44 && relH > 12.5) {
          blendColor(rock, peakCap, Math.min(1, (relH - 12.5) / 5.5), tmp);
        } else if (relH > 7.5) {
          blendColor(hill, rock, Math.min(1, (relH - 7.5) / 6.0), tmp);
        } else {
          const ht = Math.max(0, Math.min(1, relH / 7.5));
          blendColor(grass, hill, ht, tmp);
        }

        // Subtle deterministic slope tint variation
        const n = Math.sin(x * 0.21 + z * 0.17) * 0.03;
        tmp.r = Math.max(0, Math.min(1, tmp.r + n));
        tmp.g = Math.max(0, Math.min(1, tmp.g + n));
        tmp.b = Math.max(0, Math.min(1, tmp.b + n));

        colors.push(tmp.r, tmp.g, tmp.b);
      }
    }

    const row = segX + 1;
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * row + ix;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        // Outward +Y winding: (b - a) = +X, (c - a) = -Z => (+X) × (-Z) = +Y
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.0,
        flatShading: true,
      })
    );

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = !this.isSoftwareGl;
    this.scene.add(mesh);
  }

  private buildRoad() {
    const zStart = SECRET_ROAD_START_Z + 22;
    const zEnd = ROAD_END_Z - 14;
    const steps = 1150;
    const hw = ROAD_HALF_WIDTH;

    const topPos: number[] = [];
    const topUv: number[] = [];
    const topIdx: number[] = [];

    const sidePos: number[] = [];
    const sideIdx: number[] = [];

    let totalLen = 0;
    let prevX = roadCenterX(zStart);
    let prevZ = zStart;

    for (let i = 0; i <= steps; i++) {
      const z = zStart + (zEnd - zStart) * (i / steps);
      const x = roadCenterX(z);
      const y = roadHeightY(z) + 0.08;
      if (i > 0) totalLen += Math.hypot(x - prevX, z - prevZ);
      prevX = x;
      prevZ = z;

      const slope = roadSlopeX(z);
      const len = Math.hypot(slope, -1);
      const nx = 1 / len;
      const nz = slope / len;

      const lx = x - nx * hw;
      const lz = z - nz * hw;
      const rx = x + nx * hw;
      const rz = z + nz * hw;

      topPos.push(lx, y, lz, rx, y, rz);
      topUv.push(0, totalLen / 7.5, 1, totalLen / 7.5);

      // Curb sides dipping down smoothly into terrain or bridge deck
      const skirtDepth = findBridgeAt(z) ? 0.55 : 1.4;
      sidePos.push(
        lx, y, lz,
        lx - nx * 0.22, y - skirtDepth, lz - nz * 0.22,
        rx, y, rz,
        rx + nx * 0.22, y - skirtDepth, rz + nz * 0.22
      );

      if (i < steps) {
        const a = i * 2;
        topIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);

        const s = i * 4;
        // Left curb
        sideIdx.push(s, s + 4, s + 1, s + 1, s + 4, s + 5);
        // Right curb
        sideIdx.push(s + 2, s + 3, s + 6, s + 3, s + 7, s + 6);
      }
    }

    const deckGeo = this.trackGeo(new THREE.BufferGeometry());
    deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
    deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(topUv, 2));
    deckGeo.setIndex(topIdx);
    deckGeo.computeVertexNormals();

    const deckMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.roadTex,
        roughness: 0.85,
        metalness: 0.02,
      })
    );
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.receiveShadow = !this.isSoftwareGl;
    this.scene.add(deckMesh);

    const sideGeo = this.trackGeo(new THREE.BufferGeometry());
    sideGeo.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
    sideGeo.setIndex(sideIdx);
    sideGeo.computeVertexNormals();

    const sideMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc2ccd6,
        roughness: 0.9,
        flatShading: true,
      })
    );
    this.scene.add(new THREE.Mesh(sideGeo, sideMat));

    // Scenic stone gate at the end of Level 300
    const endZ = LEVEL_STATIONS[TOTAL_LOBBY_LEVELS - 1].roadZ - 8;
    const endX = roadCenterX(endZ);
    const endY = roadHeightY(endZ);
    const gate = new THREE.Group();
    gate.position.set(endX, endY, endZ);
    const pillarGeo = this.trackGeo(new THREE.BoxGeometry(0.9, 5.2, 0.9));
    const pillarMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 }));
    const goldMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf2b01e, roughness: 0.3, metalness: 0.5 }));
    const leftP = new THREE.Mesh(pillarGeo, pillarMat);
    leftP.position.set(-3.1, 2.6, 0);
    const rightP = new THREE.Mesh(pillarGeo, pillarMat);
    rightP.position.set(3.1, 2.6, 0);
    const beam = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.6, 0.9, 1.1)), goldMat);
    beam.position.set(0, 5.2, 0);
    gate.add(leftP, rightP, beam);
    this.scene.add(gate);
  }

  private buildBridges() {
    const stoneMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x9aa6b2, roughness: 0.88, flatShading: true }));
    const woodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xb2733a, roughness: 0.82 }));
    const woodDarkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x76471f, roughness: 0.88 }));
    const steelMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x456b8c, roughness: 0.48, metalness: 0.45 }));
    const archMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xcf5d42, roughness: 0.65 }));

    const waterGeo = this.trackGeo(new THREE.PlaneGeometry(170, 22));
    const abutmentGeo = this.trackGeo(new THREE.BoxGeometry(6.4, 5.8, 3.2));
    const pierGeo = this.trackGeo(new THREE.BoxGeometry(1.1, 6.2, 1.1));
    const railPostGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 1.45, 0.18));

    for (const span of BRIDGE_SPANS) {
      const cx = roadCenterX(span.centerZ);
      const isJungleWater = span.centerZ <= -1260;
      const isDesertWater = !isJungleWater && span.centerZ <= -620;
      const waterHex = isJungleWater ? 0x169c6d : isDesertWater ? 0x20b2aa : 0x3ea4d4;
      const emissiveHex = isJungleWater ? 0x08422d : isDesertWater ? 0x0a4a4c : 0x0b3a54;

      // River water ribbon
      const wMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: waterHex,
          roughness: 0.22,
          metalness: 0.15,
          transparent: true,
          opacity: 0.88,
        })
      );
      this.waterMaterials.push({ mat: wMat, emissiveHex });
      const water = new THREE.Mesh(waterGeo, wMat);
      water.rotation.x = -Math.PI / 2;
      water.position.set(cx, span.waterY, span.centerZ);
      this.scene.add(water);

      const bridgeGroup = new THREE.Group();

      // Stone abutments cleanly seated BELOW the asphalt road deck
      for (const endZ of [span.startZ, span.endZ]) {
        const ax = roadCenterX(endZ);
        const ab = new THREE.Mesh(abutmentGeo, stoneMat);
        ab.position.set(ax, span.deckY - 3.32, endZ);
        const slope = roadSlopeX(endZ);
        ab.rotation.y = Math.atan2(slope, -1);
        bridgeGroup.add(ab);
      }

      // Twin support piers down into riverbed
      const pierZs = [span.centerZ + 4.4, span.centerZ - 4.4];
      for (const pz of pierZs) {
        const px = roadCenterX(pz);
        const slope = roadSlopeX(pz);
        const len = Math.hypot(slope, -1);
        const nx = 1 / len;
        const nz = slope / len;
        for (const s of [-1, 1]) {
          const p = new THREE.Mesh(pierGeo, span.style === 'wood' ? woodDarkMat : stoneMat);
          p.position.set(px + nx * s * 2.1, span.deckY - 3.3, pz + nz * s * 2.1);
          bridgeGroup.add(p);
        }
      }

      // Deck side structure based on bridge style
      const segs = 8;
      const frameMat = span.style === 'wood' ? woodMat : span.style === 'steel' ? steelMat : archMat;
      const chordH = span.style === 'steel' ? 2.6 : 1.5;

      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const z = span.startZ + (span.endZ - span.startZ) * t;
        const x = roadCenterX(z);
        const slope = roadSlopeX(z);
        const len = Math.hypot(slope, -1);
        const nx = 1 / len;
        const nz = slope / len;
        const yaw = Math.atan2(slope, -1);

        // Vertical posts on both sides
        for (const s of [-1, 1]) {
          const ox = x + nx * s * (ROAD_HALF_WIDTH + 0.16);
          const oz = z + nz * s * (ROAD_HALF_WIDTH + 0.16);
          const post = new THREE.Mesh(railPostGeo, frameMat);
          post.scale.y = chordH / 1.45;
          post.position.set(ox, span.deckY + chordH * 0.5, oz);
          bridgeGroup.add(post);

          // Arch rib beneath deck for arch bridges
          if (span.style === 'arch' && i < segs) {
            const t2 = (i + 1) / segs;
            const z2 = span.startZ + (span.endZ - span.startZ) * t2;
            const x2 = roadCenterX(z2);
            const y1 = span.deckY - 0.5 - Math.pow((t - 0.5) * 2, 2) * 3.1;
            const y2 = span.deckY - 0.5 - Math.pow((t2 - 0.5) * 2, 2) * 3.1;
            const segLen = Math.hypot(x2 - x, y2 - y1, z2 - z);
            const beam = new THREE.Mesh(
              this.trackGeo(new THREE.BoxGeometry(0.45, 0.55, segLen + 0.12)),
              archMat
            );
            beam.position.set((x + x2) * 0.5 + nx * s * 2.1, (y1 + y2) * 0.5, (z + z2) * 0.5 + nz * s * 2.1);
            beam.lookAt(x2 + nx * s * 2.1, y2, z2 + nz * s * 2.1);
            bridgeGroup.add(beam);
          }

          // Top handrail & truss diagonal between segments
          if (i < segs) {
            const t2 = (i + 1) / segs;
            const z2 = span.startZ + (span.endZ - span.startZ) * t2;
            const x2 = roadCenterX(z2);
            const slope2 = roadSlopeX(z2);
            const len2 = Math.hypot(slope2, -1);
            const ox2 = x2 + (1 / len2) * s * (ROAD_HALF_WIDTH + 0.16);
            const oz2 = z2 + (slope2 / len2) * s * (ROAD_HALF_WIDTH + 0.16);

            const railLen = Math.hypot(ox2 - ox, oz2 - oz);
            const rail = new THREE.Mesh(
              this.trackGeo(new THREE.BoxGeometry(0.22, 0.22, railLen + 0.08)),
              frameMat
            );
            rail.position.set((ox + ox2) * 0.5, span.deckY + chordH, (oz + oz2) * 0.5);
            rail.lookAt(ox2, span.deckY + chordH, oz2);
            bridgeGroup.add(rail);

            // Diagonal truss strut for wood and steel bridges
            if (span.style !== 'arch') {
              const yA = i % 2 === 0 ? span.deckY + 0.15 : span.deckY + chordH;
              const yB = i % 2 === 0 ? span.deckY + chordH : span.deckY + 0.15;
              const dLen = Math.hypot(ox2 - ox, yB - yA, oz2 - oz);
              const diag = new THREE.Mesh(
                this.trackGeo(new THREE.BoxGeometry(0.16, 0.16, dLen)),
                frameMat
              );
              diag.position.set((ox + ox2) * 0.5, (yA + yB) * 0.5, (oz + oz2) * 0.5);
              diag.lookAt(ox2, yB, oz2);
              bridgeGroup.add(diag);
            }
          }
        }

        // Steel overhead cross-braces
        if (span.style === 'steel' && i % 2 === 1 && i < segs) {
          const overhead = new THREE.Mesh(
            this.trackGeo(new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2 + 0.5, 0.22, 0.22)),
            steelMat
          );
          overhead.position.set(x, span.deckY + chordH, z);
          overhead.rotation.y = yaw;
          bridgeGroup.add(overhead);
        }
      }

      this.scene.add(bridgeGroup);
    }
  }

  private buildMileposts() {
    const positions: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    for (let z = ROAD_START_Z + 4; z > ROAD_END_Z - 6; z -= 9) {
      if (findBridgeAt(z)) continue;
      const x = roadCenterX(z);
      const y = roadHeightY(z);
      const slope = roadSlopeX(z);
      const len = Math.hypot(slope, -1);
      const nx = 1 / len;
      const nz = slope / len;
      for (const s of [-1, 1]) {
        dummy.position.set(x + nx * s * (ROAD_HALF_WIDTH + 0.55), y + 0.42, z + nz * s * (ROAD_HALF_WIDTH + 0.55));
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        positions.push(dummy.matrix.clone());
      }
    }

    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.85, 0.18));
    const postMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.7 }));
    const inst = new THREE.InstancedMesh(postGeo, postMat, positions.length);
    positions.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    this.scene.add(inst);
  }

  private buildStations() {
    const padGeo = this.trackGeo(new THREE.CylinderGeometry(2.15, 2.38, 1.4, 10));
    const padTopGeo = this.trackGeo(new THREE.CylinderGeometry(2.0, 2.0, 0.16, 10));
    const padRimGeo = this.trackGeo(new THREE.TorusGeometry(2.04, 0.11, 8, 24));
    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.24, 3.05, 0.24));
    const frameGeo = this.trackGeo(new THREE.BoxGeometry(3.02, 2.36, 0.28));
    const roofEaveGeo = this.trackGeo(new THREE.BoxGeometry(3.42, 0.24, 0.72));
    const roofRidgeGeo = this.trackGeo(new THREE.BoxGeometry(3.16, 0.16, 0.42));
    const signPlaneGeo = this.trackGeo(new THREE.PlaneGeometry(2.74, 2.12));
    const hitboxGeo = this.trackGeo(new THREE.BoxGeometry(4.4, 5.4, 4.4));

    const starShape = createStarShape(0.46, 0.21);
    const starGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(starShape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 })
    );
    starGeo.center();

    const checkDiscGeo = this.trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 14));
    const lockBodyGeo = this.trackGeo(new THREE.BoxGeometry(0.68, 0.56, 0.28));
    const lockShackleGeo = this.trackGeo(new THREE.TorusGeometry(0.22, 0.065, 8, 14, Math.PI));

    const stoneMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xb7c2cc, roughness: 0.88, flatShading: true }));
    const padTopMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xede6d6, roughness: 0.86 }));
    const woodPostMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4527, roughness: 0.85 }));
    const frameMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4d5f, roughness: 0.6 }));
    const roofMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xc24936, roughness: 0.72, flatShading: true }));
    const goldMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf5b301, roughness: 0.3, metalness: 0.55 }));
    const checkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1ea065, roughness: 0.4 }));
    const whiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
    const lockGoldMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xd4a43a, roughness: 0.35, metalness: 0.65 }));
    const lockMetalMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x8d99a6, roughness: 0.3, metalness: 0.8 }));
    const hitboxMat = this.trackMat(new THREE.MeshBasicMaterial({ visible: false }));
    const walkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xcbc2ae, roughness: 0.9 }));

    for (let i = 0; i < LEVEL_STATIONS.length; i++) {
      const st = LEVEL_STATIONS[i];
      const status = this.computeStatus(i);
      const stars = this.progress[st.levelId]?.stars ?? 0;

      const group = new THREE.Group();
      group.position.set(st.padX, st.padY, st.padZ);

      // Plinth reaching firmly into ground or bridge edge
      const plinth = new THREE.Mesh(padGeo, stoneMat);
      plinth.position.y = -0.68;
      plinth.receiveShadow = !this.isSoftwareGl;
      group.add(plinth);

      // Plaza surface disc
      const top = new THREE.Mesh(padTopGeo, padTopMat);
      top.position.y = 0.04;
      top.receiveShadow = !this.isSoftwareGl;
      group.add(top);

      // Connector walkway linking plaza to the curved road
      const dx = st.roadX - st.padX;
      const dz = st.roadZ - st.padZ;
      const wLen = Math.max(1.2, Math.hypot(dx, dz) - 0.8);
      const walk = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.6, 0.22, wLen)), walkMat);
      walk.position.set(dx * 0.45, -0.06, dz * 0.45);
      walk.rotation.y = Math.atan2(dx, dz);
      group.add(walk);

      // Status glow ring around the plaza rim
      const padRingMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: status === 'completed' ? 0x1ea065 : status === 'unlocked' ? 0xe0533c : 0x7c8a98,
          emissive: status === 'unlocked' ? 0xe0533c : status === 'completed' ? 0x187d4f : 0x000000,
          emissiveIntensity: status === 'unlocked' ? 0.55 : status === 'completed' ? 0.2 : 0,
          roughness: 0.4,
        })
      );
      const padRing = new THREE.Mesh(padRimGeo, padRingMat);
      padRing.rotation.x = Math.PI / 2;
      padRing.position.y = 0.14;
      group.add(padRing);

      // Signboard group (gently turned toward camera)
      const signBoardGroup = new THREE.Group();
      signBoardGroup.rotation.y = st.signYaw;
      signBoardGroup.position.set(st.signX - st.padX, 0, st.signZ - st.padZ);
      group.add(signBoardGroup);

      // Two timber support posts
      const pL = new THREE.Mesh(postGeo, woodPostMat);
      pL.position.set(-1.12, 1.52, 0);
      const pR = new THREE.Mesh(postGeo, woodPostMat);
      pR.position.set(1.12, 1.52, 0);
      pL.castShadow = !this.isSoftwareGl;
      pR.castShadow = !this.isSoftwareGl;
      signBoardGroup.add(pL, pR);

      // Framed backing plate
      const frame = new THREE.Mesh(frameGeo, frameMat);
      frame.position.set(0, 2.55, 0);
      frame.castShadow = !this.isSoftwareGl;
      signBoardGroup.add(frame);

      // Straight horizontal alpine roof cap (never skewed or overlapping sign text)
      const roofEave = new THREE.Mesh(roofEaveGeo, roofMat);
      roofEave.position.set(0, 3.82, 0);
      roofEave.castShadow = !this.isSoftwareGl;
      const roofRidge = new THREE.Mesh(roofRidgeGeo, roofMat);
      roofRidge.position.set(0, 4.0, 0);
      signBoardGroup.add(roofEave, roofRidge);

      // Crisp CanvasTexture number plate (front & back so it's readable from any angle)
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      drawSignCanvas(canvas, st.levelNumber, status, stars);
      const signTex = new THREE.CanvasTexture(canvas);
      signTex.colorSpace = THREE.SRGBColorSpace;
      signTex.anisotropy = Math.min(4, this.maxAniso);
      this.disposables.textures.push(signTex);

      const signFaceMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: signTex,
          roughness: 0.45,
          metalness: 0.04,
        })
      );
      const frontFace = new THREE.Mesh(signPlaneGeo, signFaceMat);
      frontFace.position.set(0, 2.55, 0.155);
      signBoardGroup.add(frontFace);

      const backFace = new THREE.Mesh(signPlaneGeo, signFaceMat);
      backFace.position.set(0, 2.55, -0.155);
      backFace.rotation.y = Math.PI;
      signBoardGroup.add(backFace);

      // Floating 3D star emblem above completed sign
      const starGroup = new THREE.Group();
      starGroup.position.set(0, 4.95, 0);
      const starMesh = new THREE.Mesh(starGeo, goldMat);
      starGroup.add(starMesh);
      starGroup.visible = status === 'completed';
      signBoardGroup.add(starGroup);

      // Green checkmark medallion on upper right corner when completed
      const checkGroup = new THREE.Group();
      checkGroup.position.set(1.42, 3.55, 0.24);
      const cDisc = new THREE.Mesh(checkDiscGeo, checkMat);
      cDisc.rotation.x = Math.PI / 2;
      const tick1 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.12, 0.28, 0.08)), whiteMat);
      tick1.position.set(-0.1, -0.05, 0.09);
      tick1.rotation.z = 0.72;
      const tick2 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.12, 0.46, 0.08)), whiteMat);
      tick2.position.set(0.1, 0.04, 0.09);
      tick2.rotation.z = -0.68;
      checkGroup.add(cDisc, tick1, tick2);
      checkGroup.visible = status === 'completed';
      signBoardGroup.add(checkGroup);

      // 3D padlock mounted on locked signs
      const lockGroup = new THREE.Group();
      lockGroup.position.set(0, 1.38, 0.3);
      const lBody = new THREE.Mesh(lockBodyGeo, lockGoldMat);
      const lShackle = new THREE.Mesh(lockShackleGeo, lockMetalMat);
      lShackle.position.y = 0.27;
      lockGroup.add(lBody, lShackle);
      lockGroup.visible = status === 'locked';
      signBoardGroup.add(lockGroup);

      // Raycast hitbox
      const hitbox = new THREE.Mesh(hitboxGeo, hitboxMat);
      hitbox.position.set(0, 2.5, 0);
      hitbox.userData = { levelIndex: i };
      group.add(hitbox);
      this.hitboxes.push(hitbox);

      this.scene.add(group);
      this.stationNodes.push({
        station: st,
        group,
        signBoardGroup,
        signFaceMat,
        signTex,
        hitbox,
        padRingMat,
        padRing,
        starGroup,
        checkGroup,
        lockGroup,
        status,
        stars,
        unlockAnim: 0,
        hoverScale: 1,
      });
    }
  }

  private buildSecretTrail() {
    const pillarGeo = this.trackGeo(new THREE.BoxGeometry(0.46, 2.2, 0.46));
    const capGeo = this.trackGeo(new THREE.ConeGeometry(0.42, 0.55, 4));
    const emberGeo = this.trackGeo(new THREE.OctahedronGeometry(0.22, 0));
    const spikeGeo = this.trackGeo(new THREE.ConeGeometry(1.15, 5.2, 5));
    const darkStoneMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x26212b, roughness: 0.9, flatShading: true }));
    const obsidianMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x17121c, roughness: 0.45, metalness: 0.25, flatShading: true }));

    // Flickering stone ember lanterns leading the curious player far behind Level 1
    for (let z = 24; z <= SECRET_ROAD_START_Z - 18; z += 14) {
      const rx = roadCenterX(z);
      const ry = roadHeightY(z);
      const slope = roadSlopeX(z);
      const len = Math.hypot(slope, -1);
      const nx = 1 / len;
      const nz = slope / len;
      for (const s of [-1, 1]) {
        const px = rx + nx * s * (ROAD_HALF_WIDTH + 0.95);
        const pz = z + nz * s * (ROAD_HALF_WIDTH + 0.95);
        const pillar = new THREE.Mesh(pillarGeo, darkStoneMat);
        pillar.position.set(px, ry + 0.95, pz);
        this.scene.add(pillar);

        const cap = new THREE.Mesh(capGeo, obsidianMat);
        cap.position.set(px, ry + 2.35, pz);
        cap.rotation.y = Math.PI / 4;
        this.scene.add(cap);

        const emberMat = this.trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xff5a36,
            emissive: 0xdc2626,
            emissiveIntensity: 1.4,
            roughness: 0.25,
          })
        );
        const ember = new THREE.Mesh(emberGeo, emberMat);
        ember.position.set(px, ry + 1.85, pz);
        this.scene.add(ember);
        this.secretBeaconMats.push(emberMat);
      }
    }

    // Obsidian rock monolith spires lining the rear volcanic corridor
    const rng = seededRng(66613);
    for (let z = 30; z <= SECRET_ROAD_START_Z + 12; z += 9) {
      const rx = roadCenterX(z);
      for (const s of [-1, 1]) {
        const offset = 9.5 + rng() * 18;
        const x = rx + s * offset;
        const zz = z + (rng() - 0.5) * 4;
        if (Math.hypot(x - SECRET_STATION.padX, zz - SECRET_STATION.padZ) < 6.5) continue;
        const y = groundHeightAt(x, zz);
        const spire = new THREE.Mesh(spikeGeo, obsidianMat);
        const sc = 0.7 + rng() * 1.1;
        spire.scale.set(sc * 0.9, sc * (1.1 + rng() * 0.8), sc * 0.9);
        spire.position.set(x, y + sc * 1.2 - 0.8, zz);
        spire.rotation.set((rng() - 0.5) * 0.2, rng() * Math.PI, (rng() - 0.5) * 0.25);
        this.scene.add(spire);
      }
    }

    // Secret Level -1 Obsidian & Crimson Shrine
    const st = SECRET_STATION;
    const p = this.progress[st.levelId];
    this.secretCompleted = Boolean(p?.completed);
    this.secretStars = p?.stars ?? 0;

    const group = new THREE.Group();
    group.position.set(st.padX, st.padY + 0.34, st.padZ);

    const plinth = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(2.65, 3.05, 1.8, 8)), obsidianMat);
    plinth.position.y = -0.82;
    group.add(plinth);

    const padTop = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(2.45, 2.45, 0.18, 8)), darkStoneMat);
    padTop.position.y = 0.06;
    group.add(padTop);

    const dx = st.roadX - st.padX;
    const dz = st.roadZ - st.padZ;
    const wLen = Math.max(1.4, Math.hypot(dx, dz) - 0.8);
    const walk = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.9, 0.24, wLen)), obsidianMat);
    walk.position.set(dx * 0.45, -0.05, dz * 0.45);
    walk.rotation.y = Math.atan2(dx, dz);
    group.add(walk);

    this.secretPadRingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.secretCompleted ? 0xf59e0b : 0xef4444,
        emissive: this.secretCompleted ? 0xd97706 : 0xdc2626,
        emissiveIntensity: 1.15,
        roughness: 0.3,
      })
    );
    const padRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(2.48, 0.14, 10, 28)), this.secretPadRingMat);
    padRing.rotation.x = Math.PI / 2;
    padRing.position.y = 0.2;
    group.add(padRing);

    const boardGroup = new THREE.Group();
    boardGroup.rotation.y = st.signYaw;
    boardGroup.position.set(st.signX - st.padX, 0, st.signZ - st.padZ);
    group.add(boardGroup);
    this.secretSignBoardGroup = boardGroup;

    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 3.6, 0.32));
    const pL = new THREE.Mesh(postGeo, obsidianMat);
    pL.position.set(-1.32, 1.75, 0);
    const pR = new THREE.Mesh(postGeo, obsidianMat);
    pR.position.set(1.32, 1.75, 0);
    boardGroup.add(pL, pR);

    const frame = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.46, 2.7, 0.34)), obsidianMat);
    frame.position.set(0, 2.85, 0);
    boardGroup.add(frame);

    const archTop = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.92, 0.3, 0.85)), darkStoneMat);
    archTop.position.set(0, 4.3, 0);
    const hornL = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.28, 0.95, 4)), obsidianMat);
    hornL.position.set(-1.75, 4.82, 0);
    const hornR = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.28, 0.95, 4)), obsidianMat);
    hornR.position.set(1.75, 4.82, 0);
    boardGroup.add(archTop, hornL, hornR);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    drawSecretSignCanvas(canvas, this.secretCompleted, this.secretStars);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, this.maxAniso);
    this.disposables.textures.push(tex);
    this.secretSignTex = tex;

    const faceMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissive: new THREE.Color(0x3b0a0a),
        emissiveMap: tex,
        emissiveIntensity: 0.45,
        roughness: 0.35,
      })
    );
    const planeGeo = this.trackGeo(new THREE.PlaneGeometry(3.12, 2.42));
    const front = new THREE.Mesh(planeGeo, faceMat);
    front.position.set(0, 2.85, 0.185);
    const back = new THREE.Mesh(planeGeo, faceMat);
    back.position.set(0, 2.85, -0.185);
    back.rotation.y = Math.PI;
    boardGroup.add(front, back);

    // Floating glowing crimson crystal above the -1 shrine
    const crystalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.secretCompleted ? 0xfbbf24 : 0xef4444,
        emissive: this.secretCompleted ? 0xd97706 : 0xb91c1c,
        emissiveIntensity: 1.35,
        roughness: 0.2,
        metalness: 0.35,
      })
    );
    const crystal = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.56, 0)), crystalMat);
    crystal.scale.set(0.85, 1.35, 0.85);
    crystal.position.set(0, 5.55, 0);
    boardGroup.add(crystal);
    this.secretCrystal = crystal;

    // Large raycast hitbox targeting index -1
    const hitbox = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(5.2, 6.2, 5.2)),
      this.trackMat(new THREE.MeshBasicMaterial({ visible: false }))
    );
    hitbox.position.set(0, 2.8, 0);
    hitbox.userData = { levelIndex: -1 };
    group.add(hitbox);
    this.hitboxes.push(hitbox);

    // Dead-end monolith gate right past the secret station so players know they hit the abyss edge
    const endZ = SECRET_ROAD_START_Z + 4;
    const endX = roadCenterX(endZ);
    const endY = roadHeightY(endZ);
    const gateL = new THREE.Mesh(spikeGeo, obsidianMat);
    gateL.position.set(endX - 4.2, endY + 2.1, endZ);
    const gateR = new THREE.Mesh(spikeGeo, obsidianMat);
    gateR.position.set(endX + 4.2, endY + 2.1, endZ);
    this.scene.add(gateL, gateR);

    this.scene.add(group);
  }

  private buildScenery() {
    const rng = seededRng(202604);
    const pineMatrices: THREE.Matrix4[] = [];
    const pineColors: THREE.Color[] = [];
    const cactusMatrices: THREE.Matrix4[] = [];
    const cactusColors: THREE.Color[] = [];
    const desertPalmMatrices: THREE.Matrix4[] = [];
    const desertPalmColors: THREE.Color[] = [];
    const jungleMatrices: THREE.Matrix4[] = [];
    const jungleColors: THREE.Color[] = [];
    const rockMatrices: THREE.Matrix4[] = [];
    const rockColors: THREE.Color[] = [];

    const dummy = new THREE.Object3D();
    const grassTmp = new THREE.Color();
    const hillTmp = new THREE.Color();

    for (let z = ROAD_START_Z + 18; z > ROAD_END_Z - 26; z -= 3.6) {
      const rx = roadCenterX(z);
      sampleBiome(z, grassTmp, hillTmp);

      // 2 flora clusters per side
      for (const side of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const offset = 10.5 + rng() * 38;
          const x = rx + side * offset;
          const zz = z + (rng() - 0.5) * 3.0;
          const y = groundHeightAt(x, zz);
          let inRiver = false;
          for (let bi = 0; bi < BRIDGE_SPANS.length; bi++) {
            const b = BRIDGE_SPANS[bi];
            if (Math.abs(zz - b.centerZ) < 13.8) {
              inRiver = true;
              break;
            }
          }
          if (inRiver) continue;

          // Keep clear of station plazas
          let tooClose = false;
          const approxIdx = Math.round(-zz / LEVEL_SPACING);
          for (let j = Math.max(0, approxIdx - 1); j <= Math.min(TOTAL_LOBBY_LEVELS - 1, approxIdx + 1); j++) {
            const st = LEVEL_STATIONS[j];
            if (Math.hypot(x - st.padX, zz - st.padZ) < 4.5) {
              tooClose = true;
              break;
            }
          }
          if (tooClose) continue;

          const s = 0.8 + rng() * 0.95;
          dummy.position.set(x, y - 0.12, zz);
          dummy.rotation.set(0, rng() * Math.PI * 2, 0);
          dummy.scale.set(s, s * (0.9 + rng() * 0.35), s);
          dummy.updateMatrix();

          const chapterIdx = Math.max(
            0,
            Math.min(CHAPTER_BIOMES.length - 1, Math.floor(Math.max(0, -zz / LEVEL_SPACING) / 10))
          );
          const tc = new THREE.Color(CHAPTER_BIOMES[chapterIdx].tree);
          tc.offsetHSL((rng() - 0.5) * 0.04, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.07);

          if (chapterIdx >= 20) {
            // Jungle broadleaf canopy
            jungleMatrices.push(dummy.matrix.clone());
            jungleColors.push(tc);
          } else if (chapterIdx >= 10) {
            // Desert: mix of Saguaro cacti and desert oasis palms
            if (rng() > 0.32) {
              cactusMatrices.push(dummy.matrix.clone());
              cactusColors.push(tc);
            } else {
              desertPalmMatrices.push(dummy.matrix.clone());
              desertPalmColors.push(tc);
            }
          } else {
            // Classic alpine pines
            pineMatrices.push(dummy.matrix.clone());
            pineColors.push(tc);
          }
        }

        // Occasional rock cluster (outside river water)
        if (rng() > 0.55) {
          const offset = 8.5 + rng() * 28;
          const x = rx + side * offset;
          const zz = z + (rng() - 0.5) * 2.5;
          let inRiver = false;
          for (let bi = 0; bi < BRIDGE_SPANS.length; bi++) {
            if (Math.abs(zz - BRIDGE_SPANS[bi].centerZ) < 11.5) {
              inRiver = true;
              break;
            }
          }
          if (inRiver) continue;
          const y = groundHeightAt(x, zz);
          const s = 0.55 + rng() * 1.15;
          dummy.position.set(x, y - 0.18, zz);
          dummy.rotation.set(rng() * 0.5, rng() * Math.PI, rng() * 0.5);
          dummy.scale.set(s * 1.25, s * 0.72, s);
          dummy.updateMatrix();
          rockMatrices.push(dummy.matrix.clone());

          const chapterIdx = Math.max(
            0,
            Math.min(CHAPTER_BIOMES.length - 1, Math.floor(Math.max(0, -zz / LEVEL_SPACING) / 10))
          );
          const rc = new THREE.Color(
            chapterIdx >= 20 ? 0x4b6352 : chapterIdx >= 10 ? 0xb9653b : 0x8a95a1
          );
          rc.offsetHSL((rng() - 0.5) * 0.02, 0, (rng() - 0.5) * 0.06);
          rockColors.push(rc);
        }
      }
    }

    const trunkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x6f4a2b, roughness: 0.92 }));
    const foliageMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }));

    // 1. Classic 3-part pine trees
    if (pineMatrices.length > 0) {
      const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 1.35, 6));
      trunkGeo.translate(0, 0.68, 0);
      const coneLowGeo = this.trackGeo(new THREE.ConeGeometry(1.35, 2.35, 7));
      coneLowGeo.translate(0, 2.1, 0);
      const coneHighGeo = this.trackGeo(new THREE.ConeGeometry(0.95, 1.9, 7));
      coneHighGeo.translate(0, 3.35, 0);

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pineMatrices.length);
      const conesLow = new THREE.InstancedMesh(coneLowGeo, foliageMat, pineMatrices.length);
      const conesHigh = new THREE.InstancedMesh(coneHighGeo, foliageMat, pineMatrices.length);

      pineMatrices.forEach((m, i) => {
        trunks.setMatrixAt(i, m);
        conesLow.setMatrixAt(i, m);
        conesHigh.setMatrixAt(i, m);
        conesLow.setColorAt(i, pineColors[i]);
        conesHigh.setColorAt(i, pineColors[i].clone().offsetHSL(0, 0, 0.06));
      });
      trunks.instanceMatrix.needsUpdate = true;
      conesLow.instanceMatrix.needsUpdate = true;
      conesHigh.instanceMatrix.needsUpdate = true;
      if (conesLow.instanceColor) conesLow.instanceColor.needsUpdate = true;
      if (conesHigh.instanceColor) conesHigh.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      conesLow.computeBoundingSphere();
      conesHigh.computeBoundingSphere();
      this.scene.add(trunks, conesLow, conesHigh);
    }

    // 2. Desert Saguaro Cacti (ribbed column + two side arms)
    if (cactusMatrices.length > 0) {
      const stemGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 3.1, 7));
      stemGeo.translate(0, 1.55, 0);
      const armLGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.21, 1.35, 6));
      armLGeo.translate(-0.52, 2.15, 0);
      const armRGeo = this.trackGeo(new THREE.CylinderGeometry(0.17, 0.2, 1.1, 6));
      armRGeo.translate(0.48, 1.8, 0);

      const stems = new THREE.InstancedMesh(stemGeo, foliageMat, cactusMatrices.length);
      const armsL = new THREE.InstancedMesh(armLGeo, foliageMat, cactusMatrices.length);
      const armsR = new THREE.InstancedMesh(armRGeo, foliageMat, cactusMatrices.length);

      cactusMatrices.forEach((m, i) => {
        stems.setMatrixAt(i, m);
        armsL.setMatrixAt(i, m);
        armsR.setMatrixAt(i, m);
        stems.setColorAt(i, cactusColors[i]);
        armsL.setColorAt(i, cactusColors[i]);
        armsR.setColorAt(i, cactusColors[i]);
      });
      stems.instanceMatrix.needsUpdate = true;
      armsL.instanceMatrix.needsUpdate = true;
      armsR.instanceMatrix.needsUpdate = true;
      if (stems.instanceColor) stems.instanceColor.needsUpdate = true;
      if (armsL.instanceColor) armsL.instanceColor.needsUpdate = true;
      if (armsR.instanceColor) armsR.instanceColor.needsUpdate = true;
      stems.computeBoundingSphere();
      armsL.computeBoundingSphere();
      armsR.computeBoundingSphere();
      this.scene.add(stems, armsL, armsR);
    }

    // 3. Desert Date Palms
    if (desertPalmMatrices.length > 0) {
      const pTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.16, 0.26, 2.9, 6));
      pTrunkGeo.translate(0, 1.45, 0);
      const pCrownGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.15, 0));
      pCrownGeo.scale(1.35, 0.48, 1.35);
      pCrownGeo.translate(0, 3.05, 0);

      const pTrunks = new THREE.InstancedMesh(pTrunkGeo, trunkMat, desertPalmMatrices.length);
      const pCrowns = new THREE.InstancedMesh(pCrownGeo, foliageMat, desertPalmMatrices.length);

      desertPalmMatrices.forEach((m, i) => {
        pTrunks.setMatrixAt(i, m);
        pCrowns.setMatrixAt(i, m);
        pCrowns.setColorAt(i, desertPalmColors[i]);
      });
      pTrunks.instanceMatrix.needsUpdate = true;
      pCrowns.instanceMatrix.needsUpdate = true;
      if (pCrowns.instanceColor) pCrowns.instanceColor.needsUpdate = true;
      pTrunks.computeBoundingSphere();
      pCrowns.computeBoundingSphere();
      this.scene.add(pTrunks, pCrowns);
    }

    // 4. Jungle Tropical Broadleaf Trees
    if (jungleMatrices.length > 0) {
      const jTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 0.4, 2.25, 6));
      jTrunkGeo.translate(0, 1.12, 0);
      const jCanopyLowGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.45, 1));
      jCanopyLowGeo.scale(1.35, 0.72, 1.35);
      jCanopyLowGeo.translate(0, 2.75, 0);
      const jCanopyTopGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.05, 1));
      jCanopyTopGeo.scale(1.2, 0.78, 1.2);
      jCanopyTopGeo.translate(0.25, 3.65, -0.15);

      const jTrunks = new THREE.InstancedMesh(jTrunkGeo, trunkMat, jungleMatrices.length);
      const jLow = new THREE.InstancedMesh(jCanopyLowGeo, foliageMat, jungleMatrices.length);
      const jTop = new THREE.InstancedMesh(jCanopyTopGeo, foliageMat, jungleMatrices.length);

      jungleMatrices.forEach((m, i) => {
        jTrunks.setMatrixAt(i, m);
        jLow.setMatrixAt(i, m);
        jTop.setMatrixAt(i, m);
        jLow.setColorAt(i, jungleColors[i]);
        jTop.setColorAt(i, jungleColors[i].clone().offsetHSL(0.02, 0.04, 0.07));
      });
      jTrunks.instanceMatrix.needsUpdate = true;
      jLow.instanceMatrix.needsUpdate = true;
      jTop.instanceMatrix.needsUpdate = true;
      if (jLow.instanceColor) jLow.instanceColor.needsUpdate = true;
      if (jTop.instanceColor) jTop.instanceColor.needsUpdate = true;
      jTrunks.computeBoundingSphere();
      jLow.computeBoundingSphere();
      jTop.computeBoundingSphere();
      this.scene.add(jTrunks, jLow, jTop);
    }

    // 5. Biome-tinted instanced boulders
    const rockGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.05, 0));
    const rockMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }));
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockMatrices.length);
    rockMatrices.forEach((m, i) => {
      rocks.setMatrixAt(i, m);
      rocks.setColorAt(i, rockColors[i]);
    });
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    this.scene.add(rocks);
  }

  private buildLandmarks() {
    // Chapter milestone landmarks (every 10 levels): cottages, desert pyramids, jungle temples
    const wallGeo = this.trackGeo(new THREE.BoxGeometry(3.4, 2.3, 2.9));
    const roofGeo = this.trackGeo(new THREE.ConeGeometry(2.85, 1.85, 4));
    const wallMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf7efe0, roughness: 0.85 }));
    const doorMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4125, roughness: 0.8 }));

    const desertBaseGeo = this.trackGeo(new THREE.BoxGeometry(4.4, 1.1, 4.4));
    const desertMidGeo = this.trackGeo(new THREE.BoxGeometry(3.0, 1.1, 3.0));
    const desertCapGeo = this.trackGeo(new THREE.ConeGeometry(1.9, 1.6, 4));
    const desertStoneMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xdfba79, roughness: 0.88, flatShading: true }));

    const templeStep1Geo = this.trackGeo(new THREE.BoxGeometry(4.6, 1.0, 4.6));
    const templeStep2Geo = this.trackGeo(new THREE.BoxGeometry(3.3, 1.0, 3.3));
    const templeTopGeo = this.trackGeo(new THREE.BoxGeometry(2.0, 1.25, 2.0));
    const templeStoneMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x566e5d, roughness: 0.9, flatShading: true }));

    for (let ch = 0; ch < CHAPTER_BIOMES.length; ch++) {
      const idx = ch * 10;
      const st = LEVEL_STATIONS[idx];
      const side = st.side === 1 ? -1 : 1;
      const cx = st.roadX + side * 12.5;
      const cz = st.roadZ - 2.2;
      const cy = groundHeightAt(cx, cz);

      const group = new THREE.Group();
      group.position.set(cx, cy - 0.15, cz);
      group.rotation.y = side === 1 ? -0.45 : 0.45;
      const rMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: CHAPTER_BIOMES[ch].accent, roughness: 0.72, flatShading: true })
      );

      if (ch >= 20) {
        // Jungle stepped temple
        const s1 = new THREE.Mesh(templeStep1Geo, templeStoneMat);
        s1.position.y = 0.5;
        const s2 = new THREE.Mesh(templeStep2Geo, templeStoneMat);
        s2.position.y = 1.5;
        const top = new THREE.Mesh(templeTopGeo, rMat);
        top.position.y = 2.6;
        group.add(s1, s2, top);
      } else if (ch >= 10) {
        // Desert stepped sandstone pyramid
        const b1 = new THREE.Mesh(desertBaseGeo, desertStoneMat);
        b1.position.y = 0.55;
        const b2 = new THREE.Mesh(desertMidGeo, desertStoneMat);
        b2.position.y = 1.65;
        const cap = new THREE.Mesh(desertCapGeo, rMat);
        cap.position.y = 3.0;
        cap.rotation.y = Math.PI / 4;
        group.add(b1, b2, cap);
      } else {
        // Cozy alpine cottage
        const walls = new THREE.Mesh(wallGeo, wallMat);
        walls.position.y = 1.15;
        const roof = new THREE.Mesh(roofGeo, rMat);
        roof.position.y = 3.1;
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.05, 1, 0.9);
        const door = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.65, 1.15, 0.12)), doorMat);
        door.position.set(0, 0.58, 1.48);
        group.add(walls, roof, door);
      }

      this.scene.add(group);
    }
  }

  private buildClouds() {
    const rng = seededRng(777);
    const cloudMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.95,
        metalness: 0,
      })
    );
    const puffGeo = this.trackGeo(new THREE.IcosahedronGeometry(1.0, 1));

    for (let z = ROAD_START_Z + 12; z > ROAD_END_Z - 40; z -= 24) {
      for (let side of [-1, 1]) {
        if (rng() > 0.7) continue;
        const g = new THREE.Group();
        const puffs = 3 + Math.floor(rng() * 2);
        for (let p = 0; p < puffs; p++) {
          const m = new THREE.Mesh(puffGeo, cloudMat);
          const s = 2.6 + rng() * 1.9;
          m.scale.set(s * 1.35, s * 0.62, s);
          m.position.set((p - 1.2) * 3.1, (rng() - 0.5) * 1.0, (rng() - 0.5) * 1.6);
          g.add(m);
        }
        const bx = roadCenterX(z) + side * (22 + rng() * 34);
        g.position.set(bx, 31 + rng() * 14, z + (rng() - 0.5) * 10);
        this.scene.add(g);
        this.cloudGroups.push({ group: g, baseX: bx, speed: 0.4 + rng() * 0.4, phase: rng() * Math.PI * 2 });
      }
    }
  }

  private buildAdventurerCar(): THREE.Group {
    const car = new THREE.Group();
    const bodyMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xe0533c, roughness: 0.35, metalness: 0.15 }));
    const cabinMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xdff1ff, roughness: 0.25, metalness: 0.3 }));
    const wheelMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x26323d, roughness: 0.8 }));
    const roofMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfaf7ef, roughness: 0.5 }));
    const lampMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xfff3a8 }));

    const chassis = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.5, 0.58, 2.75)), bodyMat);
    chassis.position.y = 0.58;
    const cabin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.28, 0.54, 1.45)), cabinMat);
    cabin.position.set(0, 1.08, 0.12);
    const roof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.32, 0.12, 1.48)), roofMat);
    roof.position.set(0, 1.38, 0.12);
    car.add(chassis, cabin, roof);

    const wheelGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12));
    wheelGeo.rotateZ(Math.PI / 2);
    for (const wx of [-0.76, 0.76]) {
      for (const wz of [-0.82, 0.82]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wx, 0.32, wz);
        car.add(w);
      }
    }

    const lampGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 8, 8));
    for (const lx of [-0.46, 0.46]) {
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(lx, 0.62, -1.39);
      car.add(lamp);
    }
    return car;
  }

  private computeStatus(index: number): StationStatus {
    const st = LEVEL_STATIONS[index];
    if (this.progress[st.levelId]?.completed) return 'completed';
    if (isLevelUnlocked(index, this.progress)) return 'unlocked';
    return 'locked';
  }

  private setStationLockedVisually(index: number) {
    const node = this.stationNodes[index];
    if (!node) return;
    node.status = 'locked';
    drawSignCanvas(node.signTex.image as HTMLCanvasElement, node.station.levelNumber, 'locked', 0);
    node.signTex.needsUpdate = true;
    node.lockGroup.visible = true;
    node.lockGroup.scale.setScalar(1);
    node.lockGroup.position.y = 1.38;
    node.starGroup.visible = false;
    node.checkGroup.visible = false;
    node.padRingMat.color.setHex(0x7c8a98);
    node.padRingMat.emissive.setHex(0x000000);
    node.padRingMat.emissiveIntensity = 0;
  }

  private updateStationVisual(index: number) {
    const node = this.stationNodes[index];
    if (!node) return;
    const status = this.computeStatus(index);
    const stars = this.progress[node.station.levelId]?.stars ?? 0;
    if (node.status === status && node.stars === stars) return;

    node.status = status;
    node.stars = stars;
    drawSignCanvas(node.signTex.image as HTMLCanvasElement, node.station.levelNumber, status, stars);
    node.signTex.needsUpdate = true;

    node.starGroup.visible = status === 'completed';
    node.checkGroup.visible = status === 'completed';
    node.lockGroup.visible = status === 'locked';
    node.lockGroup.scale.setScalar(1);
    node.lockGroup.position.y = 1.38;
    node.padRingMat.color.setHex(
      status === 'completed' ? 0x1ea065 : status === 'unlocked' ? 0xe0533c : 0x7c8a98
    );
    node.padRingMat.emissive.setHex(
      status === 'unlocked' ? 0xe0533c : status === 'completed' ? 0x187d4f : 0x000000
    );
    node.padRingMat.emissiveIntensity = status === 'unlocked' ? 0.55 : status === 'completed' ? 0.2 : 0;
  }

  private emitUnlockSparks(x: number, y: number, z: number) {
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(this.sparkGeo, this.sparkMat);
      m.position.set(x, y + 2.8, z);
      const angle = (i / 24) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 2.6 + Math.random() * 3.8;
      const vel = new THREE.Vector3(Math.cos(angle) * spd, 4.2 + Math.random() * 3.6, Math.sin(angle) * spd);
      this.scene.add(m);
      this.sparkParticles.push({ mesh: m, vel, life: 0, maxLife: 0.9 + Math.random() * 0.45 });
    }
  }

  public setProgress(nextProgress: Record<string, LevelProgress>, newlyUnlockedIndex?: number | null) {
    this.progress = nextProgress;
    for (let i = 0; i < this.stationNodes.length; i++) {
      if (newlyUnlockedIndex != null && i === newlyUnlockedIndex) continue;
      this.updateStationVisual(i);
    }
    const highest = getHighestUnlockedIndex(this.progress);
    this.carTargetZ = LEVEL_STATIONS[highest].roadZ + 2.6;

    if (newlyUnlockedIndex != null && newlyUnlockedIndex >= 0 && newlyUnlockedIndex < this.stationNodes.length) {
      this.setStationLockedVisually(newlyUnlockedIndex);
      this.unlockQueue.push(newlyUnlockedIndex);
    }

    const sp = nextProgress[SECRET_STATION.levelId];
    const nextSecComp = Boolean(sp?.completed);
    const nextSecStars = sp?.stars ?? 0;
    if (this.secretSignTex && (nextSecComp !== this.secretCompleted || nextSecStars !== this.secretStars)) {
      this.secretCompleted = nextSecComp;
      this.secretStars = nextSecStars;
      drawSecretSignCanvas(this.secretSignTex.image as HTMLCanvasElement, nextSecComp, nextSecStars);
      this.secretSignTex.needsUpdate = true;
    }
  }

  public setTitleMode(isTitle: boolean) {
    this.isTitleMode = isTitle;
  }

  public setSelectedLevel(index: number | null) {
    this.selectedIndex = index;
    if (index != null) {
      this.focusLevel(index);
    }
  }

  public focusLevel(index: number) {
    if (index === -1) {
      this.targetCamZ = SECRET_STATION.roadZ;
      this.targetCamOffsetX = SECRET_STATION.side * 1.4;
      return;
    }
    const clamped = Math.max(0, Math.min(TOTAL_LOBBY_LEVELS - 1, index));
    const st = LEVEL_STATIONS[clamped];
    this.targetCamZ = st.roadZ;
    this.targetCamOffsetX = st.side * 1.4;
  }

  public focusChapter(chapterIndex: number) {
    const idx = Math.max(0, Math.min(CHAPTER_BIOMES.length - 1, chapterIndex)) * 10;
    this.focusLevel(idx);
  }

  public jumpToCurrent() {
    this.focusLevel(getHighestUnlockedIndex(this.progress));
  }

  public getCameraDistance(): number {
    return Math.hypot(this.fixedCamElev, this.fixedCamBackZ);
  }

  public getCameraLevelApprox(): number {
    return Math.max(1, Math.min(TOTAL_LOBBY_LEVELS, Math.round(-this.targetCamZ / LEVEL_SPACING) + 1));
  }

  private updateCarTransform() {
    const x = roadCenterX(this.carZ);
    const y = roadHeightY(this.carZ) + 0.08;
    const slope = roadSlopeX(this.carZ);
    this.carGroup.position.set(x, y, this.carZ);
    this.carGroup.rotation.y = Math.atan2(-slope, 1);
  }

  private updateCameraImmediate() {
    const lookZ = this.camZ - 6;
    const lookX = roadCenterX(lookZ) + this.camOffsetX * 0.4;
    const lookY = roadHeightY(lookZ) + 1.4;

    const camX = roadCenterX(this.camZ + this.fixedCamBackZ * 0.25) + this.camOffsetX + 2.8;
    const camY = roadHeightY(this.camZ) + this.fixedCamElev;

    this.camera.position.set(camX, camY, this.camZ + this.fixedCamBackZ);
    this.camera.lookAt(lookX, lookY, lookZ);
  }

  private onPointerDown = (e: PointerEvent) => {
    this.activePointers.add(e.pointerId);
    if (this.activePointers.size > 1) {
      // Disable multi-touch / pinch gestures
      this.isDragging = false;
      this.dragMoved = false;
      return;
    }
    if (this.isTitleMode) return;
    this.isDragging = true;
    this.dragMoved = false;
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
    this.renderer.domElement.setPointerCapture?.(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.activePointers.size > 1) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

    if (this.isDragging) {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      if (Math.hypot(dx, dy) > 6) this.dragMoved = true;

      if (this.dragMoved) {
        const panScale = 0.16;
        this.targetCamZ = Math.max(ROAD_END_Z + 18, Math.min(SECRET_STATION.roadZ + 10, this.targetCamZ - dy * panScale));
        this.targetCamOffsetX = Math.max(-18, Math.min(18, this.targetCamOffsetX - dx * panScale * 0.55));
        this.pointerDownPos.x = e.clientX;
        this.pointerDownPos.y = e.clientY;
      }
      return;
    }

    if (!this.isTitleMode) {
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.hitboxes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.levelIndex as number;
        this.hoveredIndex = idx;
        this.renderer.domElement.style.cursor = 'pointer';
      } else {
        this.hoveredIndex = null;
        this.renderer.domElement.style.cursor = 'grab';
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    this.activePointers.delete(e.pointerId);
    if (!this.isDragging) return;
    this.isDragging = false;
    this.renderer.domElement.releasePointerCapture?.(e.pointerId);

    if (!this.dragMoved && !this.isTitleMode) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.hitboxes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.levelIndex as number;
        this.selectedIndex = idx;
        this.focusLevel(idx);
        this.callbacks.onSelectLevel(idx);
      }
    }
  };

  private onWheel = (e: WheelEvent) => {
    // Zooming via mousewheel or trackpad pinch is strictly disabled
    e.preventDefault();
  };

  private onTouchGuard = (e: TouchEvent) => {
    if (e.touches.length > 1) {
      e.preventDefault();
    }
  };

  private onGestureGuard = (e: Event) => {
    e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.isTitleMode) return;
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
      this.keysHeld.add(k);
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.key.toLowerCase());
  };

  private onResize = () => {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private bindEvents() {
    const el = this.renderer.domElement;
    el.style.cursor = 'grab';
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('touchstart', this.onTouchGuard, { passive: false });
    el.addEventListener('touchmove', this.onTouchGuard, { passive: false });
    el.addEventListener('gesturestart', this.onGestureGuard);
    el.addEventListener('gesturechange', this.onGestureGuard);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private afterDraw() {
    if (this.disposed) return;
    if (!this.isSoftwareGl) {
      this.scheduleNextFrame();
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const hasFence = typeof gl.fenceSync === 'function';
    const sync = hasFence ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (sync) gl.flush();
    const wait = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      if (sync && gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.UNSIGNALED) {
        this.paceTimer = window.setTimeout(wait, 16);
        return;
      }
      if (sync) gl.deleteSync(sync);
      this.paceTimer = window.setTimeout(() => this.scheduleNextFrame(), 65);
    };
    this.paceTimer = window.setTimeout(wait, 16);
  }

  private tick = (now: number) => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.worldTime += dt;

    // Gentle title sweep or keyboard glide (never changes camera distance/zoom)
    if (this.isTitleMode) {
      this.targetCamZ = -18 + Math.sin(this.worldTime * 0.14) * 14;
    } else {
      const moveSpeed = 34;
      if (this.keysHeld.has('arrowup') || this.keysHeld.has('w')) {
        this.targetCamZ = Math.max(ROAD_END_Z + 18, this.targetCamZ - moveSpeed * dt);
      }
      if (this.keysHeld.has('arrowdown') || this.keysHeld.has('s')) {
        this.targetCamZ = Math.min(SECRET_STATION.roadZ + 10, this.targetCamZ + moveSpeed * dt);
      }
      if (this.keysHeld.has('arrowleft') || this.keysHeld.has('a')) {
        this.targetCamOffsetX = Math.max(-18, this.targetCamOffsetX - 18 * dt);
      }
      if (this.keysHeld.has('arrowright') || this.keysHeld.has('d')) {
        this.targetCamOffsetX = Math.min(18, this.targetCamOffsetX + 18 * dt);
      }
    }

    // Trigger queued unlock celebration animation smoothly
    if (this.unlockQueue.length > 0 && !this.isTitleMode) {
      const idx = this.unlockQueue.shift()!;
      const node = this.stationNodes[idx];
      if (node) {
        this.focusLevel(idx);
        node.unlockAnim = 0.001;
      }
    }

    // Smooth camera damping (position only — distance/zoom remains strictly constant)
    const damp = 1 - Math.exp(-5.5 * dt);
    this.camZ += (this.targetCamZ - this.camZ) * damp;
    this.camOffsetX += (this.targetCamOffsetX - this.camOffsetX) * damp;

    const lookZ = this.camZ - 6;
    const lookX = roadCenterX(lookZ) + this.camOffsetX * 0.4;
    const lookY = roadHeightY(lookZ) + 1.4;
    this.scratchTarget.set(lookX, lookY, lookZ);

    const camX = roadCenterX(this.camZ + this.fixedCamBackZ * 0.25) + this.camOffsetX + 2.8;
    const camY = roadHeightY(this.camZ) + this.fixedCamElev;
    this.scratchCamPos.set(camX, camY, this.camZ + this.fixedCamBackZ);

    this.camera.position.copy(this.scratchCamPos);
    this.camera.lookAt(this.scratchTarget);

    // Report approximate level number for HUD slider
    const approx = this.getCameraLevelApprox();
    if (approx !== this.lastReportedLevel) {
      this.lastReportedLevel = approx;
      this.callbacks.onCameraLevelChange?.(approx);
    }

    // Car glides smoothly forward along curved road
    if (Math.abs(this.carTargetZ - this.carZ) > 0.02) {
      this.carZ += (this.carTargetZ - this.carZ) * (1 - Math.exp(-2.8 * dt));
      this.updateCarTransform();
    } else {
      // Gentle idle engine bob
      this.carGroup.position.y = roadHeightY(this.carZ) + 0.08 + Math.sin(this.worldTime * 4) * 0.015;
    }

    // Animate stations (only ones within view range for performance)
    for (let i = 0; i < this.stationNodes.length; i++) {
      const node = this.stationNodes[i];
      if (node.unlockAnim > 0) {
        node.unlockAnim += dt;
        const p = node.unlockAnim;
        if (p < 0.35) {
          // Lock pops off and shrinks away
          const t = p / 0.35;
          node.lockGroup.scale.setScalar(1 + t * 0.45);
          node.lockGroup.position.y = 1.38 + t * 0.9;
        } else {
          if (node.status === 'locked') {
            this.updateStationVisual(i);
            this.emitUnlockSparks(node.station.signX, node.station.signY, node.station.signZ);
          }
          const bounceT = Math.min(1, (p - 0.35) / 0.65);
          const spring = 1 + Math.sin(bounceT * Math.PI * 2.5) * 0.22 * (1 - bounceT);
          node.signBoardGroup.scale.setScalar(spring);
          if (p > 1.15) {
            node.unlockAnim = 0;
            node.signBoardGroup.scale.setScalar(1);
          }
        }
      }

      if (Math.abs(node.station.roadZ - this.camZ) > 170) continue;

      // Hover/selected gentle scale lift
      const wantScale =
        this.selectedIndex === i ? 1.13 : this.hoveredIndex === i ? 1.07 : 1.0;
      node.hoverScale += (wantScale - node.hoverScale) * Math.min(1, dt * 10);
      if (node.unlockAnim === 0) {
        node.signBoardGroup.scale.setScalar(node.hoverScale);
      }

      if (node.starGroup.visible) {
        node.starGroup.rotation.y = this.worldTime * 1.4 + i * 0.4;
        node.starGroup.position.y = 4.95 + Math.sin(this.worldTime * 2.6 + i) * 0.14;
      }

      if (node.status === 'unlocked') {
        node.padRingMat.emissiveIntensity = 0.38 + Math.sin(this.worldTime * 3.2 + i) * 0.22;
      }
    }

    // Drift clouds gently
    for (let i = 0; i < this.cloudGroups.length; i++) {
      const c = this.cloudGroups[i];
      c.group.position.x = c.baseX + Math.sin(this.worldTime * 0.08 * c.speed + c.phase) * 5.5;
    }

    // Subtle river shimmer (biome tinted)
    for (let i = 0; i < this.waterMaterials.length; i++) {
      const wm = this.waterMaterials[i];
      wm.mat.emissive.setHex(wm.emissiveHex);
      wm.mat.emissiveIntensity = 0.08 + Math.sin(this.worldTime * 1.5 + i) * 0.04;
    }

    // Smoothly transition sky & fog across Classic -> Desert -> Jungle, or darken behind Level 1 toward Level -1
    const distForward = -this.camZ;
    const desT = Math.max(0, Math.min(1, (distForward - 590) / 60));
    const desSmooth = desT * desT * (3 - 2 * desT);
    const junT = Math.max(0, Math.min(1, (distForward - 1230) / 60));
    const junSmooth = junT * junT * (3 - 2 * junT);

    blendColor(this.daySkyColor, this.desertSkyColor, desSmooth, this.scratchBaseSky);
    blendColor(this.scratchBaseSky, this.jungleSkyColor, junSmooth, this.scratchBaseSky);
    blendColor(this.dayFogColor, this.desertFogColor, desSmooth, this.scratchBaseFog);
    blendColor(this.scratchBaseFog, this.jungleFogColor, junSmooth, this.scratchBaseFog);

    const abyssT = Math.max(0, Math.min(1, (this.camZ - 18) / 76));
    const abyssSmooth = abyssT * abyssT * (3 - 2 * abyssT);
    blendColor(this.scratchBaseSky, this.abyssSkyColor, abyssSmooth, this.scratchSkyColor);
    blendColor(this.scratchBaseFog, this.abyssFogColor, abyssSmooth, this.scratchFogColor);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.scratchSkyColor);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(this.scratchFogColor);
      this.scene.fog.near = 72 - abyssSmooth * 34;
      this.scene.fog.far = 260 - abyssSmooth * 120;
    }

    // Animate flickering secret ember lanterns & Level -1 crystal
    if (this.camZ > 4) {
      for (let i = 0; i < this.secretBeaconMats.length; i++) {
        this.secretBeaconMats[i].emissiveIntensity = 1.0 + Math.sin(this.worldTime * 4.5 + i * 1.7) * 0.45;
      }
      if (this.secretCrystal) {
        this.secretCrystal.rotation.y = this.worldTime * 1.1;
        this.secretCrystal.position.y = 5.55 + Math.sin(this.worldTime * 2.2) * 0.2;
      }
      if (this.secretPadRingMat) {
        this.secretPadRingMat.emissiveIntensity = 0.9 + Math.sin(this.worldTime * 3.0) * 0.35;
      }
      if (this.secretSignBoardGroup) {
        const wantSecScale =
          this.selectedIndex === -1 ? 1.13 : this.hoveredIndex === -1 ? 1.07 : 1.0;
        this.secretHoverScale += (wantSecScale - this.secretHoverScale) * Math.min(1, dt * 10);
        this.secretSignBoardGroup.scale.setScalar(this.secretHoverScale);
      }
    }

    // Update celebration sparks
    for (let i = this.sparkParticles.length - 1; i >= 0; i--) {
      const sp = this.sparkParticles[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.scene.remove(sp.mesh);
        this.sparkParticles.splice(i, 1);
        continue;
      }
      sp.vel.y -= 9.5 * dt;
      this.scratchVec.copy(sp.vel).multiplyScalar(dt);
      sp.mesh.position.add(this.scratchVec);
      sp.mesh.rotation.x += dt * 5;
      sp.mesh.rotation.y += dt * 6;
      const s = 1 - sp.life / sp.maxLife;
      sp.mesh.scale.setScalar(Math.max(0.01, s));
    }

    this.renderer.render(this.scene, this.camera);
    this.afterDraw();
  };

  public renderNowDataUrl(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  public dispose() {
    this.disposed = true;
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    if (this.paceTimer != null) clearTimeout(this.paceTimer);

    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('touchstart', this.onTouchGuard);
    el.removeEventListener('touchmove', this.onTouchGuard);
    el.removeEventListener('gesturestart', this.onGestureGuard);
    el.removeEventListener('gesturechange', this.onGestureGuard);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);

    for (const sp of this.sparkParticles) {
      this.scene.remove(sp.mesh);
    }
    this.sparkParticles = [];

    for (const g of this.disposables.geometries) g.dispose();
    for (const m of this.disposables.materials) m.dispose();
    for (const t of this.disposables.textures) t.dispose();
    this.envRT.dispose();
    this.renderer.dispose();
    if (el.parentNode === this.container) {
      this.container.removeChild(el);
    }
  }
}

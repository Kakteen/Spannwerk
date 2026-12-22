import { sound } from './audio';
import { computeCameraFit } from './difficulty';
import {
  getLevelByIndex,
  HYDRAULIC_LEVEL_BASE_INDEX,
  HYDRAULIC_LEVEL_COUNT,
  isHydraulicLevelIndex,
  LEVEL_CHAPTERS,
  LEVELS,
  SECRET_LEVEL_INDEX,
} from './levels';
import { HYDRAULIC_SPECS, MATERIALS } from './materials';
import { ParticlePool } from './particles';
import {
  computeMaxSlopePct,
  createSimulation,
  resetHydraulicAuto as resetSimHydraulicAuto,
  setHydraulicTarget as setSimHydraulicTarget,
  stepSimulation,
} from './physics';
import { Camera, PreviewState, renderFrame, screenToWorld } from './renderer';
import {
  calculateBridgeCost,
  calculateStarRating,
  canPlaceHydraulic,
  clampToBuildBounds,
  cloneBlueprint,
  countPlayerHydraulics,
  findHydraulicAt,
  findMemberAt,
  findSnapNode,
  getLevelHydraulicPolicy,
  getPreplacedHydraulics,
  pruneOrphanNodes,
  sanitizeBlueprintHydraulics,
  snapToGrid,
  validateHydraulic,
  validateMember,
} from './rules';
import { loadSavedData, persistSavedData, recordLevelCompletion, saveLevelBlueprint } from './storage';
import {
  BlueprintData,
  GameScreen,
  HudHydraulicItem,
  HudSnapshot,
  HydraulicToolType,
  LevelDef,
  MaterialType,
  NodeData,
  PlayMode,
  SavedData,
  SimState,
  ToolType,
  Vec2,
  getLevelSeason,
} from './types';

type HudListener = (snapshot: HudSnapshot) => void;

export class BridgeGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHud: HudListener;

  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private lastTime: number = 0;
  private worldTime: number = 0;
  private width: number = 1280;
  private height: number = 720;

  private saved: SavedData;
  private screen: GameScreen = 'title';
  private mode: PlayMode = 'build';
  private levelIndex: number = 0;
  private blueprint: BlueprintData = { nodes: [], members: [] };
  private undoStack: BlueprintData[] = [];
  private redoStack: BlueprintData[] = [];

  private activeTool: ToolType = 'road';
  private showStress: boolean = true;
  private showGrid: boolean = true;
  private showGhost: boolean = false;
  private simSpeed: 1 | 2 = 1;

  private sim: SimState | null = null;
  private simAccumulator: number = 0;
  private titleDemoSim: SimState | null = null;
  private titleDemoResetTimer: number = 0;

  private particles = new ParticlePool();
  private hitstop: number = 0;
  private trauma: number = 0;
  private outcomeDelay: number = 0;
  private pendingOutcome: HudSnapshot['outcome'] = null;
  private outcome: HudSnapshot['outcome'] = null;

  private camera: Camera = { cx: 0, cy: 0, zoom: 38, shakeX: 0, shakeY: 0 };
  private readonly fixedZoom: number = 38;
  private baseFitZoom: number = 38;
  private readonly minZoom: number = 14;
  private readonly maxZoom: number = 85;
  private userAdjustedCamera: boolean = false;

  // Pointer & build interaction state
  private pointerWorld: Vec2 = { x: 0, y: 0 };
  private hoveredNodeId: string | null = null;
  private hoveredMemberId: string | null = null;
  private hoveredGridPos: Vec2 | null = null;
  private dragStartNode: { id?: string; pos: Vec2; isNew: boolean } | null = null;
  private movingNodeId: string | null = null;
  private panning: { startX: number; startY: number; camX: number; camY: number } | null = null;
  private activePointers = new Set<number>();
  private spaceHeld: boolean = false;
  private isErasingDrag: boolean = false;
  private nextIdCounter: number = 1;
  private lastHudEmit: number = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onHud: HudListener,
    options?: { initialLevelIndex?: number; startImmediately?: boolean }
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.onHud = onHud;
    this.saved = loadSavedData();
    sound.setMuted(this.saved.muted);

    // Check URL ?autostart=1
    const params = new URLSearchParams(window.location.search);
    const autostart = options?.startImmediately || params.get('autostart') === '1';
    const startIdx =
      typeof options?.initialLevelIndex === 'number' ? options.initialLevelIndex : 0;

    this.loadLevel(startIdx, false);
    if (!autostart) {
      this.startTitleDemo();
    }

    if (autostart) {
      this.startGame(startIdx);
    } else {
      this.setScreen('title');
    }

    this.bindEvents();
    this.updateCanvasSize();
    this.fitCamera();
    this.emitHud(true);

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private get level(): LevelDef {
    return getLevelByIndex(this.levelIndex);
  }

  private setScreen(screen: GameScreen) {
    this.screen = screen;
    const bodyState =
      screen === 'victory' || screen === 'failed' ? 'gameover' : screen;
    document.body.dataset.state = bodyState;
    this.emitHud(true);
  }

  private startTitleDemo() {
    const demoLevel = LEVELS[0];
    this.titleDemoSim = createSimulation(demoLevel, demoLevel.solution);
    this.titleDemoResetTimer = 0;
  }

  public startGame(levelIdx?: number) {
    if (
      typeof levelIdx === 'number' &&
      (levelIdx === SECRET_LEVEL_INDEX ||
        isHydraulicLevelIndex(levelIdx) ||
        (levelIdx >= 0 && levelIdx < LEVELS.length))
    ) {
      this.loadLevel(levelIdx, false);
    }
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.mode = 'build';
    this.sim = null;
    this.outcome = null;
    this.pendingOutcome = null;
    this.outcomeDelay = 0;
    this.particles.clear();
    this.setScreen('playing');
    this.fitCamera();
    this.emitHud(true);
  }

  public loadLevel(index: number, switchToPlaying: boolean = true) {
    this.levelIndex =
      index === SECRET_LEVEL_INDEX || isHydraulicLevelIndex(index)
        ? index
        : Math.max(0, Math.min(LEVELS.length - 1, index));
    const lvl = this.level;
    const savedBp = this.saved.blueprints[lvl.id];

    if (savedBp && savedBp.nodes.length >= lvl.anchors.length) {
      // Ensure fixed anchors & locked starter pieces are intact
      const anchorIds = new Set(lvl.anchors.map((a) => a.id));
      const nodes = [
        ...lvl.anchors.map((a) => ({ ...a })),
        ...savedBp.nodes.filter((n) => !n.fixed && !anchorIds.has(n.id)).map((n) => ({ ...n })),
      ];
      const members = savedBp.members.map((m) => ({ ...m }));
      const hydraulics = savedBp.hydraulics ? savedBp.hydraulics.map((h) => ({ ...h })) : [];
      if (lvl.starterBlueprint) {
        const nodeIds = new Set(nodes.map((n) => n.id));
        for (const sn of lvl.starterBlueprint.nodes) {
          if (!nodeIds.has(sn.id)) {
            nodes.push({ ...sn });
            nodeIds.add(sn.id);
          }
        }
        const memberIds = new Set(members.map((m) => m.id));
        for (const sm of lvl.starterBlueprint.members) {
          if (sm.locked && !memberIds.has(sm.id)) {
            members.push({ ...sm });
          }
        }
        const hydIds = new Set(hydraulics.map((h) => h.id));
        for (const sh of lvl.starterBlueprint.hydraulics ?? []) {
          if (sh.locked && !hydIds.has(sh.id)) {
            hydraulics.push({ ...sh });
          }
        }
      }
      this.blueprint = {
        nodes,
        members,
        ...(hydraulics.length > 0 ? { hydraulics } : {}),
      };
    } else if (
      lvl.starterBlueprint &&
      (lvl.starterBlueprint.members.length > 0 || (lvl.starterBlueprint.hydraulics?.length ?? 0) > 0)
    ) {
      this.blueprint = cloneBlueprint(lvl.starterBlueprint);
    } else {
      this.blueprint = {
        nodes: lvl.anchors.map((a) => ({ ...a })),
        members: [],
      };
    }

    this.blueprint = sanitizeBlueprintHydraulics(lvl, this.blueprint);

    this.undoStack = [];
    this.redoStack = [];
    this.sim = null;
    this.mode = 'build';
    this.outcome = null;
    this.pendingOutcome = null;
    this.outcomeDelay = 0;
    this.showGhost = false;
    this.particles.clear();
    this.dragStartNode = null;
    this.movingNodeId = null;

    // Ensure active tool is available and permitted by this level's hydraulic policy
    const hydAllowed = canPlaceHydraulic(lvl, this.blueprint).ok;
    if (
      (this.activeTool === 'hydraulic' || this.activeTool === 'hydraulicSupport') &&
      !hydAllowed
    ) {
      this.activeTool = lvl.availableMaterials[0];
    } else if (
      this.activeTool !== 'erase' &&
      this.activeTool !== 'move' &&
      this.activeTool !== 'hydraulic' &&
      this.activeTool !== 'hydraulicSupport' &&
      !lvl.availableMaterials.includes(this.activeTool)
    ) {
      this.activeTool = lvl.availableMaterials[0];
    }

    this.nextIdCounter = this.blueprint.nodes.length + this.blueprint.members.length + 10;
    this.fitCamera();
    if (switchToPlaying) {
      this.setScreen('playing');
    } else {
      this.emitHud(true);
    }
  }

  private pushUndo() {
    this.undoStack.push(cloneBlueprint(this.blueprint));
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
  }

  private saveCurrentBlueprint() {
    this.saved = saveLevelBlueprint(this.saved, this.level.id, cloneBlueprint(this.blueprint));
  }

  public undo() {
    if (this.mode !== 'build' || this.undoStack.length === 0) return;
    this.redoStack.push(cloneBlueprint(this.blueprint));
    this.blueprint = this.undoStack.pop()!;
    this.saveCurrentBlueprint();
    sound.playDelete();
    this.emitHud(true);
  }

  public redo() {
    if (this.mode !== 'build' || this.redoStack.length === 0) return;
    this.undoStack.push(cloneBlueprint(this.blueprint));
    this.blueprint = this.redoStack.pop()!;
    this.saveCurrentBlueprint();
    sound.playPlace('wood');
    this.emitHud(true);
  }

  public clearBridge() {
    if (this.mode !== 'build') return;
    const lockedMembers = this.blueprint.members.filter((m) => m.locked);
    const lockedHydraulics = (this.blueprint.hydraulics ?? []).filter((h) => h.locked);
    const hasRemovableMembers = lockedMembers.length < this.blueprint.members.length;
    const hasRemovableHydraulics = lockedHydraulics.length < (this.blueprint.hydraulics?.length ?? 0);
    if (!hasRemovableMembers && !hasRemovableHydraulics) return;

    this.pushUndo();
    const keptNodeIds = new Set<string>();
    for (const m of lockedMembers) {
      keptNodeIds.add(m.a);
      keptNodeIds.add(m.b);
    }
    for (const h of lockedHydraulics) {
      keptNodeIds.add(h.anchorId);
      keptNodeIds.add(h.targetId);
    }
    const anchorIds = new Set(this.level.anchors.map((a) => a.id));
    this.blueprint = {
      nodes: [
        ...this.level.anchors.map((a) => ({ ...a })),
        ...this.blueprint.nodes.filter((n) => !anchorIds.has(n.id) && keptNodeIds.has(n.id)).map((n) => ({ ...n })),
      ],
      members: lockedMembers.map((m) => ({ ...m })),
      ...(lockedHydraulics.length > 0 ? { hydraulics: lockedHydraulics.map((h) => ({ ...h })) } : {}),
    };
    this.saveCurrentBlueprint();
    sound.playDelete();
    this.emitHud(true);
  }

  public loadReferenceBridge() {
    if (this.mode !== 'build') {
      this.stopSimulation();
    }
    this.pushUndo();
    this.blueprint = cloneBlueprint(this.level.solution);
    this.showGhost = false;
    this.saveCurrentBlueprint();
    sound.playPlace('steel');
    this.emitHud(true);
  }

  public setTool(tool: ToolType) {
    if (tool === 'hydraulic' || tool === 'hydraulicSupport') {
      if (!canPlaceHydraulic(this.level, this.blueprint).ok) {
        return;
      }
    } else if (
      tool !== 'erase' &&
      tool !== 'move' &&
      !this.level.availableMaterials.includes(tool)
    ) {
      return;
    }
    this.activeTool = tool;
    this.dragStartNode = null;
    this.movingNodeId = null;
    this.emitHud(true);
  }

  public setHydraulicTarget(id: string | 'all', target01: number) {
    if (!this.sim) return;
    if (setSimHydraulicTarget(this.sim, id, target01)) {
      this.emitHud(true);
    }
  }

  public resetHydraulicAuto(id: string | 'all' = 'all') {
    if (!this.sim) return;
    resetSimHydraulicAuto(this.sim, id);
    this.emitHud(true);
  }

  public nudgeAllHydraulics(delta01: number) {
    if (!this.sim || this.sim.hydraulics.length === 0) return;
    for (const h of this.sim.hydraulics) {
      if (h.failed) continue;
      const base = h.controlMode === 'manual' ? h.manualTarget : h.position;
      setSimHydraulicTarget(this.sim, h.def.id, base + delta01);
    }
    this.emitHud(true);
  }

  public toggleStress() {
    this.showStress = !this.showStress;
    this.emitHud(true);
  }

  public toggleGrid() {
    this.showGrid = !this.showGrid;
    this.emitHud(true);
  }

  public toggleGhost() {
    this.showGhost = !this.showGhost;
    this.emitHud(true);
  }

  public toggleSpeed() {
    this.simSpeed = this.simSpeed === 1 ? 2 : 1;
    this.emitHud(true);
  }

  public toggleMute() {
    this.saved = { ...this.saved, muted: !this.saved.muted };
    sound.setMuted(this.saved.muted);
    persistSavedData(this.saved);
    this.emitHud(true);
  }

  public togglePause() {
    if (this.screen === 'playing') {
      this.setScreen('paused');
    } else if (this.screen === 'paused') {
      this.setScreen('playing');
    }
  }

  public returnToTitle() {
    this.stopSimulation();
    this.startTitleDemo();
    this.setScreen('title');
    this.fitCamera();
  }

  public startSimulation() {
    if (this.screen === 'victory' || this.screen === 'failed') {
      this.setScreen('playing');
    }
    this.outcome = null;
    this.pendingOutcome = null;
    this.outcomeDelay = 0;
    this.dragStartNode = null;
    this.movingNodeId = null;
    this.particles.clear();
    this.sim = createSimulation(this.level, this.blueprint);
    this.simAccumulator = 0;
    this.mode = 'simulating';
    sound.playStartSim();
    this.emitHud(true);
  }

  public stopSimulation() {
    this.mode = 'build';
    this.sim = null;
    this.simAccumulator = 0;
    this.outcome = null;
    this.pendingOutcome = null;
    this.outcomeDelay = 0;
    this.particles.clear();
    this.trauma = 0;
    this.hitstop = 0;
    if (this.screen === 'victory' || this.screen === 'failed') {
      this.setScreen('playing');
    } else {
      this.emitHud(true);
    }
  }

  private hasNextLevel(): boolean {
    if (this.levelIndex === SECRET_LEVEL_INDEX) return false;
    if (isHydraulicLevelIndex(this.levelIndex)) {
      return this.levelIndex < HYDRAULIC_LEVEL_BASE_INDEX + HYDRAULIC_LEVEL_COUNT - 1;
    }
    return this.levelIndex >= 0 && this.levelIndex < LEVELS.length - 1;
  }

  public nextLevel() {
    if (this.levelIndex === SECRET_LEVEL_INDEX) {
      this.returnToTitle();
    } else if (this.hasNextLevel()) {
      this.loadLevel(this.levelIndex + 1, true);
    } else {
      this.returnToTitle();
    }
  }

  public fitCamera() {
    const lvl = this.level;
    const fit = computeCameraFit({
      bounds: lvl.bounds,
      bonusStars: lvl.bonusStars,
      elevation: lvl.elevation,
      viewportWidth: this.width,
      viewportHeight: this.height,
      minZoom: this.minZoom,
      maxZoom: this.fixedZoom,
      isTitle: this.screen === 'title',
    });
    this.baseFitZoom = fit.zoom;
    this.camera.zoom = fit.zoom;
    this.camera.cx = fit.cx;
    this.camera.cy = fit.cy;
    this.userAdjustedCamera = false;
    this.emitHud(true);
  }

  public zoomBy(factor: number, clientX?: number, clientY?: number) {
    const prevZoom = this.camera.zoom;
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, prevZoom * factor));
    if (Math.abs(nextZoom - prevZoom) < 0.01) return;

    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX !== undefined ? clientX - rect.left : this.width * 0.5;
    const sy = clientY !== undefined ? clientY - rect.top : this.height * 0.5;
    const worldBefore = screenToWorld(sx, sy, this.camera, this.width, this.height);

    this.camera.zoom = nextZoom;
    const worldAfter = screenToWorld(sx, sy, this.camera, this.width, this.height);
    this.camera.cx += worldBefore.x - worldAfter.x;
    this.camera.cy += worldBefore.y - worldAfter.y;
    this.userAdjustedCamera = true;
    this.emitHud(false);
  }

  private updateCanvasSize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, Math.round(rect.width));
    this.height = Math.max(1, Math.round(rect.height));
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private clientToWorld(clientX: number, clientY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return screenToWorld(sx, sy, this.camera, this.width, this.height);
  }

  private getSnappedBuildPoint(worldPos: Vec2, excludeNodeId?: string): { pos: Vec2; node: NodeData | null } {
    const snapNode = findSnapNode(worldPos, this.blueprint.nodes, 0.42, excludeNodeId);
    if (snapNode) {
      return { pos: { x: snapNode.x, y: snapNode.y }, node: snapNode };
    }
    const clamped = clampToBuildBounds(worldPos, this.level.buildBounds);
    return { pos: snapToGrid(clamped), node: null };
  }

  private addMemberBetween(start: { id?: string; pos: Vec2 }, end: { id?: string; pos: Vec2 }, material: MaterialType) {
    const validation = validateMember(
      start.pos,
      end.pos,
      material,
      this.blueprint.members,
      start.id,
      end.id
    );
    if (!validation.ok) return false;

    this.pushUndo();

    let aId = start.id;
    if (!aId) {
      aId = `n_${++this.nextIdCounter}`;
      this.blueprint.nodes.push({ id: aId, x: start.pos.x, y: start.pos.y, fixed: false });
    }
    let bId = end.id;
    if (!bId) {
      bId = `n_${++this.nextIdCounter}`;
      this.blueprint.nodes.push({ id: bId, x: end.pos.x, y: end.pos.y, fixed: false });
    }

    const mId = `m_${++this.nextIdCounter}`;
    this.blueprint.members.push({ id: mId, a: aId, b: bId, material });
    this.saveCurrentBlueprint();

    const midX = (start.pos.x + end.pos.x) * 0.5;
    const midY = (start.pos.y + end.pos.y) * 0.5;
    this.particles.emitBuildPop(midX, midY, MATERIALS[material].color);
    sound.playPlace(material);
    this.emitHud(true);
    return true;
  }

  private addHydraulicBetween(
    start: { id?: string; pos: Vec2 },
    end: { id?: string; pos: Vec2 },
    tool: HydraulicToolType
  ) {
    const allowance = canPlaceHydraulic(this.level, this.blueprint);
    if (!allowance.ok) return false;
    const existing = this.blueprint.hydraulics ?? [];
    const validation = validateHydraulic(start.pos, end.pos, tool, existing, start.id, end.id);
    if (!validation.ok) return false;

    this.pushUndo();

    let aId = start.id;
    if (!aId) {
      aId = `n_${++this.nextIdCounter}`;
      this.blueprint.nodes.push({ id: aId, x: start.pos.x, y: start.pos.y, fixed: false });
    }
    let bId = end.id;
    if (!bId) {
      bId = `n_${++this.nextIdCounter}`;
      this.blueprint.nodes.push({ id: bId, x: end.pos.x, y: end.pos.y, fixed: false });
    }

    const spec = HYDRAULIC_SPECS[tool];
    const isSupport = tool === 'hydraulicSupport';
    const baseLen = validation.length;
    const extLen = isSupport
      ? baseLen
      : Math.min(spec.maxLength, Math.max(spec.minLength, baseLen * (1 + spec.strokeRatio)));

    const hId = `uhyd_${++this.nextIdCounter}`;
    const count = existing.length + 1;
    const nextHydraulics = [
      ...existing,
      {
        id: hId,
        label: isSupport ? `Stütze ${count}` : `Zylinder ${count}`,
        kind: isSupport ? ('support' as const) : ('lift' as const),
        hydraulicCategory: isSupport ? ('support' as const) : ('cylinder' as const),
        anchorId: aId,
        targetId: bId,
        minLength: Math.max(0.6, Math.min(baseLen, spec.minLength)),
        maxLength: Math.max(spec.maxLength, extLen + 0.5),
        retractedLength: baseLen,
        extendedLength: extLen,
        startTime: 0.25,
        duration: 2.0,
        maxForce: spec.maxForce,
        controlMode: isSupport ? ('auto' as const) : ('manual' as const),
        manualTarget: 0,
      },
    ];
    this.blueprint = { ...this.blueprint, hydraulics: nextHydraulics };
    if (!canPlaceHydraulic(this.level, this.blueprint).ok) {
      this.activeTool = this.level.availableMaterials[0];
    }
    this.saveCurrentBlueprint();

    const midX = (start.pos.x + end.pos.x) * 0.5;
    const midY = (start.pos.y + end.pos.y) * 0.5;
    this.particles.emitBuildPop(midX, midY, spec.accentColor);
    sound.playPlace('steel');
    this.emitHud(true);
    return true;
  }

  private deleteMemberAt(worldPos: Vec2): boolean {
    const hitHyd = findHydraulicAt(worldPos, this.blueprint, 0.36);
    if (hitHyd) {
      const fixedIds = new Set(getPreplacedHydraulics(this.level).map((h) => h.id));
      if (hitHyd.locked || fixedIds.has(hitHyd.id)) {
        return false;
      }
      this.pushUndo();
      const nextHyd = (this.blueprint.hydraulics ?? []).filter((h) => h.id !== hitHyd.id);
      this.blueprint = pruneOrphanNodes({
        nodes: this.blueprint.nodes,
        members: this.blueprint.members,
        hydraulics: nextHyd,
      });
      this.saveCurrentBlueprint();
      sound.playDelete();
      this.emitHud(true);
      return true;
    }

    const hit = findMemberAt(worldPos, this.blueprint, 0.34);
    if (!hit || hit.locked) return false;
    this.pushUndo();
    this.blueprint = pruneOrphanNodes({
      nodes: this.blueprint.nodes,
      members: this.blueprint.members.filter((m) => m.id !== hit.id),
      hydraulics: this.blueprint.hydraulics,
    });
    this.saveCurrentBlueprint();
    sound.playDelete();
    this.emitHud(true);
    return true;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.activePointers.add(e.pointerId);
    if (this.activePointers.size > 1) {
      // Ignore multi-touch / pinch gestures
      this.dragStartNode = null;
      this.movingNodeId = null;
      this.panning = null;
      this.isErasingDrag = false;
      return;
    }
    if (this.screen !== 'playing') return;
    this.canvas.setPointerCapture(e.pointerId);
    const world = this.clientToWorld(e.clientX, e.clientY);
    this.pointerWorld = world;

    // Middle mouse or Space+drag pans camera
    if (e.button === 1 || this.spaceHeld) {
      this.panning = {
        startX: e.clientX,
        startY: e.clientY,
        camX: this.camera.cx,
        camY: this.camera.cy,
      };
      return;
    }

    if (this.mode !== 'build') return;

    // Right click always deletes
    if (e.button === 2 || this.activeTool === 'erase') {
      this.isErasingDrag = true;
      this.deleteMemberAt(world);
      return;
    }

    if (this.activeTool === 'move') {
      const hitNode = findSnapNode(world, this.blueprint.nodes, 0.45);
      if (hitNode && !hitNode.fixed) {
        this.pushUndo();
        this.movingNodeId = hitNode.id;
      }
      return;
    }

    // Build material drag
    const snapped = this.getSnappedBuildPoint(world);
    this.dragStartNode = {
      id: snapped.node?.id,
      pos: snapped.pos,
      isNew: !snapped.node,
    };
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.activePointers.size > 1) return;
    const world = this.clientToWorld(e.clientX, e.clientY);
    this.pointerWorld = world;

    if (this.panning) {
      const dx = (e.clientX - this.panning.startX) / this.camera.zoom;
      const dy = (e.clientY - this.panning.startY) / this.camera.zoom;
      this.camera.cx = this.panning.camX - dx;
      this.camera.cy = this.panning.camY - dy;
      this.userAdjustedCamera = true;
      return;
    }

    if (this.screen !== 'playing' || this.mode !== 'build') {
      this.hoveredNodeId = null;
      this.hoveredMemberId = null;
      this.hoveredGridPos = null;
      return;
    }

    if (this.isErasingDrag) {
      this.deleteMemberAt(world);
      return;
    }

    if (this.movingNodeId) {
      const node = this.blueprint.nodes.find((n) => n.id === this.movingNodeId);
      if (node && !node.fixed) {
        const snapped = snapToGrid(clampToBuildBounds(world, this.level.buildBounds));
        node.x = snapped.x;
        node.y = snapped.y;
        this.emitHud(false);
      }
      return;
    }

    const snapNode = findSnapNode(world, this.blueprint.nodes, 0.42);
    this.hoveredNodeId = snapNode?.id ?? null;
    this.hoveredGridPos = snapNode ? null : snapToGrid(clampToBuildBounds(world, this.level.buildBounds));
    this.hoveredMemberId =
      this.activeTool === 'erase' ? findMemberAt(world, this.blueprint, 0.34)?.id ?? null : null;
  };

  private onPointerUp = (e: PointerEvent) => {
    this.activePointers.delete(e.pointerId);
    if (this.canvas.hasPointerCapture(e.pointerId)) {
      this.canvas.releasePointerCapture(e.pointerId);
    }

    if (this.panning) {
      this.panning = null;
      return;
    }

    if (this.isErasingDrag) {
      this.isErasingDrag = false;
      return;
    }

    if (this.movingNodeId) {
      this.movingNodeId = null;
      this.saveCurrentBlueprint();
      this.emitHud(true);
      return;
    }

    if (this.dragStartNode && this.activeTool !== 'erase' && this.activeTool !== 'move') {
      const world = this.clientToWorld(e.clientX, e.clientY);
      const endSnapped = this.getSnappedBuildPoint(world, this.dragStartNode.id);
      const start = this.dragStartNode;
      this.dragStartNode = null;
      if (this.activeTool === 'hydraulic' || this.activeTool === 'hydraulicSupport') {
        this.addHydraulicBetween(
          start,
          { id: endSnapped.node?.id, pos: endSnapped.pos },
          this.activeTool
        );
      } else {
        this.addMemberBetween(
          start,
          { id: endSnapped.node?.id, pos: endSnapped.pos },
          this.activeTool
        );
      }
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.screen !== 'playing') return;
    // Smooth cursor-centered zoom for both mouse wheels and trackpad pinch (ctrlKey)
    const intensity = e.ctrlKey || e.metaKey ? 0.012 : 0.0014;
    const delta = Math.max(-180, Math.min(180, e.deltaY));
    const factor = Math.exp(-delta * intensity);
    this.zoomBy(factor, e.clientX, e.clientY);
  };

  private onTouchGuard = (e: TouchEvent) => {
    if (e.touches.length > 1) {
      e.preventDefault();
    }
  };

  private onGestureGuard = (e: Event) => {
    e.preventDefault();
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

    if (this.screen === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.startGame();
      }
      return;
    }

    if (e.code === 'Escape') {
      e.preventDefault();
      if (this.dragStartNode) {
        this.dragStartNode = null;
      } else if (this.screen === 'playing' && this.mode === 'simulating') {
        this.stopSimulation();
      } else {
        this.togglePause();
      }
      return;
    }

    if (e.code === 'KeyP') {
      e.preventDefault();
      this.togglePause();
      return;
    }

    if (e.code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.screen !== 'playing') return;

    if (e.code === 'Space') {
      e.preventDefault();
      this.spaceHeld = true;
      if (this.mode === 'build') {
        this.startSimulation();
      } else {
        this.stopSimulation();
      }
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ') {
      e.preventDefault();
      if (e.shiftKey) this.redo();
      else this.undo();
      return;
    }

    if (e.code === 'Digit1') this.setTool('road');
    else if (e.code === 'Digit2') this.setTool('wood');
    else if (e.code === 'Digit3') this.setTool('steel');
    else if (e.code === 'Digit4') this.setTool('cable');
    else if (e.code === 'Digit5') this.setTool('hydraulic');
    else if (e.code === 'Digit6') this.setTool('hydraulicSupport');
    else if (this.mode === 'simulating' && (e.code === 'KeyE' || e.code === 'ArrowUp')) {
      e.preventDefault();
      this.nudgeAllHydraulics(0.25);
    } else if (this.mode === 'simulating' && (e.code === 'KeyQ' || e.code === 'ArrowDown')) {
      e.preventDefault();
      this.nudgeAllHydraulics(-0.25);
    } else if (e.code === 'KeyX' || e.code === 'Delete' || e.code === 'Backspace') this.setTool('erase');
    else if (e.code === 'KeyV') this.setTool('move');
    else if (e.code === 'KeyG') this.toggleGrid();
    else if (e.code === 'KeyS') this.toggleStress();
    else if (e.code === 'KeyH') this.toggleGhost();
    else if (e.code === 'KeyR') this.fitCamera();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space') this.spaceHeld = false;
  };

  private onBlur = () => {
    this.activePointers.clear();
    this.spaceHeld = false;
    this.panning = null;
    this.dragStartNode = null;
    this.movingNodeId = null;
    this.isErasingDrag = false;
  };

  private bindEvents() {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('touchstart', this.onTouchGuard, { passive: false });
    this.canvas.addEventListener('touchmove', this.onTouchGuard, { passive: false });
    this.canvas.addEventListener('gesturestart', this.onGestureGuard);
    this.canvas.addEventListener('gesturechange', this.onGestureGuard);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    this.resizeObserver = new ResizeObserver(() => {
      this.updateCanvasSize();
      if (!this.userAdjustedCamera) {
        this.fitCamera();
      }
    });
    this.resizeObserver.observe(this.canvas);
  }

  public destroy() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('touchstart', this.onTouchGuard);
    this.canvas.removeEventListener('touchmove', this.onTouchGuard);
    this.canvas.removeEventListener('gesturestart', this.onGestureGuard);
    this.canvas.removeEventListener('gesturechange', this.onGestureGuard);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private getPreview(): PreviewState | null {
    if (
      this.mode !== 'build' ||
      !this.dragStartNode ||
      this.activeTool === 'erase' ||
      this.activeTool === 'move'
    ) {
      return null;
    }
    const endSnapped = this.getSnappedBuildPoint(this.pointerWorld, this.dragStartNode.id);
    if (this.activeTool === 'hydraulic' || this.activeTool === 'hydraulicSupport') {
      const allowance = canPlaceHydraulic(this.level, this.blueprint);
      const v = validateHydraulic(
        this.dragStartNode.pos,
        endSnapped.pos,
        this.activeTool,
        this.blueprint.hydraulics ?? [],
        this.dragStartNode.id,
        endSnapped.node?.id
      );
      return {
        startPos: this.dragStartNode.pos,
        endPos: endSnapped.pos,
        material: this.activeTool,
        valid: allowance.ok && v.ok,
        length: v.length,
        cost: v.cost,
        reason: allowance.ok ? v.reason : allowance.reason,
      };
    }
    const v = validateMember(
      this.dragStartNode.pos,
      endSnapped.pos,
      this.activeTool,
      this.blueprint.members,
      this.dragStartNode.id,
      endSnapped.node?.id
    );
    return {
      startPos: this.dragStartNode.pos,
      endPos: endSnapped.pos,
      material: this.activeTool,
      valid: v.ok,
      length: v.length,
      cost: v.cost,
      reason: v.reason,
    };
  }

  private processSimEvents(sim: SimState) {
    for (const ev of sim.events) {
      if (ev.type === 'break') {
        this.particles.emitBreak(ev.x, ev.y, ev.material);
        sound.playSnap(ev.material);
        this.trauma = Math.min(1, this.trauma + 0.45);
        this.hitstop = Math.max(this.hitstop, 0.035);
      } else if (ev.type === 'hydraulic_overload') {
        this.particles.emitBreak(ev.x, ev.y, 'steel');
        sound.playSnap('steel');
        this.trauma = Math.min(1, this.trauma + 0.55);
        this.hitstop = Math.max(this.hitstop, 0.045);
      } else if (ev.type === 'splash') {
        this.particles.emitSplash(ev.x, ev.y, ev.intensity);
        sound.playSplash(ev.intensity);
        this.trauma = Math.min(1, this.trauma + 0.25);
      } else if (ev.type === 'star') {
        this.particles.emitConfetti(ev.x, ev.y);
        sound.playGoalChime();
      } else if (ev.type === 'goal') {
        this.particles.emitConfetti(ev.x, ev.y - 0.8);
        sound.playGoalChime();
      } else if (ev.type === 'victory' && !this.pendingOutcome && !this.outcome) {
        const cost = calculateBridgeCost(this.blueprint);
        const stars = calculateStarRating({
          cost,
          budget: this.level.budget,
          brokenCount: sim.brokenCount,
        });
        const { next, isNewBest } = recordLevelCompletion(
          this.saved,
          this.level.id,
          cost,
          stars,
          sim.maxStress
        );
        this.saved = next;
        this.pendingOutcome = {
          kind: 'victory',
          cost,
          budget: this.level.budget,
          maxStress: sim.maxStress,
          brokenCount: sim.brokenCount,
          stars,
          isNewBest,
          hasNextLevel: this.hasNextLevel(),
        };
        this.outcomeDelay = 0.65;
        sound.playVictory();
      } else if (ev.type === 'fail' && !this.pendingOutcome && !this.outcome && sim.status === 'failed') {
        const cost = calculateBridgeCost(this.blueprint);
        this.pendingOutcome = {
          kind: 'failed',
          cost,
          budget: this.level.budget,
          maxStress: sim.maxStress,
          brokenCount: sim.brokenCount,
          stars: 0,
          failReason: ev.reason,
          isNewBest: false,
          hasNextLevel: this.hasNextLevel(),
        };
        this.outcomeDelay = 0.7;
        sound.playFail();
      }
    }
  }

  private loop = (now: number) => {
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.worldTime += dt;

    // Decay camera shake
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const shakeMag = this.trauma * this.trauma * 10;
    this.camera.shakeX = (Math.random() * 2 - 1) * shakeMag;
    this.camera.shakeY = (Math.random() * 2 - 1) * shakeMag;

    // Update particles even during hitstop for crisp visual punch
    this.particles.update(dt);

    if (this.screen === 'title' && this.titleDemoSim) {
      // Gentle looping live world demo on Title Screen
      stepSimulation(this.titleDemoSim, dt, { allowBreak: false, allowEnd: true });
      if (this.titleDemoSim.status !== 'running' || this.titleDemoSim.time > 8.5) {
        this.titleDemoResetTimer += dt;
        if (this.titleDemoResetTimer > 1.8) {
          this.startTitleDemo();
        }
      }
    } else if (this.screen === 'playing' && this.mode === 'simulating' && this.sim) {
      if (this.hitstop > 0) {
        this.hitstop = Math.max(0, this.hitstop - dt);
      } else {
        const fixedStep = 1 / 60;
        this.simAccumulator = Math.min(0.15, this.simAccumulator + dt * this.simSpeed);
        let sub = 0;
        while (this.simAccumulator >= fixedStep && sub < 8) {
          stepSimulation(this.sim, fixedStep);
          this.processSimEvents(this.sim);
          this.simAccumulator -= fixedStep;
          sub++;
          if (this.sim.status !== 'running') {
            this.simAccumulator = 0;
            break;
          }
        }
      }

      if (this.pendingOutcome) {
        this.outcomeDelay -= dt;
        if (this.outcomeDelay <= 0) {
          this.outcome = this.pendingOutcome;
          this.pendingOutcome = null;
          this.setScreen(this.outcome.kind);
        }
      }

      if (now - this.lastHudEmit > 90) {
        this.emitHud(false);
        this.lastHudEmit = now;
      }
    }

    // Render active frame
    const isTitle = this.screen === 'title';
    renderFrame(this.ctx, {
      level: isTitle ? LEVELS[0] : this.level,
      blueprint: isTitle ? LEVELS[0].solution : this.blueprint,
      sim: isTitle ? this.titleDemoSim : this.sim,
      mode: isTitle ? 'simulating' : this.mode,
      isTitle,
      showGrid: this.showGrid,
      showStress: isTitle ? false : this.showStress,
      showGhost: this.showGhost,
      hoveredNodeId: this.hoveredNodeId,
      hoveredMemberId: this.hoveredMemberId,
      hoveredGridPos: this.hoveredGridPos,
      preview: this.getPreview(),
      particles: this.particles,
      camera: this.camera,
      worldTime: this.worldTime,
      width: this.width,
      height: this.height,
    });

    this.rafId = requestAnimationFrame(this.loop);
  };

  private emitHud(force: boolean) {
    if (!force && performance.now() - this.lastHudEmit < 40) return;
    this.lastHudEmit = performance.now();

    const cost = calculateBridgeCost(this.blueprint);
    const lvl = this.level;

    let simProgress = 0;
    if (this.sim && this.sim.vehicles.length > 0) {
      let sum = 0;
      for (const v of this.sim.vehicles) {
        const span = Math.max(1, v.spec.goalX - v.spec.startX);
        const p = Math.max(0, Math.min(1, (v.cx - v.spec.startX) / span));
        sum += p;
      }
      simProgress = sum / this.sim.vehicles.length;
    }

    const elevationDelta = lvl.elevation ? lvl.elevation.leftY - lvl.elevation.rightY : 0;
    const slopePct = computeMaxSlopePct(lvl, this.blueprint);
    const liveWater = this.sim?.waterLevel ?? lvl.waterLevel;
    const baseWater = lvl.waterConfig?.baseLevel ?? lvl.waterLevel;
    const waterRiseMeters = baseWater - liveWater; // positive = water has risen upward

    const hydPolicy = getLevelHydraulicPolicy(lvl);
    const fixedHydDefs = hydPolicy.enabled ? getPreplacedHydraulics(lvl) : [];
    const seenHydIds = new Set(fixedHydDefs.map((h) => h.id));
    const hydDefsCombined = [
      ...fixedHydDefs,
      ...(hydPolicy.enabled && hydPolicy.placementAllowed
        ? (this.blueprint.hydraulics ?? []).filter((h) => !seenHydIds.has(h.id))
        : []),
    ];
    const placedHydraulicCount = countPlayerHydraulics(this.blueprint);
    const hydStates = this.sim?.hydraulics ?? [];
    const hydCount = hydStates.length > 0 ? hydStates.length : hydDefsCombined.length;
    const hydPos = hydStates.length > 0 ? this.sim!.hydraulicPositionAvg : 0;
    const hydLoad = hydStates.length > 0 ? this.sim!.maxHydraulicLoad : 0;
    const hydOverloaded = hydStates.some((h) => h.failed);
    const hydPhase =
      hydStates.find((h) => h.failed)?.phase ??
      hydStates.find((h) => h.phase === 'extending' || h.phase === 'retracting')?.phase ??
      hydStates[0]?.phase;

    const hydItems: HudHydraulicItem[] = hydStates.map((h) => {
      const startLen = Math.max(h.def.minLength, Math.min(h.def.maxLength, h.startLength));
      const endLen = Math.max(h.def.minLength, Math.min(h.def.maxLength, h.def.extendedLength));
      return {
        id: h.def.id,
        label: h.def.label,
        kind: h.def.kind,
        length: h.actualLength,
        minLength: h.def.minLength,
        maxLength: h.def.maxLength,
        retractedLength: startLen,
        extendedLength: endLen,
        position: h.position,
        targetPosition: h.controlMode === 'manual' ? h.manualTarget : h.position,
        loadRatio: h.loadRatio,
        phase: h.phase,
        failed: h.failed,
        sagging: h.sagOffset > 0.02,
        controlMode: h.controlMode,
        isSupport: h.def.kind === 'support' || h.def.hydraulicCategory === 'support',
      };
    });

    const isHydLvl = isHydraulicLevelIndex(this.levelIndex);
    const chapterIdx = Math.max(0, Math.min(LEVEL_CHAPTERS.length - 1, Math.floor(Math.max(0, this.levelIndex) / 10)));
    const chapterName =
      this.levelIndex === SECRET_LEVEL_INDEX
        ? 'Geheimes Kapitel'
        : isHydLvl
          ? 'Hydraulik-Spezial'
          : LEVEL_CHAPTERS[chapterIdx]?.name ?? 'Kampagne';

    let criticalWarning: string | null = null;
    if (this.mode === 'simulating' && this.sim) {
      if (hydOverloaded) criticalWarning = 'Hydraulik überlastet!';
      else if (hydStates.some((h) => h.sagOffset > 0.04)) criticalWarning = 'Hydraulik gibt unter Last nach!';
      else if (this.sim.maxStress >= 0.92) criticalWarning = 'Kritische Tragwerk-Last!';
      else if (hydLoad >= 0.9) criticalWarning = 'Hydraulik-Spitzenlast!';
      else if (lvl.waterConfig && lvl.waterConfig.mode !== 'static' && liveWater < 2.2) {
        criticalWarning = 'Hochwasser erreicht Fahrbahn!';
      }
    }

    this.onHud({
      screen: this.screen,
      mode: this.mode,
      levelIndex: this.levelIndex,
      totalLevels: isHydLvl ? HYDRAULIC_LEVEL_COUNT : LEVELS.length,
      chapterName,
      season: lvl.season ?? getLevelSeason(this.levelIndex),
      levelName: lvl.name,
      levelSubtitle: lvl.subtitle,
      levelHint: lvl.hint,
      archetypeLabel: lvl.archetype,
      budget: lvl.budget,
      cost,
      overBudget: cost > lvl.budget,
      memberCount: this.blueprint.members.length + (this.blueprint.hydraulics?.length ?? 0),
      availableMaterials: lvl.availableMaterials,
      activeTool: this.activeTool,
      showStress: this.showStress,
      showGrid: this.showGrid,
      showGhost: this.showGhost,
      simSpeed: this.simSpeed,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      muted: this.saved.muted,
      simMaxStress: this.sim?.maxStress ?? 0,
      simBrokenCount: this.sim?.brokenCount ?? 0,
      simProgress,
      simVehiclesArrived: this.sim?.vehiclesArrived ?? 0,
      simVehiclesTotal: lvl.vehicles.length,
      simTime: this.sim?.time ?? 0,
      elevationDelta,
      slopePct,
      waterLevel: liveWater,
      baseWaterLevel: baseWater,
      waterMode: lvl.waterConfig?.mode,
      waterRiseMeters,
      hydraulicCount: hydCount,
      hydraulicMode: hydPolicy.mode,
      hydraulicEnabled: hydPolicy.enabled,
      hydraulicRequired: hydPolicy.required,
      hydraulicPlacementAllowed: hydPolicy.placementAllowed,
      maxHydraulicCylinders: hydPolicy.maxCylinders,
      placedHydraulicCount,
      preplacedHydraulicCount: hydPolicy.preplacedCount,
      hydraulicModeLabel: hydPolicy.shortLabel,
      hydraulicPosition: hydPos,
      hydraulicLoad: hydLoad,
      hydraulicPhase: hydPhase,
      hydraulicOverloaded: hydOverloaded,
      hydraulics: hydItems,
      criticalWarning,
      zoomPct: Math.round((this.camera.zoom / Math.max(1, this.baseFitZoom)) * 100),
      specialBadge: lvl.specialBadge,
      starsCollected: this.sim?.starsCollected ?? 0,
      starsTotal: lvl.bonusStars?.length ?? 0,
      outcome: this.outcome,
      levelProgress: this.saved.progress,
    });
  }
}

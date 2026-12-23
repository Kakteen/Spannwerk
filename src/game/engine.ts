import { sound } from './audio';
import { HYDRAULIC_SPEC } from './materials';
import { computeCameraFit } from './difficulty';
import {
  getLevelByIndex,
  LEVEL_CHAPTERS,
  LEVELS,
  SECRET_LEVEL_INDEX,
} from './levels';
import { MATERIALS } from './materials';
import { ParticlePool } from './particles';
import {
  computeMaxSlopePct,
  createSimulation,
  stepSimulation,
} from './physics';
import { Camera, PreviewState, renderFrame, screenToWorld } from './renderer';
import {
  calculateBridgeCost,
  calculateStarRating,
  clampToBuildBounds,
  cloneBlueprint,
  findMemberAt,
  findHydraulicAt,
  findSnapNode,
  pruneOrphanNodes,
  snapToGrid,
  validateMember,
  validateHydraulic,
  clampHydraulicLength,
} from './rules';
import { loadSavedData, persistSavedData, recordLevelCompletion, saveLevelBlueprint } from './storage';
import {
  BlueprintData,
  GameScreen,
  HudSnapshot,
  HydraulicData,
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
  private selectedHydraulicId: string | null = null;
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
  private activePointers = new Map<number, Vec2>();
  private pinchState: { prevDist: number; prevMidX: number; prevMidY: number } | null = null;
  private multiTouchGestureActive: boolean = false;
  private movingNodeOrigin: { id: string; x: number; y: number } | null = null;
  private pendingTouchErase: {
    pointerId: number;
    world: Vec2;
    startTime: number;
    committed: boolean;
  } | null = null;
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
      index === SECRET_LEVEL_INDEX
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
      }
      this.blueprint = { nodes, members };
    } else if (lvl.starterBlueprint && lvl.starterBlueprint.members.length > 0) {
      this.blueprint = cloneBlueprint(lvl.starterBlueprint);
    } else {
      this.blueprint = {
        nodes: lvl.anchors.map((a) => ({ ...a })),
        members: [],
      };
    }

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
    this.selectedHydraulicId = null;

    // Ensure active tool is available for this level
    if (
      this.activeTool !== 'erase' &&
      this.activeTool !== 'move' &&
      this.activeTool !== 'hydraulic' &&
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

  private hydraulicToolAllowed(): boolean {
    const policy = this.level.hydraulicPolicy;
    return policy?.mode !== 'forbidden' && (policy?.mode !== 'preplaced');
  }

  public selectHydraulic(id: string | null) {
    this.selectedHydraulicId = id;
    if (id) this.activeTool = 'move';
    this.emitHud(true);
  }

  private addHydraulicBetween(start: { id?: string; pos: Vec2 }, end: { id?: string; pos: Vec2 }) {
    if (this.mode !== 'build' || !this.hydraulicToolAllowed()) return false;
    const existing = this.blueprint.hydraulics ?? [];
    const policy = this.level.hydraulicPolicy;
    if (policy?.maxCount !== undefined && existing.length >= policy.maxCount) return false;
    const validation = validateHydraulic(start.pos, end.pos, existing, start.id, end.id, this.blueprint.members);
    if (!validation.ok) return false;
    this.pushUndo();
    let a = start.id;
    if (!a) { a = `n_${++this.nextIdCounter}`; this.blueprint.nodes.push({ id:a,x:start.pos.x,y:start.pos.y,fixed:false }); }
    let b = end.id;
    if (!b) { b = `n_${++this.nextIdCounter}`; this.blueprint.nodes.push({ id:b,x:end.pos.x,y:end.pos.y,fixed:false }); }
    const id = `h_${++this.nextIdCounter}`;
    const h: HydraulicData = { id,a,b,minLength:HYDRAULIC_SPEC.minLength,maxLength:HYDRAULIC_SPEC.maxLength,targetLength:clampHydraulicLength(validation.length),triggerMode:'immediate' };
    this.blueprint.hydraulics = [...existing,h];
    this.selectedHydraulicId = id;
    this.saveCurrentBlueprint();
    sound.playPlace('steel');
    this.emitHud(true);
    return true;
  }

  public updateHydraulic(id: string, patch: Partial<Pick<HydraulicData,'minLength'|'maxLength'|'targetLength'|'triggerMode'>>) {
    if (this.mode !== 'build') return;
    const hydraulics = this.blueprint.hydraulics ?? [];
    const h = hydraulics.find((item) => item.id === id);
    if (!h || h.locked) return;
    this.pushUndo();
    Object.assign(h, patch);
    h.minLength = clampHydraulicLength(h.minLength);
    h.maxLength = Math.max(h.minLength, clampHydraulicLength(h.maxLength));
    h.targetLength = clampHydraulicLength(h.targetLength,h.minLength,h.maxLength);
    this.saveCurrentBlueprint();
    this.emitHud(true);
  }

  public deleteSelectedHydraulic() {
    if (this.mode !== 'build' || !this.selectedHydraulicId) return;
    const h = (this.blueprint.hydraulics ?? []).find((item) => item.id === this.selectedHydraulicId);
    if (!h || h.locked) return;
    this.pushUndo();
    this.blueprint = pruneOrphanNodes({ ...this.blueprint, hydraulics:(this.blueprint.hydraulics ?? []).filter((item) => item.id !== h.id) });
    this.selectedHydraulicId = null;
    this.saveCurrentBlueprint();
    sound.playDelete();
    this.emitHud(true);
  }

  public setHydraulicTargetLive(id: string, targetLength: number) {
    const h = this.sim?.hydraulics.find((item) => item.id === id);
    if (!h || h.broken) return;
    h.targetLength = clampHydraulicLength(targetLength,h.minLength,h.maxLength);
    h.triggered = true;
    this.emitHud(false);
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
    if (lockedMembers.length >= this.blueprint.members.length &&
        lockedHydraulics.length >= (this.blueprint.hydraulics ?? []).length) return;

    this.pushUndo();
    const keptNodeIds = new Set<string>();
    for (const m of lockedMembers) {
      keptNodeIds.add(m.a);
      keptNodeIds.add(m.b);
    }
    for (const h of lockedHydraulics) {
      keptNodeIds.add(h.a);
      keptNodeIds.add(h.b);
    }
    const anchorIds = new Set(this.level.anchors.map((a) => a.id));
    this.blueprint = {
      nodes: [
        ...this.level.anchors.map((a) => ({ ...a })),
        ...this.blueprint.nodes.filter((n) => !anchorIds.has(n.id) && keptNodeIds.has(n.id)).map((n) => ({ ...n })),
      ],
      members: lockedMembers.map((m) => ({ ...m })),
      hydraulics: lockedHydraulics.map((h) => ({ ...h })),
    };
    this.selectedHydraulicId = null;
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
    if (
      tool !== 'erase' &&
      tool !== 'move' &&
      tool !== 'hydraulic' &&
      !this.level.availableMaterials.includes(tool)
    ) {
      return;
    }
    if (tool === 'hydraulic' && !this.hydraulicToolAllowed()) return;
    this.activeTool = tool;
    this.selectedHydraulicId = null;
    this.dragStartNode = null;
    this.movingNodeId = null;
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

  private canMoveNodeTo(nodeId: string, position: Vec2): boolean {
    const nodeMap = new Map(this.blueprint.nodes.map((node) => [node.id, node]));
    const movedNode = nodeMap.get(nodeId);
    if (!movedNode) return false;

    const getLength = (aId: string, bId: string): number | null => {
      const a = aId === nodeId ? position : nodeMap.get(aId);
      const b = bId === nodeId ? position : nodeMap.get(bId);
      if (!a || !b) return null;
      return Math.hypot(b.x - a.x, b.y - a.y);
    };

    // Moving a shared node must never stretch any connected member beyond
    // its material's engineering limits (or collapse it below its minimum).
    for (const member of this.blueprint.members) {
      if (member.a !== nodeId && member.b !== nodeId) continue;
      const length = getLength(member.a, member.b);
      if (length === null) return false;
      const spec = MATERIALS[member.material];
      if (length < spec.minLength - 0.001 || length > spec.maxLength + 0.001) {
        return false;
      }
    }

    // Hydraulics have their own fixed physical length limits.
    for (const hydraulic of this.blueprint.hydraulics ?? []) {
      if (hydraulic.a !== nodeId && hydraulic.b !== nodeId) continue;
      const length = getLength(hydraulic.a, hydraulic.b);
      if (
        length === null ||
        length < hydraulic.minLength - 0.001 ||
        length > hydraulic.maxLength + 0.001
      ) {
        return false;
      }
    }

    return true;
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

  private deleteMemberAt(worldPos: Vec2): boolean {
    const hit = findMemberAt(worldPos, this.blueprint, 0.34);
    if (!hit || hit.locked) return false;
    this.pushUndo();
    this.blueprint = pruneOrphanNodes({
      nodes: this.blueprint.nodes,
      members: this.blueprint.members.filter((m) => m.id !== hit.id),
    });
    this.saveCurrentBlueprint();
    sound.playDelete();
    this.emitHud(true);
    return true;
  }

  private startPinchFromActivePointers() {
    const pts = Array.from(this.activePointers.values());
    if (pts.length < 2) {
      this.pinchState = null;
      return;
    }
    const p1 = pts[0];
    const p2 = pts[1];
    this.pinchState = {
      prevDist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
      prevMidX: (p1.x + p2.x) * 0.5,
      prevMidY: (p1.y + p2.y) * 0.5,
    };
  }

  private cancelBuildInteractionForMultiTouch() {
    this.dragStartNode = null;
    this.panning = null;
    this.isErasingDrag = false;
    this.pendingTouchErase = null;
    this.hoveredNodeId = null;
    this.hoveredMemberId = null;
    this.hoveredGridPos = null;
    if (this.movingNodeId && this.movingNodeOrigin) {
      const node = this.blueprint.nodes.find((n) => n.id === this.movingNodeOrigin!.id);
      if (node && !node.fixed) {
        node.x = this.movingNodeOrigin.x;
        node.y = this.movingNodeOrigin.y;
      }
      if (this.undoStack.length > 0) {
        this.undoStack.pop();
      }
    }
    this.movingNodeId = null;
    this.movingNodeOrigin = null;
  }

  private applyPinchAndPan() {
    if (!this.pinchState || this.activePointers.size < 2) return;
    const pts = Array.from(this.activePointers.values());
    const p1 = pts[0];
    const p2 = pts[1];
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const midX = (p1.x + p2.x) * 0.5;
    const midY = (p1.y + p2.y) * 0.5;

    const rect = this.canvas.getBoundingClientRect();
    const prevSx = this.pinchState.prevMidX - rect.left;
    const prevSy = this.pinchState.prevMidY - rect.top;
    const worldAtPrevMid = screenToWorld(prevSx, prevSy, this.camera, this.width, this.height);

    if (this.pinchState.prevDist >= 10 && dist >= 10) {
      const factor = dist / this.pinchState.prevDist;
      this.camera.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.camera.zoom * factor));
    }

    const currSx = midX - rect.left;
    const currSy = midY - rect.top;
    const worldAtCurrMid = screenToWorld(currSx, currSy, this.camera, this.width, this.height);
    this.camera.cx += worldAtPrevMid.x - worldAtCurrMid.x;
    this.camera.cy += worldAtPrevMid.y - worldAtCurrMid.y;

    // Keep camera inside generous level bounds so the bridge never gets lost off-screen
    const b = this.level.bounds;
    this.camera.cx = Math.max(b.minX - 10, Math.min(b.maxX + 10, this.camera.cx));
    this.camera.cy = Math.max(b.minY - 8, Math.min(b.maxY + 8, this.camera.cy));

    this.pinchState = { prevDist: dist, prevMidX: midX, prevMidY: midY };
    this.userAdjustedCamera = true;
    this.emitHud(false);
  }

  private onPointerDown = (e: PointerEvent) => {
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.screen !== 'playing') return;

    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic events
    }

    if (this.activePointers.size > 1) {
      // Transition cleanly into two-finger pinch-zoom + pan without altering the bridge
      this.cancelBuildInteractionForMultiTouch();
      this.multiTouchGestureActive = true;
      this.startPinchFromActivePointers();
      return;
    }

    if (this.multiTouchGestureActive) return;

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

    if (this.activeTool === 'hydraulic') {
      const hit = findHydraulicAt(world, this.blueprint);
      if (hit) { this.selectedHydraulicId = hit.id; this.emitHud(true); return; }
      this.selectedHydraulicId = null;
    }

    // Right click always deletes immediately; touch erase defers briefly so pinch-zoom never deletes
    if (e.button === 2 || this.activeTool === 'erase') {
      if (e.pointerType === 'touch' && e.button !== 2) {
        this.pendingTouchErase = {
          pointerId: e.pointerId,
          world,
          startTime: performance.now(),
          committed: false,
        };
      } else {
        this.isErasingDrag = true;
        this.deleteMemberAt(world);
      }
      return;
    }

    if (this.activeTool === 'move') {
      const hitNode = findSnapNode(world, this.blueprint.nodes, 0.45);
      if (hitNode && !hitNode.fixed) {
        this.movingNodeOrigin = { id: hitNode.id, x: hitNode.x, y: hitNode.y };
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
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (this.activePointers.size >= 2) {
      if (this.screen === 'playing') {
        if (!this.pinchState) {
          this.startPinchFromActivePointers();
        } else {
          this.applyPinchAndPan();
        }
      }
      return;
    }

    if (this.multiTouchGestureActive) return;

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

    if (this.pendingTouchErase && this.pendingTouchErase.pointerId === e.pointerId) {
      if (!this.pendingTouchErase.committed) {
        if (performance.now() - this.pendingTouchErase.startTime >= 110) {
          this.pendingTouchErase.committed = true;
          this.isErasingDrag = true;
          this.deleteMemberAt(this.pendingTouchErase.world);
          this.deleteMemberAt(world);
        }
        return;
      }
    }

    if (this.isErasingDrag) {
      this.deleteMemberAt(world);
      return;
    }

    if (this.movingNodeId) {
      const node = this.blueprint.nodes.find((n) => n.id === this.movingNodeId);
      if (node && !node.fixed) {
        const snapped = snapToGrid(clampToBuildBounds(world, this.level.buildBounds));
        // Reject invalid positions instead of allowing the move tool to create
        // overlong/undersized members by dragging an existing joint.
        if (this.canMoveNodeTo(node.id, snapped)) {
          node.x = snapped.x;
          node.y = snapped.y;
          this.emitHud(false);
        }
      }
      return;
    }

    const snapNode = findSnapNode(world, this.blueprint.nodes, 0.42);
    this.hoveredNodeId = snapNode?.id ?? null;
    this.hoveredGridPos = snapNode ? null : snapToGrid(clampToBuildBounds(world, this.level.buildBounds));
    this.hoveredMemberId =
      this.activeTool === 'erase' ? findMemberAt(world, this.blueprint, 0.34)?.id ?? null : null;
  };

  private finishPointer = (e: PointerEvent, cancelled: boolean) => {
    this.activePointers.delete(e.pointerId);
    if (this.canvas.hasPointerCapture(e.pointerId)) {
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }
    }

    if (this.activePointers.size >= 2) {
      this.startPinchFromActivePointers();
      return;
    }

    this.pinchState = null;

    if (this.multiTouchGestureActive) {
      if (this.activePointers.size === 0) {
        this.multiTouchGestureActive = false;
      }
      return;
    }

    if (this.panning) {
      this.panning = null;
      return;
    }

    if (this.pendingTouchErase && this.pendingTouchErase.pointerId === e.pointerId) {
      const pending = this.pendingTouchErase;
      this.pendingTouchErase = null;
      this.isErasingDrag = false;
      if (!cancelled && !pending.committed) {
        this.deleteMemberAt(pending.world);
      }
      return;
    }

    if (this.isErasingDrag) {
      this.isErasingDrag = false;
      return;
    }

    if (this.movingNodeId) {
      this.movingNodeId = null;
      this.movingNodeOrigin = null;
      this.saveCurrentBlueprint();
      this.emitHud(true);
      return;
    }

    if (this.dragStartNode && this.activeTool !== 'erase' && this.activeTool !== 'move') {
      const start = this.dragStartNode;
      this.dragStartNode = null;
      if (!cancelled) {
        const world = this.clientToWorld(e.clientX, e.clientY);
        const endSnapped = this.getSnappedBuildPoint(world, start.id);
        const end = { id: endSnapped.node?.id, pos: endSnapped.pos };
        if (this.activeTool === 'hydraulic') this.addHydraulicBetween(start, end);
        else this.addMemberBetween(start, end, this.activeTool);
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    this.finishPointer(e, false);
  };

  private onPointerCancel = (e: PointerEvent) => {
    this.finishPointer(e, true);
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
    else if (e.code === 'KeyX' || e.code === 'Delete' || e.code === 'Backspace') this.setTool('erase');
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
    this.pinchState = null;
    this.multiTouchGestureActive = false;
    this.spaceHeld = false;
    this.panning = null;
    this.dragStartNode = null;
    this.movingNodeId = null;
    this.movingNodeOrigin = null;
    this.pendingTouchErase = null;
    this.isErasingDrag = false;
  };

  private bindEvents() {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerCancel);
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
    this.canvas.removeEventListener('pointercancel', this.onPointerCancel);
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
    if (this.activeTool === 'hydraulic') {
      const v = validateHydraulic(this.dragStartNode.pos, endSnapped.pos, this.blueprint.hydraulics ?? [], this.dragStartNode.id, endSnapped.node?.id, this.blueprint.members);
      return { startPos: this.dragStartNode.pos, endPos: endSnapped.pos, material: 'hydraulic', valid: v.ok, length: v.length, cost: v.cost, reason: v.reason };
    }
    const v = validateMember(
      this.dragStartNode.pos,
      endSnapped.pos,
      this.activeTool as MaterialType,
      this.blueprint.members,
      this.dragStartNode.id,
      endSnapped.node?.id
    );
    return {
      startPos: this.dragStartNode.pos,
      endPos: endSnapped.pos,
      material: this.activeTool as MaterialType,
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

    const chapterIdx = Math.max(0, Math.min(LEVEL_CHAPTERS.length - 1, Math.floor(Math.max(0, this.levelIndex) / 10)));
    const chapterName =
      this.levelIndex === SECRET_LEVEL_INDEX
        ? 'Geheimes Kapitel'
        : LEVEL_CHAPTERS[chapterIdx]?.name ?? 'Kampagne';

    let criticalWarning: string | null = null;
    if (this.mode === 'simulating' && this.sim) {
      if (this.sim.maxStress >= 0.92) criticalWarning = 'Kritische Tragwerk-Last!';
      else if (lvl.waterConfig && lvl.waterConfig.mode !== 'static' && liveWater < 2.2) {
        criticalWarning = 'Hochwasser erreicht Fahrbahn!';
      }
    }

    this.onHud({
      screen: this.screen,
      mode: this.mode,
      levelIndex: this.levelIndex,
      totalLevels: LEVELS.length,
      chapterName,
      season: lvl.season ?? getLevelSeason(this.levelIndex),
      levelName: lvl.name,
      levelSubtitle: lvl.subtitle,
      levelHint: lvl.hint,
      archetypeLabel: lvl.archetype,
      budget: lvl.budget,
      cost,
      overBudget: cost > lvl.budget,
      memberCount: this.blueprint.members.length,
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
      criticalWarning,
      zoomPct: Math.round((this.camera.zoom / Math.max(1, this.baseFitZoom)) * 100),
      specialBadge: lvl.specialBadge,
      starsCollected: this.sim?.starsCollected ?? 0,
      starsTotal: lvl.bonusStars?.length ?? 0,
      outcome: this.outcome,
      levelProgress: this.saved.progress,
      hydraulicEnabled: (lvl.hydraulicPolicy?.mode ?? 'optional') !== 'forbidden',
      hydraulicToolAllowed: this.hydraulicToolAllowed(),
      hydraulicPolicyMode: lvl.hydraulicPolicy?.mode ?? 'optional',
      hydraulicCount: (this.blueprint.hydraulics ?? []).length,
      hydraulicMaxCount: lvl.hydraulicPolicy?.maxCount ?? null,
      selectedHydraulicId: this.selectedHydraulicId,
      selectedHydraulic: (() => { const h = (this.blueprint.hydraulics ?? []).find((item) => item.id === this.selectedHydraulicId); if (!h) return null; const a = this.blueprint.nodes.find((n) => n.id === h.a); const b = this.blueprint.nodes.find((n) => n.id === h.b); const currentLength = a && b ? Math.hypot(b.x-a.x,b.y-a.y) : h.targetLength; return { id:h.id,currentLength,minLength:h.minLength,maxLength:h.maxLength,targetLength:h.targetLength,triggerMode:h.triggerMode,locked:!!h.locked,label:h.label }; })(),
      hydraulics: (this.sim?.hydraulics ?? []).map((h) => ({ id:h.id,label:h.label ?? h.id,currentLength:h.currentLength,minLength:h.minLength,maxLength:h.maxLength,targetLength:h.targetLength,triggerMode:h.triggerMode,triggered:h.triggered,stress:h.stress,broken:h.broken,locked:!!h.locked })),
    });
  }
}

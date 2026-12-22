import {
  drawBackgroundLandmarks,
  drawBonusStars,
  drawClearanceZone,
  drawForegroundLandmarks,
  drawWaterDecor,
  drawWindStreaks,
} from './landmarks';
import { HYDRAULIC_SPECS, MATERIALS } from './materials';
import { ParticlePool } from './particles';
import { sampleTerrainY } from './physics';
import { formatCurrency, formatLength, GRID_STEP, stressToColor } from './rules';
import {
  BlueprintData,
  getLevelSeason,
  HydraulicToolType,
  LevelDef,
  MaterialType,
  MemberData,
  NodeData,
  PlayMode,
  SeasonType,
  SimMember,
  SimState,
  SimVehicle,
  TreeProp,
  Vec2,
} from './types';

export interface Camera {
  cx: number;
  cy: number;
  zoom: number; // pixels per world meter
  shakeX: number;
  shakeY: number;
}

export interface PreviewState {
  startPos: Vec2;
  endPos: Vec2;
  material: MaterialType | HydraulicToolType;
  valid: boolean;
  length: number;
  cost: number;
  reason?: string;
}

export interface RenderContextState {
  level: LevelDef;
  blueprint: BlueprintData;
  sim: SimState | null;
  mode: PlayMode;
  isTitle: boolean;
  showGrid: boolean;
  showStress: boolean;
  showGhost: boolean;
  hoveredNodeId: string | null;
  hoveredMemberId: string | null;
  hoveredGridPos: Vec2 | null;
  preview: PreviewState | null;
  particles: ParticlePool;
  camera: Camera;
  worldTime: number;
  width: number;
  height: number;
}

export function worldToScreen(wx: number, wy: number, cam: Camera, w: number, h: number): Vec2 {
  return {
    x: (wx - cam.cx) * cam.zoom + w * 0.5 + cam.shakeX,
    y: (wy - cam.cy) * cam.zoom + h * 0.5 + cam.shakeY,
  };
}

export function screenToWorld(sx: number, sy: number, cam: Camera, w: number, h: number): Vec2 {
  return {
    x: (sx - w * 0.5 - cam.shakeX) / cam.zoom + cam.cx,
    y: (sy - h * 0.5 - cam.shakeY) / cam.zoom + cam.cy,
  };
}

export function renderFrame(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { width: w, height: h, camera, level, worldTime } = state;
  const season: SeasonType = level.season ?? getLevelSeason(level.index);

  // 1. Seasonal daylight sky gradient & per-level skyMood tint (special obsidian-crimson sky for Level -1)
  const isAbyss = level.id === 'level_minus_1';
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  const mood = level.skyMood ?? 'crisp';
  if (isAbyss) {
    skyGrad.addColorStop(0, '#120d16');
    skyGrad.addColorStop(0.45, '#2b1620');
    skyGrad.addColorStop(0.78, '#5c1f24');
    skyGrad.addColorStop(1, '#261419');
  } else if (mood === 'twilight') {
    skyGrad.addColorStop(0, '#1e293b');
    skyGrad.addColorStop(0.45, '#475569');
    skyGrad.addColorStop(0.8, '#c27b5f');
    skyGrad.addColorStop(1, '#f4d3b3');
  } else if (mood === 'storm') {
    skyGrad.addColorStop(0, '#334155');
    skyGrad.addColorStop(0.48, '#52657a');
    skyGrad.addColorStop(0.84, '#94a3b8');
    skyGrad.addColorStop(1, '#cbd5e1');
  } else if (mood === 'dawn') {
    skyGrad.addColorStop(0, '#5b7aa1');
    skyGrad.addColorStop(0.44, '#c08fa5');
    skyGrad.addColorStop(0.78, '#f6b99d');
    skyGrad.addColorStop(1, '#fef0d6');
  } else if (mood === 'golden') {
    skyGrad.addColorStop(0, '#3c6ea5');
    skyGrad.addColorStop(0.48, '#7ea8cc');
    skyGrad.addColorStop(0.82, '#f3d09f');
    skyGrad.addColorStop(1, '#fef3c7');
  } else if (mood === 'mist') {
    skyGrad.addColorStop(0, '#7c93a6');
    skyGrad.addColorStop(0.5, '#b6c8d4');
    skyGrad.addColorStop(0.85, '#dce7ed');
    skyGrad.addColorStop(1, '#eef5f7');
  } else if (season === 'winter') {
    skyGrad.addColorStop(0, '#54687d');
    skyGrad.addColorStop(0.48, '#8ba2b8');
    skyGrad.addColorStop(0.82, '#c9d8e8');
    skyGrad.addColorStop(1, '#e8f0f8');
  } else if (season === 'autumn') {
    skyGrad.addColorStop(0, '#51617a');
    skyGrad.addColorStop(0.42, '#8d8ea6');
    skyGrad.addColorStop(0.78, '#d4a373');
    skyGrad.addColorStop(1, '#faebd7');
  } else if (season === 'desert') {
    skyGrad.addColorStop(0, '#2563eb');
    skyGrad.addColorStop(0.45, '#60a5fa');
    skyGrad.addColorStop(0.8, '#fdba74');
    skyGrad.addColorStop(1, '#fef3c7');
  } else if (season === 'jungle') {
    skyGrad.addColorStop(0, '#0f766e');
    skyGrad.addColorStop(0.46, '#2dd4bf');
    skyGrad.addColorStop(0.82, '#bef264');
    skyGrad.addColorStop(1, '#ecfccb');
  } else if (season === 'summer') {
    skyGrad.addColorStop(0, '#3a7bd5');
    skyGrad.addColorStop(0.46, '#60a5fa');
    skyGrad.addColorStop(0.82, '#bfdbfe');
    skyGrad.addColorStop(1, '#e0f2fe');
  } else {
    // spring
    skyGrad.addColorStop(0, '#89bde0');
    skyGrad.addColorStop(0.52, '#c4e0f2');
    skyGrad.addColorStop(0.84, '#edf5f7');
    skyGrad.addColorStop(1, '#d8edf0');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle seasonal sun disc in upper negative space (seed-varied horizontal angle)
  const seedMod = ((level.mountainSeed ?? level.index * 37) % 5);
  const sunX = w * (0.18 + (seedMod === 2 ? 0.64 : seedMod * 0.16));
  const sunY = h * (isAbyss ? 0.28 : mood === 'dawn' || mood === 'twilight' ? 0.34 : season === 'autumn' ? 0.22 : season === 'winter' ? 0.18 : 0.15);
  const sunHalo = ctx.createRadialGradient(
    sunX,
    sunY,
    8,
    sunX,
    sunY,
    isAbyss ? 175 : season === 'desert' ? 210 : season === 'summer' ? 180 : 140
  );
  if (isAbyss) {
    sunHalo.addColorStop(0, 'rgba(252, 165, 165, 0.72)');
    sunHalo.addColorStop(0.28, 'rgba(220, 38, 38, 0.42)');
    sunHalo.addColorStop(1, 'rgba(127, 29, 29, 0)');
  } else if (mood === 'storm') {
    sunHalo.addColorStop(0, 'rgba(226, 232, 240, 0.45)');
    sunHalo.addColorStop(1, 'rgba(226, 232, 240, 0)');
  } else if (mood === 'dawn' || mood === 'twilight') {
    sunHalo.addColorStop(0, 'rgba(255, 228, 181, 0.96)');
    sunHalo.addColorStop(0.35, 'rgba(249, 115, 22, 0.38)');
    sunHalo.addColorStop(1, 'rgba(249, 115, 22, 0)');
  } else if (season === 'desert') {
    sunHalo.addColorStop(0, 'rgba(255, 251, 224, 0.98)');
    sunHalo.addColorStop(0.3, 'rgba(251, 146, 60, 0.48)');
    sunHalo.addColorStop(1, 'rgba(234, 88, 12, 0)');
  } else if (season === 'jungle') {
    sunHalo.addColorStop(0, 'rgba(254, 249, 195, 0.92)');
    sunHalo.addColorStop(0.32, 'rgba(163, 230, 53, 0.32)');
    sunHalo.addColorStop(1, 'rgba(163, 230, 53, 0)');
  } else if (season === 'winter') {
    sunHalo.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
    sunHalo.addColorStop(0.3, 'rgba(235, 245, 255, 0.42)');
    sunHalo.addColorStop(1, 'rgba(235, 245, 255, 0)');
  } else if (season === 'autumn' || mood === 'golden') {
    sunHalo.addColorStop(0, 'rgba(255, 230, 180, 0.96)');
    sunHalo.addColorStop(0.35, 'rgba(251, 191, 36, 0.4)');
    sunHalo.addColorStop(1, 'rgba(245, 158, 11, 0)');
  } else if (season === 'summer') {
    sunHalo.addColorStop(0, 'rgba(255, 252, 235, 0.96)');
    sunHalo.addColorStop(0.32, 'rgba(255, 245, 200, 0.45)');
    sunHalo.addColorStop(1, 'rgba(255, 245, 200, 0)');
  } else {
    sunHalo.addColorStop(0, 'rgba(255, 250, 232, 0.92)');
    sunHalo.addColorStop(0.28, 'rgba(255, 248, 220, 0.36)');
    sunHalo.addColorStop(1, 'rgba(255, 248, 220, 0)');
  }
  ctx.fillStyle = sunHalo;
  ctx.fillRect(sunX - 210, sunY - 210, 420, 420);

  // 2. Drifting stylized clouds (screen-space parallax)
  drawClouds(ctx, w, h, worldTime, season, mood, isAbyss);

  // 3. Layered Alpine mountains (unique silhouette per level)
  drawMountainLayers(ctx, w, h, camera, season, level.mountainSeed ?? level.index * 31 + 7);

  // Enter world-space transform
  ctx.save();
  ctx.translate(w * 0.5 + camera.shakeX, h * 0.5 + camera.shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.cx, -camera.cy);

  // 3.5. Background landmarks (waterfalls, hot air balloons, natural rock arches, dams)
  drawBackgroundLandmarks(ctx, level, worldTime, season);

  // 4. Water surface stretching continuously across the canyon behind cliffs (live dynamic water!)
  const liveWaterLevel = state.sim?.waterLevel ?? level.waterLevel;
  const liveCurrent = state.sim?.waterCurrent ?? level.waterConfig?.currentForce ?? 0;
  drawWaterBack(ctx, level, worldTime, camera, w, h, season, liveWaterLevel, liveCurrent);
  drawWaterDecor(ctx, { ...level, waterLevel: liveWaterLevel }, worldTime);
  if (level.waterConfig && !state.isTitle) {
    drawWaterGaugeAndLocks(ctx, level, liveWaterLevel, camera.zoom);
  }

  // 4.5. Optional clearance corridor & animated vessel (ship/sailboat/ferry/balloon)
  if (level.clearanceZone && !state.isTitle) {
    drawClearanceZone(ctx, level.clearanceZone, worldTime, camera.zoom);
  }

  // 5. Drafting blueprint grid in build mode
  if (state.showGrid && state.mode === 'build' && !state.isTitle) {
    drawDraftingGrid(ctx, level, camera);
  }

  // 6. Faceted low-poly cliff abutments, piers, towers & road approaches
  drawCliffsAndRoads(ctx, level, season);

  // 7. Stylized seasonal trees on cliffs
  for (const tree of level.trees) {
    drawTree(ctx, tree, worldTime, season);
  }

  // 8. Foreground signature landmarks (windmill, castle, cabin, factory, crane, lighthouse, snowman...)
  drawForegroundLandmarks(ctx, level, worldTime, season);

  // 9. Start chevron, waving Goal flag banner & subtle elevation delta marker
  drawStartAndGoalMarkers(ctx, level, worldTime);
  if (!state.isTitle && level.elevation && Math.abs(level.elevation.leftY - level.elevation.rightY) >= 0.2) {
    drawElevationCallout(ctx, level, camera.zoom);
  }

  // 9.5. Optional glowing bonus star checkpoints
  if (!state.isTitle) {
    drawBonusStars(ctx, level, state.sim, worldTime);
  }

  // 10. Ghost reference solution (Tipp toggle)
  if (state.showGhost && state.mode === 'build' && !state.isTitle) {
    drawGhostBlueprint(ctx, level.solution, camera.zoom);
  }

  // 10.5. Vertical lift guide rails & hydraulic actuators behind bridge nodes
  drawHydraulicGuides(ctx, state.blueprint, level);
  drawHydraulics(ctx, level, state.blueprint, state.sim, camera.zoom);

  // 11. Bridge structure (either static blueprint or live simulated bridge)
  if (state.mode === 'simulating' && state.sim) {
    drawSimulatedMembers(ctx, state.sim, state.showStress, camera.zoom);
    drawCounterweights(ctx, state.blueprint, state.sim);
    drawSimulatedNodes(ctx, state.sim, camera.zoom);
  } else {
    drawBlueprintMembers(ctx, state.blueprint, state.hoveredMemberId, camera.zoom);
    drawCounterweights(ctx, state.blueprint, null);
    drawBlueprintNodes(ctx, state.blueprint, state.hoveredNodeId, camera.zoom);
  }

  // 12. Vehicles (respecting actual terrain slope & startY elevation!)
  const leftY = level.elevation?.leftY ?? 0;
  if (state.mode === 'simulating' && state.sim) {
    for (const v of state.sim.vehicles) {
      drawVehicle(ctx, v, camera.zoom);
    }
  } else if (!state.isTitle) {
    // Show vehicles parked flush & tilted on the approach road during build mode
    for (const spec of level.vehicles) {
      const rx = spec.startX - spec.wheelBase * 0.5;
      const fx = spec.startX + spec.wheelBase * 0.5;
      const rearGroundY = sampleTerrainY(level.terrainSegments, rx, spec.startY ?? leftY);
      const frontGroundY = sampleTerrainY(level.terrainSegments, fx, spec.startY ?? leftY);
      const rearY = rearGroundY - spec.wheelRadius;
      const frontY = frontGroundY - spec.wheelRadius;
      const slopeAngle = Math.atan2(frontY - rearY, fx - rx);
      const midX = (rx + fx) * 0.5;
      const midY = (rearY + frontY) * 0.5;
      const goalY = spec.goalY ?? level.goalY ?? level.elevation?.rightY ?? 0;
      const staticV: SimVehicle = {
        spec,
        rear: {
          x: rx,
          y: rearY,
          px: 0,
          py: 0,
          vx: 0,
          vy: 0,
          radius: spec.wheelRadius,
          invMass: 0,
          angle: 0,
          grounded: true,
          hitWater: false,
        },
        front: {
          x: fx,
          y: frontY,
          px: 0,
          py: 0,
          vx: 0,
          vy: 0,
          radius: spec.wheelRadius,
          invMass: 0,
          angle: 0,
          grounded: true,
          hitWater: false,
        },
        cx: midX + Math.sin(slopeAngle) * spec.bodyHeight * 0.52,
        cy: midY - Math.cos(slopeAngle) * spec.bodyHeight * 0.52,
        angle: slopeAngle,
        goalY,
        reachedGoal: false,
        failed: false,
        stuckTime: 0,
        elapsed: 0,
        maxXReached: spec.startX,
        flippedTime: 0,
      };
      drawVehicle(ctx, staticV, camera.zoom);
    }
  }

  // 13. Build mode hover snap indicator & preview segment
  if (state.mode === 'build' && !state.isTitle) {
    if (state.hoveredGridPos && !state.preview) {
      ctx.save();
      ctx.strokeStyle = 'rgba(22, 101, 130, 0.55)';
      ctx.lineWidth = 1.5 / camera.zoom;
      ctx.beginPath();
      ctx.arc(state.hoveredGridPos.x, state.hoveredGridPos.y, 0.16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (state.preview) {
      drawPreviewSegment(ctx, state.preview, camera.zoom);
    }
  }

  // 14. Particles
  state.particles.draw(ctx);

  // 15. Subtle sunlit water shimmer highlights ONLY inside the canyon gap
  drawWaterHighlights(ctx, level, worldTime, camera, w, h, season, liveWaterLevel, liveCurrent);

  ctx.restore();

  // 16. Screen-space ambient seasonal weather overlay, storm rain, embers & crosswind streaks
  drawWeatherOverlay(ctx, w, h, season, worldTime);
  if (mood === 'storm' && !state.isTitle) {
    drawStormRain(ctx, w, h, worldTime, level.wind?.force ?? -1.5, isAbyss);
  }
  if (isAbyss && !state.isTitle) {
    drawAbyssEmbers(ctx, w, h, worldTime);
  }
  if (level.wind && !state.isTitle) {
    drawWindStreaks(ctx, w, h, level.wind, worldTime);
  }
}

function drawStormRain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number,
  windForce: number,
  isAbyss: boolean
) {
  ctx.save();
  ctx.strokeStyle = isAbyss ? 'rgba(254, 202, 202, 0.24)' : 'rgba(226, 232, 240, 0.28)';
  ctx.lineWidth = 1.2;
  const slant = Math.max(-18, Math.min(18, windForce * 3.2));
  const count = 48;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const px = (((i * 97.3 + time * windForce * 36) % (w + 120)) + (w + 120)) % (w + 120) - 60;
    const py = (((i * 53.7 + time * (420 + (i % 5) * 45)) % (h + 60)) + (h + 60)) % (h + 60) - 30;
    ctx.moveTo(px, py);
    ctx.lineTo(px + slant, py + 22);
  }
  ctx.stroke();
  ctx.restore();
}

function drawAbyssEmbers(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number
) {
  ctx.save();
  for (let i = 0; i < 24; i++) {
    const ex = (((i * 113.1 - time * (28 + (i % 4) * 9)) % (w + 80)) + (w + 80)) % (w + 80) - 40;
    const ey = h - (((i * 71.9 + time * (32 + (i % 3) * 14)) % (h + 40)) + (h + 40)) % (h + 40);
    const pulse = 0.45 + Math.sin(time * 4.2 + i) * 0.35;
    ctx.fillStyle = i % 3 === 0 ? `rgba(251, 191, 36, ${pulse})` : `rgba(239, 68, 68, ${pulse})`;
    ctx.beginPath();
    ctx.arc(ex, ey, 1.8 + (i % 3) * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawClouds(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number,
  season: SeasonType,
  mood?: LevelDef['skyMood'],
  isAbyss?: boolean
) {
  ctx.save();
  ctx.fillStyle = isAbyss
    ? 'rgba(42, 24, 30, 0.58)'
    : mood === 'twilight'
      ? 'rgba(130, 138, 162, 0.44)'
      : mood === 'storm'
        ? 'rgba(148, 163, 184, 0.52)'
        : season === 'desert'
          ? 'rgba(255, 243, 224, 0.56)'
          : season === 'jungle'
            ? 'rgba(236, 253, 245, 0.76)'
            : season === 'winter'
              ? 'rgba(240, 245, 252, 0.82)'
              : season === 'autumn' || mood === 'golden'
                ? 'rgba(255, 248, 238, 0.72)'
                : season === 'summer'
                  ? 'rgba(255, 255, 255, 0.78)'
                  : 'rgba(255, 255, 255, 0.72)';
  const clouds = [
    { baseX: 0.12, y: 0.14, scale: 1.0, speed: season === 'autumn' ? 8 : 6 },
    { baseX: 0.44, y: 0.09, scale: 1.25, speed: season === 'autumn' ? 6 : 4.5 },
    { baseX: 0.72, y: 0.22, scale: 0.85, speed: season === 'autumn' ? 9.5 : 7.2 },
    { baseX: 0.91, y: 0.12, scale: 0.95, speed: season === 'autumn' ? 7.5 : 5.5 },
  ];
  for (const c of clouds) {
    const x = ((c.baseX * w + time * c.speed) % (w + 260)) - 130;
    const y = c.y * h;
    const s = c.scale * 26;
    ctx.beginPath();
    ctx.arc(x, y, s * 0.85, 0, Math.PI * 2);
    ctx.arc(x + s * 0.75, y - s * 0.2, s * 1.05, 0, Math.PI * 2);
    ctx.arc(x + s * 1.65, y, s * 0.8, 0, Math.PI * 2);
    ctx.arc(x + s * 0.85, y + s * 0.28, s * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMountainLayers(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cam: Camera,
  season: SeasonType,
  seed: number = 1
) {
  const pxOffset = -cam.cx * 3;
  const horizonY = h * 0.62 - cam.cy * 4;
  const hRand = (i: number) => Math.sin(seed * 12.9898 + i * 78.233) * 0.5 + 0.5;

  // Far range (unique peak profile per level!)
  ctx.fillStyle =
    season === 'winter'
      ? '#74879b'
      : season === 'autumn'
        ? '#6e6761'
        : season === 'desert'
          ? '#d6996b'
          : season === 'jungle'
            ? '#3e6e59'
            : season === 'summer'
              ? '#5b8ec0'
              : '#8eaec9';
  ctx.beginPath();
  ctx.moveTo(-40, h);
  const farPeaks: Array<[number, number]> = [
    [0.0, -(75 + hRand(0) * 60)],
    [0.14 + (hRand(1) - 0.5) * 0.05, -(130 + hRand(2) * 95)],
    [0.29 + (hRand(3) - 0.5) * 0.05, -(85 + hRand(4) * 55)],
    [0.45 + (hRand(5) - 0.5) * 0.06, -(160 + hRand(6) * 90)],
    [0.62 + (hRand(7) - 0.5) * 0.05, -(95 + hRand(8) * 70)],
    [0.78 + (hRand(9) - 0.5) * 0.05, -(140 + hRand(10) * 95)],
    [0.92 + (hRand(11) - 0.5) * 0.04, -(90 + hRand(12) * 60)],
    [1.08, -(120 + hRand(13) * 60)],
  ];
  for (const [fx, dy] of farPeaks) {
    ctx.lineTo(fx * w + pxOffset * 0.25, horizonY + dy);
  }
  ctx.lineTo(w + 40, h);
  ctx.closePath();
  ctx.fill();

  // Snow caps on alpine peaks, sunlit mesa streaks in desert, misty cloud crests in jungle
  if (season === 'desert') {
    ctx.fillStyle = 'rgba(253, 186, 116, 0.34)';
    for (let i = 1; i < farPeaks.length - 1; i += 2) {
      const [fx, dy] = farPeaks[i];
      const px = fx * w + pxOffset * 0.25;
      const py = horizonY + dy + 16;
      ctx.fillRect(px - 26, py, 52, 8);
    }
  } else if (season === 'jungle') {
    ctx.fillStyle = 'rgba(209, 250, 229, 0.22)';
    for (let i = 1; i < farPeaks.length - 1; i += 2) {
      const [fx, dy] = farPeaks[i];
      const px = fx * w + pxOffset * 0.25;
      const py = horizonY + dy + 35;
      ctx.beginPath();
      ctx.ellipse(px, py, 68, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle =
      season === 'winter' ? 'rgba(248, 250, 252, 0.95)' : 'rgba(255, 255, 255, 0.52)';
    for (let i = 1; i < farPeaks.length - 1; i++) {
      const [fx, dy] = farPeaks[i];
      if (season !== 'winter' && dy > -145) continue;
      const size = season === 'winter' ? Math.max(28, -dy * 0.34) : Math.max(20, -dy * 0.22);
      const px = fx * w + pxOffset * 0.25;
      const py = horizonY + dy;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - size * 0.9, py + size * 0.65);
      ctx.lineTo(px - size * 0.15, py + size * 0.45);
      ctx.lineTo(px + size * 0.25, py + size * 0.62);
      ctx.lineTo(px + size * 0.95, py + size * 0.58);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Mid range
  ctx.fillStyle =
    season === 'winter'
      ? '#55687b'
      : season === 'autumn'
        ? '#785e4f'
        : season === 'desert'
          ? '#aa5831'
          : season === 'jungle'
            ? '#244a39'
            : season === 'summer'
              ? '#475e74'
              : '#5a8071';
  ctx.beginPath();
  ctx.moveTo(-40, h);
  const midPeaks: Array<[number, number]> = [
    [-0.04, -(45 + hRand(20) * 40)],
    [0.12 + (hRand(21) - 0.5) * 0.05, -(85 + hRand(22) * 65)],
    [0.26 + (hRand(23) - 0.5) * 0.05, -(50 + hRand(24) * 45)],
    [0.4 + (hRand(25) - 0.5) * 0.06, -(90 + hRand(26) * 55)],
    [0.54 + (hRand(27) - 0.5) * 0.05, -(35 + hRand(28) * 45)],
    [0.7 + (hRand(29) - 0.5) * 0.05, -(85 + hRand(30) * 65)],
    [0.86 + (hRand(31) - 0.5) * 0.04, -(55 + hRand(32) * 50)],
    [1.05, -(95 + hRand(33) * 55)],
  ];
  for (const [fx, dy] of midPeaks) {
    ctx.lineTo(fx * w + pxOffset * 0.55, horizonY + dy + 28);
  }
  ctx.lineTo(w + 40, h);
  ctx.closePath();
  ctx.fill();

  if (season === 'winter') {
    ctx.fillStyle = 'rgba(235, 245, 255, 0.72)';
    for (const [fx, dy] of midPeaks) {
      const px = fx * w + pxOffset * 0.55;
      const py = horizonY + dy + 28;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - 16, py + 12);
      ctx.lineTo(px + 16, py + 10);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawDraftingGrid(ctx: CanvasRenderingContext2D, level: LevelDef, cam: Camera) {
  const b = level.buildBounds;
  ctx.save();

  // Minor 0.5m dots (clean architectural blueprint aesthetic without obscuring sky/clouds)
  ctx.fillStyle = 'rgba(22, 58, 86, 0.14)';
  const dotR = Math.max(0.025, 1.0 / cam.zoom);
  ctx.beginPath();
  for (let x = Math.ceil(b.minX / GRID_STEP) * GRID_STEP; x <= b.maxX; x += GRID_STEP) {
    for (let y = Math.ceil(b.minY / GRID_STEP) * GRID_STEP; y <= b.maxY; y += GRID_STEP) {
      if (Math.abs(Math.round(x) - x) < 0.01 && Math.abs(Math.round(y) - y) < 0.01) continue;
      ctx.moveTo(x + dotR, y);
      ctx.arc(x, y, dotR, 0, Math.PI * 2);
    }
  }
  ctx.fill();

  // Subtle major 1.0m lines
  ctx.strokeStyle = 'rgba(22, 58, 86, 0.11)';
  ctx.lineWidth = 1 / cam.zoom;
  ctx.beginPath();
  for (let x = Math.ceil(b.minX); x <= b.maxX; x += 1) {
    ctx.moveTo(x, b.minY);
    ctx.lineTo(x, b.maxY);
  }
  for (let y = Math.ceil(b.minY); y <= b.maxY; y += 1) {
    ctx.moveTo(b.minX, y);
    ctx.lineTo(b.maxX, y);
  }
  ctx.stroke();

  // Faint dashed construction zone boundary
  ctx.strokeStyle = 'rgba(22, 58, 86, 0.22)';
  ctx.setLineDash([0.22, 0.22]);
  ctx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
  ctx.restore();
}

function drawCliffsAndRoads(ctx: CanvasRenderingContext2D, level: LevelDef, season: SeasonType) {
  for (const cliff of level.cliffs) {
    const pts = cliff.points;
    if (pts.length < 3) continue;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();

    if (cliff.kind === 'tower') {
      // Concrete bridge pylon tower
      const grad = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[1].x, pts[1].y);
      grad.addColorStop(0, '#c2c8cc');
      grad.addColorStop(0.5, '#d9dee2');
      grad.addColorStop(1, '#9aa4ac');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = '#6c7780';
      ctx.lineWidth = 0.05;
      ctx.stroke();
      // Decorative cap beam
      ctx.fillStyle = '#8b96a0';
      const topW = pts[1].x - pts[0].x;
      ctx.fillRect(pts[0].x - 0.1, pts[0].y - 0.05, topW + 0.2, 0.22);
      if (season === 'winter') {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(pts[0].x - 0.12, pts[0].y - 0.09, topW + 0.24, 0.07);
      }
    } else if (cliff.kind === 'pier') {
      // Stone rock pier in river
      ctx.fillStyle =
        season === 'winter'
          ? '#5a626a'
          : season === 'desert'
            ? '#a35d3a'
            : season === 'jungle'
              ? '#3f5246'
              : '#736d66';
      ctx.fill();
      ctx.strokeStyle =
        season === 'winter'
          ? '#3d444b'
          : season === 'desert'
            ? '#6d391f'
            : season === 'jungle'
              ? '#243129'
              : '#534e48';
      ctx.lineWidth = 0.05;
      ctx.stroke();
      // Concrete foundation pad on top of pier
      const topL = pts[0].x;
      const topR = pts[1].x;
      const topY = pts[0].y;
      ctx.fillStyle = season === 'desert' ? '#e7d3be' : '#bfc6cb';
      ctx.fillRect(topL - 0.12, topY - 0.06, topR - topL + 0.24, 0.32);
      ctx.fillStyle = season === 'desert' ? '#b89f87' : '#8a949c';
      ctx.fillRect(topL - 0.12, topY + 0.22, topR - topL + 0.24, 0.08);
      if (season === 'winter') {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(topL - 0.14, topY - 0.09, topR - topL + 0.28, 0.06);
      } else if (season === 'jungle') {
        ctx.fillStyle = '#10b981';
        ctx.fillRect(topL - 0.12, topY - 0.07, topR - topL + 0.24, 0.06);
      }
    } else {
      // Earthy low-poly rock strata cliff with crisp geometric facets (dark basalt for Level -1)
      const grad = ctx.createLinearGradient(0, 0, 0, 8.5);
      if (level.id === 'level_minus_1') {
        grad.addColorStop(0, '#362e3a');
        grad.addColorStop(0.5, '#221c26');
        grad.addColorStop(1, '#120d14');
      } else if (season === 'winter') {
        grad.addColorStop(0, '#5f6974');
        grad.addColorStop(0.5, '#444d57');
        grad.addColorStop(1, '#2c333a');
      } else if (season === 'desert') {
        grad.addColorStop(0, '#be6e42');
        grad.addColorStop(0.5, '#8f4725');
        grad.addColorStop(1, '#592711');
      } else if (season === 'jungle') {
        grad.addColorStop(0, '#465d4c');
        grad.addColorStop(0.5, '#2e3f33');
        grad.addColorStop(1, '#1a261e');
      } else if (season === 'autumn') {
        grad.addColorStop(0, '#8c5d41');
        grad.addColorStop(0.5, '#6a432c');
        grad.addColorStop(1, '#42281a');
      } else if (season === 'spring') {
        grad.addColorStop(0, '#887968');
        grad.addColorStop(0.5, '#6c5f51');
        grad.addColorStop(1, '#4a4136');
      } else {
        grad.addColorStop(0, '#96826d');
        grad.addColorStop(0.5, '#766757');
        grad.addColorStop(1, '#4f453b');
      }
      ctx.fillStyle = grad;
      ctx.fill();

      // Clip internal rock strata facets strictly inside cliff silhouette
      ctx.save();
      ctx.clip();
      const edgeX = cliff.kind === 'left' ? pts[1].x : pts[0].x;
      const dir = cliff.kind === 'left' ? -1 : 1;

      // Diagonal geometric rock strata layers
      ctx.fillStyle =
        season === 'winter'
          ? 'rgba(224, 242, 254, 0.08)'
          : season === 'desert'
            ? 'rgba(253, 224, 171, 0.14)'
            : season === 'jungle'
              ? 'rgba(110, 231, 183, 0.07)'
              : season === 'autumn'
                ? 'rgba(254, 240, 138, 0.09)'
                : 'rgba(255, 240, 218, 0.08)';
      ctx.beginPath();
      ctx.moveTo(edgeX, 0);
      ctx.lineTo(edgeX + dir * 2.2, 0);
      ctx.lineTo(edgeX + dir * 3.8, 3.8);
      ctx.lineTo(edgeX + dir * 0.6, 5.2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle =
        season === 'winter'
          ? 'rgba(15, 23, 42, 0.18)'
          : 'rgba(42, 32, 24, 0.14)';
      ctx.beginPath();
      ctx.moveTo(edgeX + dir * 1.4, 2.2);
      ctx.lineTo(edgeX + dir * 6.5, 1.4);
      ctx.lineTo(edgeX + dir * 8.2, 5.6);
      ctx.lineTo(edgeX + dir * 2.6, 6.2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle =
        season === 'winter'
          ? 'rgba(240, 249, 255, 0.07)'
          : 'rgba(255, 236, 206, 0.06)';
      ctx.beginPath();
      ctx.moveTo(edgeX + dir * 4.5, 0.3);
      ctx.lineTo(edgeX + dir * 9.5, 0.3);
      ctx.lineTo(edgeX + dir * 11.2, 3.0);
      ctx.lineTo(edgeX + dir * 6.2, 3.4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(32, 26, 22, 0.16)';
      ctx.beginPath();
      ctx.moveTo(edgeX, 4.1);
      ctx.lineTo(edgeX + dir * 18, 3.6);
      ctx.lineTo(edgeX + dir * 18, 12);
      ctx.lineTo(edgeX, 12);
      ctx.closePath();
      ctx.fill();

      // Sunlit cliff-face rim strip
      ctx.fillStyle =
        season === 'winter'
          ? 'rgba(240, 249, 255, 0.14)'
          : 'rgba(255, 244, 224, 0.14)';
      ctx.beginPath();
      ctx.moveTo(edgeX, 0);
      ctx.lineTo(edgeX + dir * 0.55, 0);
      ctx.lineTo(edgeX + dir * 2.2, 12);
      ctx.lineTo(edgeX + dir * 1.4, 12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Subtle dark outline along cliff lip
      ctx.strokeStyle = season === 'winter' ? 'rgba(30, 41, 59, 0.45)' : 'rgba(58, 46, 36, 0.4)';
      ctx.lineWidth = 0.045;
      ctx.stroke();

      // Seasonal ledge top cap anchored strictly to cliff topY (supports sloped elevation!)
      const topLeft = pts[0].x;
      const topRight = pts[1].x;
      const topY = cliff.kind === 'left' ? (level.elevation?.leftY ?? pts[0].y) : (level.elevation?.rightY ?? pts[0].y);

      if (season === 'winter') {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(topLeft, topY + 0.08, topRight - topLeft, 0.42);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(topLeft, topY + 0.44, topRight - topLeft, 0.16);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.fillRect(topLeft, topY + 0.6, topRight - topLeft, 0.12);
        ctx.fillStyle = '#ffffff';
        for (let sx = topLeft + 0.3; sx < topRight - 0.2; sx += 0.8) {
          ctx.beginPath();
          ctx.arc(sx, topY + 0.48, 0.12, 0, Math.PI);
          ctx.fill();
        }
      } else if (season === 'desert') {
        ctx.fillStyle = '#eab308';
        ctx.fillRect(topLeft, topY + 0.1, topRight - topLeft, 0.44);
        ctx.fillStyle = '#c2410c';
        ctx.fillRect(topLeft, topY + 0.46, topRight - topLeft, 0.16);
        ctx.fillStyle = 'rgba(69, 26, 3, 0.24)';
        ctx.fillRect(topLeft, topY + 0.62, topRight - topLeft, 0.12);
        for (let sx = topLeft + 0.45; sx < topRight - 0.4; sx += 1.05) {
          ctx.fillStyle = Math.floor(Math.abs(sx * 7)) % 2 === 0 ? '#a16207' : '#fef08a';
          ctx.beginPath();
          ctx.arc(sx, topY + 0.24, 0.055, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (season === 'jungle') {
        ctx.fillStyle = '#10b981';
        ctx.fillRect(topLeft, topY + 0.1, topRight - topLeft, 0.44);
        ctx.fillStyle = '#047857';
        ctx.fillRect(topLeft, topY + 0.46, topRight - topLeft, 0.16);
        ctx.fillStyle = 'rgba(6, 78, 59, 0.28)';
        ctx.fillRect(topLeft, topY + 0.62, topRight - topLeft, 0.12);
        // Hanging moss tendrils & tropical blooms along the ledge
        const jFlowers = ['#f43f5e', '#facc15', '#c084fc'];
        for (let jx = topLeft + 0.38; jx < topRight - 0.35; jx += 0.78) {
          ctx.fillStyle = '#059669';
          ctx.beginPath();
          ctx.arc(jx, topY + 0.56, 0.11, 0, Math.PI);
          ctx.fill();
          ctx.fillStyle = jFlowers[Math.floor(Math.abs(jx * 9)) % jFlowers.length];
          ctx.beginPath();
          ctx.arc(jx + 0.18, topY + 0.22, 0.05, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (season === 'autumn') {
        ctx.fillStyle = '#b8860b';
        ctx.fillRect(topLeft, topY + 0.1, topRight - topLeft, 0.44);
        ctx.fillStyle = '#7a5a07';
        ctx.fillRect(topLeft, topY + 0.46, topRight - topLeft, 0.16);
        ctx.fillStyle = 'rgba(34, 26, 20, 0.22)';
        ctx.fillRect(topLeft, topY + 0.62, topRight - topLeft, 0.12);
        const leafColors = ['#ea580c', '#d97706', '#dc2626'];
        for (let lx = topLeft + 0.4; lx < topRight - 0.4; lx += 0.9) {
          ctx.fillStyle = leafColors[Math.floor(Math.abs(lx * 7)) % 3];
          ctx.fillRect(lx, topY + 0.16 + (Math.abs(lx * 3) % 0.2), 0.07, 0.04);
        }
      } else if (season === 'spring') {
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(topLeft, topY + 0.1, topRight - topLeft, 0.44);
        ctx.fillStyle = '#16a34a';
        ctx.fillRect(topLeft, topY + 0.46, topRight - topLeft, 0.16);
        ctx.fillStyle = 'rgba(34, 26, 20, 0.22)';
        ctx.fillRect(topLeft, topY + 0.62, topRight - topLeft, 0.12);
        const flowerColors = ['#facc15', '#e879f9', '#ffffff', '#38bdf8'];
        for (let fx = topLeft + 0.35; fx < topRight - 0.3; fx += 0.7) {
          ctx.fillStyle = flowerColors[Math.floor(Math.abs(fx * 11)) % flowerColors.length];
          ctx.beginPath();
          ctx.arc(fx, topY + 0.18 + (Math.abs(fx * 5) % 0.18), 0.045, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = '#5f9a56';
        ctx.fillRect(topLeft, topY + 0.1, topRight - topLeft, 0.44);
        ctx.fillStyle = '#477a40';
        ctx.fillRect(topLeft, topY + 0.46, topRight - topLeft, 0.16);
        ctx.fillStyle = 'rgba(34, 26, 20, 0.22)';
        ctx.fillRect(topLeft, topY + 0.62, topRight - topLeft, 0.12);
      }

      // Asphalt approach roadway on cliff top (flush at topY, icy frost sheen when iceSurface is enabled)
      ctx.fillStyle = level.iceSurface
        ? '#6488a6'
        : season === 'winter'
          ? '#334155'
          : season === 'desert'
            ? '#52443a'
            : season === 'jungle'
              ? '#2c3933'
              : '#3b4550';
      ctx.fillRect(topLeft, topY, topRight - topLeft, 0.24);
      ctx.fillStyle = level.iceSurface ? '#bae6fd' : '#252d36';
      ctx.fillRect(topLeft, topY + (level.iceSurface ? 0 : 0.2), topRight - topLeft, level.iceSurface ? 0.06 : 0.05);
      // Dashed white center stripe
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.lineWidth = 0.042;
      ctx.setLineDash([0.55, 0.45]);
      ctx.beginPath();
      ctx.moveTo(topLeft, topY + 0.1);
      ctx.lineTo(topRight, topY + 0.1);
      ctx.stroke();
      ctx.setLineDash([]);

      // Concrete abutment block at gap edge
      const blockX = cliff.kind === 'left' ? edgeX - 0.58 : edgeX - 0.02;
      ctx.fillStyle = season === 'desert' ? '#e5d3be' : '#cfd5da';
      ctx.fillRect(blockX, topY, 0.6, 0.68);
      ctx.fillStyle = season === 'desert' ? '#b89f87' : '#9aa4ad';
      ctx.fillRect(blockX, topY + 0.46, 0.6, 0.22);
      ctx.strokeStyle = '#626d78';
      ctx.lineWidth = 0.035;
      ctx.strokeRect(blockX, topY, 0.6, 0.68);
      if (season === 'winter' || level.iceSurface) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(blockX - 0.02, topY - 0.04, 0.64, 0.08);
      }
    }

    ctx.restore();
  }
}

function drawTree(
  ctx: CanvasRenderingContext2D,
  tree: TreeProp,
  time: number,
  season: SeasonType
) {
  const sway = Math.sin(time * 1.1 + tree.x * 0.7) * (season === 'winter' ? 0.012 : 0.025);
  ctx.save();
  ctx.translate(tree.x, tree.y);
  ctx.scale(tree.scale, tree.scale);

  if (season === 'desert') {
    if (tree.variant === 1) {
      // Desert date palm
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.18;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-0.18 + sway, -1.05, 0.08 + sway * 1.8, -2.05);
      ctx.stroke();
      const headX = 0.08 + sway * 1.8;
      const headY = -2.05;
      ctx.fillStyle = '#65a30d';
      for (const a of [-2.6, -1.9, -1.2, -0.4, 0.3]) {
        ctx.save();
        ctx.translate(headX, headY);
        ctx.rotate(a + sway * 0.5);
        ctx.beginPath();
        ctx.ellipse(0.55, 0, 0.58, 0.13, 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else {
      // Tall Saguaro cactus
      ctx.fillStyle = tree.variant === 0 ? '#2e7d32' : '#388e3c';
      ctx.strokeStyle = '#1b5e20';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.roundRect(-0.14, -2.05, 0.28, 2.05, [0.14, 0.14, 0, 0]);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-0.54, -1.52, 0.2, 0.55, [0.1, 0.1, 0.06, 0.06]);
      ctx.roundRect(-0.54, -1.12, 0.42, 0.18, 0.08);
      ctx.roundRect(0.34, -1.72, 0.2, 0.6, [0.1, 0.1, 0.06, 0.06]);
      ctx.roundRect(0.12, -1.25, 0.42, 0.18, 0.08);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (season === 'jungle') {
    // Tropical rainforest broadleaf tree / palm with multi-dome canopy & hanging vines
    ctx.fillStyle = '#5c3a21';
    ctx.beginPath();
    ctx.moveTo(-0.12, 0);
    ctx.lineTo(-0.08, -1.25);
    ctx.lineTo(0.08 + sway, -1.25);
    ctx.lineTo(0.14, 0);
    ctx.closePath();
    ctx.fill();

    const domes =
      tree.variant === 0
        ? ['#065f46', '#047857', '#10b981']
        : tree.variant === 1
          ? ['#14532d', '#15803d', '#22c55e']
          : ['#115e59', '#0d9488', '#34d399'];

    ctx.fillStyle = domes[0];
    ctx.beginPath();
    ctx.arc(-0.35 + sway, -1.35, 0.54, 0, Math.PI * 2);
    ctx.arc(0.38 + sway, -1.32, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = domes[1];
    ctx.beginPath();
    ctx.arc(sway * 1.4, -1.78, 0.66, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = domes[2];
    ctx.beginPath();
    ctx.arc(-0.12 + sway * 1.6, -2.02, 0.42, 0, Math.PI * 2);
    ctx.fill();
    // Hanging vines
    ctx.strokeStyle = '#16a34a';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(-0.55 + sway, -1.25);
    ctx.lineTo(-0.52 + sway * 1.5, -0.58);
    ctx.moveTo(0.45 + sway, -1.25);
    ctx.lineTo(0.48 + sway * 1.5, -0.68);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Trunk
  ctx.fillStyle = season === 'winter' ? '#4a3b32' : season === 'autumn' ? '#5a351e' : '#6c4f3a';
  ctx.fillRect(-0.1, -0.65, 0.2, 0.65);

  // Layered conifer triangles
  let shades: [string, string, string];
  if (season === 'winter') {
    shades = ['#1d3b30', '#254a3d', '#2e5849'];
  } else if (season === 'autumn') {
    shades =
      tree.variant === 0
        ? ['#c2410c', '#ea580c', '#f97316'] // fiery orange
        : tree.variant === 1
          ? ['#991b1b', '#b91c1c', '#dc2626'] // deep crimson
          : ['#a16207', '#ca8a04', '#eab308']; // golden larch
  } else if (season === 'spring') {
    shades =
      tree.variant === 0
        ? ['#15803d', '#16a34a', '#22c55e']
        : tree.variant === 1
          ? ['#047857', '#059669', '#10b981']
          : ['#166534', '#15803d', '#4ade80'];
  } else {
    // summer
    shades =
      tree.variant === 0
        ? ['#346346', '#3f7653', '#4d8a62']
        : tree.variant === 1
          ? ['#2f5a4a', '#3b6d5a', '#48826b']
          : ['#3d6b3d', '#4c804c', '#5b945a'];
  }

  for (let i = 0; i < 3; i++) {
    const baseY = -0.45 - i * 0.48;
    const halfW = 0.68 - i * 0.14;
    const tipY = baseY - 0.92;
    ctx.fillStyle = shades[i];
    ctx.beginPath();
    ctx.moveTo(-halfW + sway * i, baseY);
    ctx.lineTo(sway * (i + 1.5), tipY);
    ctx.lineTo(halfW + sway * i, baseY);
    ctx.closePath();
    ctx.fill();

    // In winter: realistic sculptured snow cap sitting on each pine tier!
    if (season === 'winter') {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(sway * (i + 1.5), tipY);
      ctx.lineTo(halfW * 0.65 + sway * i, tipY + 0.38);
      ctx.lineTo(sway * (i + 0.8), tipY + 0.28);
      ctx.lineTo(-halfW * 0.65 + sway * i, tipY + 0.38);
      ctx.closePath();
      ctx.fill();

      // Lower bough snow fringe
      ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
      ctx.beginPath();
      ctx.moveTo(-halfW + sway * i, baseY);
      ctx.lineTo(halfW + sway * i, baseY);
      ctx.lineTo(halfW * 0.8 + sway * i, baseY - 0.1);
      ctx.lineTo(-halfW * 0.8 + sway * i, baseY - 0.1);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawStartAndGoalMarkers(ctx: CanvasRenderingContext2D, level: LevelDef, time: number) {
  // Goal checkered banner flag on right cliff (respects sloped elevation!)
  const gx = level.goalX;
  const gy = level.elevation?.rightY ?? 0;
  ctx.save();
  ctx.translate(gx, gy);

  // Pole
  ctx.strokeStyle = '#313d4a';
  ctx.lineWidth = 0.075;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -1.9);
  ctx.stroke();

  // Base plate
  ctx.fillStyle = '#475569';
  ctx.fillRect(-0.16, -0.1, 0.32, 0.12);

  // Waving flag (responds stronger to wind!)
  const windAmp = level.wind ? 0.12 + Math.abs(level.wind.force) * 0.025 : 0.06;
  const wave = Math.sin(time * (level.wind ? 7.5 : 4.5)) * windAmp;
  ctx.fillStyle = '#e0533c';
  ctx.beginPath();
  ctx.moveTo(0, -1.88);
  ctx.quadraticCurveTo(0.45, -1.94 + wave, 0.95, -1.78 - wave);
  ctx.lineTo(0.75, -1.52 - wave * 0.5);
  ctx.lineTo(0.95, -1.26 - wave);
  ctx.quadraticCurveTo(0.45, -1.28 + wave, 0, -1.24);
  ctx.closePath();
  ctx.fill();

  // Crisp checkered badge inset
  const sq = 0.15;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#1e293b';
      ctx.fillRect(0.1 + c * sq, -1.7 + r * sq, sq, sq);
    }
  }
  ctx.restore();

  // Subtle green ground marker bar under goal X
  ctx.save();
  ctx.fillStyle = '#22a666';
  ctx.fillRect(gx - 0.18, gy - 0.05, 0.36, 0.09);
  ctx.restore();
}

function drawWaterBack(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  time: number,
  cam: Camera,
  w: number,
  h: number,
  season: SeasonType,
  waterLevel: number = level.waterLevel,
  waterCurrent: number = 0
) {
  const left = cam.cx - (w / cam.zoom) * 0.7;
  const right = cam.cx + (w / cam.zoom) * 0.7;
  const bottom = cam.cy + (h / cam.zoom) * 0.8 + 4;
  const wy = waterLevel;

  const grad = ctx.createLinearGradient(0, wy, 0, bottom);
  if (level.id === 'level_minus_1') {
    grad.addColorStop(0, '#7f1d1d');
    grad.addColorStop(0.35, '#450a0a');
    grad.addColorStop(1, '#1a0608');
  } else if (season === 'desert') {
    grad.addColorStop(0, '#2dd4bf');
    grad.addColorStop(0.35, '#0d9488');
    grad.addColorStop(1, '#115e59');
  } else if (season === 'jungle') {
    grad.addColorStop(0, '#34d399');
    grad.addColorStop(0.35, '#059669');
    grad.addColorStop(1, '#064e3b');
  } else if (season === 'winter') {
    grad.addColorStop(0, '#93c5fd');
    grad.addColorStop(0.35, '#60a5fa');
    grad.addColorStop(1, '#1e3a8a');
  } else if (season === 'autumn') {
    grad.addColorStop(0, '#0e7490');
    grad.addColorStop(0.35, '#155e75');
    grad.addColorStop(1, '#164e63');
  } else if (season === 'summer') {
    grad.addColorStop(0, '#60a5fa');
    grad.addColorStop(0.35, '#2563eb');
    grad.addColorStop(1, '#1d4ed8');
  } else {
    // spring
    grad.addColorStop(0, '#38bdf8');
    grad.addColorStop(0.32, '#0284c7');
    grad.addColorStop(1, '#075985');
  }

  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  const waveSpeed = season === 'winter' ? 0.9 : 1.8;
  const waveAmp = season === 'winter' ? 0.03 : 0.055;
  for (let x = left; x <= right; x += 0.5) {
    const wave =
      Math.sin(x * 0.9 + time * waveSpeed) * waveAmp +
      Math.cos(x * 1.7 - time * waveSpeed * 0.6) * (waveAmp * 0.5);
    ctx.lineTo(x, wy + wave);
  }
  ctx.lineTo(right, bottom);
  ctx.closePath();
  ctx.fill();

  // Surface crest highlight
  ctx.strokeStyle = season === 'winter' ? 'rgba(238, 246, 255, 0.88)' : 'rgba(232, 248, 255, 0.78)';
  ctx.lineWidth = season === 'winter' ? 0.08 : 0.06;
  ctx.beginPath();
  for (let x = left; x <= right; x += 0.45) {
    const wave =
      Math.sin(x * 0.9 + time * waveSpeed) * waveAmp +
      Math.cos(x * 1.7 - time * waveSpeed * 0.6) * (waveAmp * 0.5);
    if (x === left) ctx.moveTo(x, wy + wave);
    else ctx.lineTo(x, wy + wave);
  }
  ctx.stroke();

  // In Winter: floating drifting ice floes across the canyon
  if (season === 'winter') {
    ctx.fillStyle = 'rgba(240, 249, 255, 0.86)';
    ctx.strokeStyle = 'rgba(191, 219, 254, 0.92)';
    ctx.lineWidth = 0.035;
    for (let i = -5; i <= 5; i++) {
      const iceX = ((i * 3.4 + time * 0.28 + 50) % 24) - 12;
      const iceY = wy + 0.12 + Math.sin(time * 0.8 + i) * 0.03;
      const iceW = 0.85 + (Math.abs(i) % 3) * 0.35;
      const iceH = 0.16;
      ctx.beginPath();
      ctx.moveTo(iceX - iceW * 0.5, iceY);
      ctx.lineTo(iceX - iceW * 0.35, iceY - iceH * 0.5);
      ctx.lineTo(iceX + iceW * 0.38, iceY - iceH * 0.45);
      ctx.lineTo(iceX + iceW * 0.5, iceY + iceH * 0.2);
      ctx.lineTo(iceX + iceW * 0.2, iceY + iceH * 0.5);
      ctx.lineTo(iceX - iceW * 0.42, iceY + iceH * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // In Autumn: drifting fallen leaf flecks on water
  if (season === 'autumn') {
    const leafCols = ['#ea580c', '#d97706', '#ca8a04', '#b91c1c'];
    for (let i = -4; i <= 4; i++) {
      const lx = ((i * 3.1 + time * 0.45 + 50) % 22) - 11;
      const ly = wy + 0.1 + Math.sin(time * 1.1 + i) * 0.04;
      ctx.fillStyle = leafCols[Math.abs(i) % leafCols.length];
      ctx.beginPath();
      ctx.ellipse(lx, ly, 0.12, 0.05, Math.sin(time + i) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Gentle depth shimmer bands inside the river (accelerate with water current!)
  ctx.strokeStyle =
    Math.abs(waterCurrent) > 0.2
      ? 'rgba(224, 242, 254, 0.36)'
      : season === 'winter'
        ? 'rgba(219, 234, 254, 0.24)'
        : 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = Math.abs(waterCurrent) > 0.2 ? 0.055 : 0.04;
  const flowDrift = time * waterCurrent * 1.4;
  for (let row = 0; row < 4; row++) {
    const ry = wy + 0.55 + row * 0.75;
    for (let i = -4; i <= 4; i++) {
      const span = 26;
      const baseRx = i * 2.8 + flowDrift * (1 + row * 0.15);
      const rx = ((baseRx + span * 10) % span) - span * 0.5;
      const rw = (Math.abs(waterCurrent) > 0.2 ? 1.15 : 0.8) + (row % 2) * 0.5;
      ctx.beginPath();
      ctx.moveTo(rx - rw * 0.5, ry);
      ctx.lineTo(rx + rw * 0.5, ry);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawWaterHighlights(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  time: number,
  _cam: Camera,
  _w: number,
  _h: number,
  season: SeasonType,
  waterLevel: number = level.waterLevel,
  waterCurrent: number = 0
) {
  // Draw gentle foreground caustic lines strictly within the open canyon channel
  const leftCliff = level.cliffs.find((c) => c.kind === 'left');
  const rightCliff = level.cliffs.find((c) => c.kind === 'right');
  const minX = leftCliff ? leftCliff.points[1].x - 0.65 : -6;
  const maxX = rightCliff ? rightCliff.points[0].x + 0.65 : 6;
  const wy = waterLevel;

  ctx.save();
  ctx.strokeStyle =
    season === 'winter'
      ? 'rgba(238, 246, 255, 0.45)'
      : season === 'autumn'
        ? 'rgba(254, 215, 170, 0.35)'
        : 'rgba(255, 255, 255, 0.34)';
  ctx.lineWidth = Math.abs(waterCurrent) > 0.2 ? 0.06 : 0.045;
  ctx.lineCap = 'round';
  const count = Math.abs(waterCurrent) > 0.2 ? 8 : 6;
  for (let i = 0; i < count; i++) {
    const tShift = Math.abs(waterCurrent) > 0.2 ? ((i / count + time * waterCurrent * 0.14) % 1 + 1) % 1 : (i + 0.5) / count;
    const sx = minX + tShift * (maxX - minX) + Math.sin(time * 1.2 + i * 1.7) * 0.2;
    const sy = wy + 0.25 + (i % 3) * 0.22;
    ctx.beginPath();
    ctx.moveTo(sx - 0.34, sy);
    ctx.lineTo(sx + 0.34, sy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWaterGaugeAndLocks(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  liveWaterLevel: number,
  zoom: number
) {
  const wc = level.waterConfig;
  if (!wc) return;
  const leftCliff = level.cliffs.find((c) => c.kind === 'left');
  const rightCliff = level.cliffs.find((c) => c.kind === 'right');
  const minX = leftCliff ? leftCliff.points[1].x : -6;
  const maxX = rightCliff ? rightCliff.points[0].x : 6;

  ctx.save();
  // Lock chamber concrete walls when configured
  if (wc.lockWalls) {
    for (const wx of [wc.lockWalls.leftX, wc.lockWalls.rightX]) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(wx - 0.24, Math.min(wc.baseLevel, wc.targetLevel) - 0.8, 0.48, 7.2);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(wx - 0.26, wc.targetLevel - 0.08, 0.52, 0.16);
    }
  }

  // Dashed target high-water mark line across the canyon
  if (wc.mode !== 'static' && Math.abs(wc.targetLevel - wc.baseLevel) > 0.15) {
    const isNear = Math.abs(liveWaterLevel - wc.targetLevel) < 0.25;
    ctx.strokeStyle = isNear ? 'rgba(239, 68, 68, 0.65)' : 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = Math.max(1.2 / zoom, 0.035);
    ctx.setLineDash([0.35, 0.28]);
    ctx.beginPath();
    ctx.moveTo(minX, wc.targetLevel);
    ctx.lineTo(maxX, wc.targetLevel);
    ctx.stroke();
    ctx.setLineDash([]);

    // Pegel staff gauge mounted on the left cliff face
    const gx = minX + 0.18;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(gx - 0.07, Math.min(wc.baseLevel, wc.targetLevel) - 0.4, 0.14, Math.abs(wc.baseLevel - wc.targetLevel) + 0.8);
    ctx.fillStyle = '#0284c7';
    for (let y = Math.floor(Math.min(wc.baseLevel, wc.targetLevel)); y <= Math.ceil(Math.max(wc.baseLevel, wc.targetLevel)); y += 0.5) {
      ctx.fillRect(gx - 0.07, y - 0.04, 0.14, 0.08);
    }
  }
  ctx.restore();
}

function drawElevationCallout(ctx: CanvasRenderingContext2D, level: LevelDef, zoom: number) {
  if (!level.elevation) return;
  const { leftY, rightY } = level.elevation;
  const diff = leftY - rightY; // positive means right cliff is HIGHER (uphill)
  if (Math.abs(diff) < 0.2) return;
  const rightCliff = level.cliffs.find((c) => c.kind === 'right');
  const gx = rightCliff ? rightCliff.points[0].x + 0.9 : 6;
  const gy = rightY - 0.65;
  const label = `${diff > 0 ? '↗ +' : '↘ '}${Math.abs(diff).toFixed(1).replace('.', ',')} m`;

  ctx.save();
  ctx.translate(gx, gy);
  const invZ = 1 / zoom;
  ctx.scale(invZ, invZ);
  ctx.font = '600 11px "IBM Plex Mono", monospace';
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = 'rgba(20, 45, 66, 0.82)';
  ctx.beginPath();
  ctx.roundRect(-tw * 0.5 - 7, -11, tw + 14, 22, 6);
  ctx.fill();
  ctx.fillStyle = diff > 0 ? '#fde68a' : '#bae6fd';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0.5);
  ctx.restore();
}

function drawHydraulicGuides(ctx: CanvasRenderingContext2D, bp: BlueprintData, level: LevelDef) {
  const guideXs = new Set<number>();
  for (const n of bp.nodes) {
    if (typeof n.guideX === 'number') guideXs.add(n.guideX);
  }
  if (guideXs.size === 0) return;

  const yTop = -3.4;
  const yBot = 3.4;
  ctx.save();
  for (const gx of guideXs) {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 0.14;
    ctx.beginPath();
    ctx.moveTo(gx, yTop);
    ctx.lineTo(gx, yBot);
    ctx.stroke();

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 0.04;
    ctx.setLineDash([0.18, 0.18]);
    ctx.beginPath();
    ctx.moveTo(gx, yTop);
    ctx.lineTo(gx, yBot);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawHydraulics(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  bp: BlueprintData,
  sim: SimState | null,
  zoom: number
) {
  const fixedIds = new Set([
    ...(level.preplacedHydraulics ?? []).map((h) => h.id),
    ...(level.hydraulics ?? []).map((h) => h.id),
  ]);
  const seenIds = new Set<string>();
  const defs = [
    ...(level.preplacedHydraulics ?? []),
    ...(level.hydraulics ?? []),
    ...(bp.hydraulics ?? []),
  ].filter((d) => {
    if (seenIds.has(d.id)) return false;
    seenIds.add(d.id);
    return true;
  });
  if (defs.length === 0) return;

  const bpNodeMap = new Map(bp.nodes.map((n) => [n.id, n]));
  const simHydMap = sim ? new Map(sim.hydraulics.map((h) => [h.def.id, h])) : null;

  for (let i = 0; i < defs.length; i++) {
    const def = defs[i];
    const sh = simHydMap?.get(def.id);
    const na = sh ? sim!.nodes[sh.aIndex] : bpNodeMap.get(def.anchorId);
    const nb = sh ? sim!.nodes[sh.bIndex] : bpNodeMap.get(def.targetId);
    if (!na || !nb) continue;

    const dx = nb.x - na.x;
    const dy = nb.y - na.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.1) continue;
    const angle = Math.atan2(dy, dx);
    const failed = sh?.failed ?? false;
    const sagging = (sh?.sagOffset ?? 0) > 0.02;
    const load = sh?.loadRatio ?? 0;
    const isSupport = def.kind === 'support' || def.hydraulicCategory === 'support';
    const statusCol = failed
      ? '#ef4444'
      : sagging || load > 0.85
        ? '#f97316'
        : load > 0.6
          ? '#eab308'
          : '#10b981';

    ctx.save();
    ctx.translate(na.x, na.y);
    ctx.rotate(angle);

    // Chrome piston rod extending all the way to moving attachment
    ctx.strokeStyle = failed ? '#7f1d1d' : '#1e293b';
    ctx.lineWidth = isSupport ? 0.16 : 0.14;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len, 0);
    ctx.stroke();

    ctx.strokeStyle = failed ? '#fca5a5' : '#e2e8f0';
    ctx.lineWidth = isSupport ? 0.095 : 0.085;
    if (failed) ctx.setLineDash([0.14, 0.1]);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len, 0);
    ctx.stroke();
    ctx.setLineDash([]);

    // Outer heavy hydraulic cylinder barrel (covers proportional retracted stroke)
    const barrelLen = Math.min(len * 0.82, Math.max(0.75, (def.minLength + def.maxLength) * 0.28));
    ctx.fillStyle = isSupport ? '#334155' : '#1e3a52';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.roundRect(0, -0.18, barrelLen, 0.36, 0.055);
    ctx.fill();
    ctx.stroke();

    // Subtle specular sheen along cylinder housing
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(0.1, -0.13, Math.max(0.1, barrelLen - 0.34), 0.07);

    // High-vis seal band: cyan for hydraulic support strut, amber for active lifting cylinder
    ctx.fillStyle = isSupport ? '#0ea5e9' : '#f59e0b';
    ctx.fillRect(barrelLen - 0.19, -0.2, 0.15, 0.4);

    // Internal fluid/stroke indicator bar
    ctx.fillStyle = statusCol;
    ctx.fillRect(0.18, -0.045, Math.max(0.1, (barrelLen - 0.44) * (sh ? sh.position : 0.2)), 0.09);

    // Mounting trunnion brackets at fixed base & moving tip
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 0.13, 0, Math.PI * 2);
    ctx.arc(len, 0, 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isSupport ? '#7dd3fc' : '#fcd34d';
    ctx.beginPath();
    ctx.arc(0, 0, 0.06, 0, Math.PI * 2);
    ctx.arc(len, 0, 0.05, 0, Math.PI * 2);
    ctx.fill();

    // Subtle fixed-mounting collar on locked pre-placed hydraulics
    if (def.locked || fixedIds.has(def.id)) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.arc(0, 0, 0.19, 0, Math.PI * 2);
      ctx.stroke();
      // Small square lock flange on barrel
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0.1, -0.23, 0.14, 0.46);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(0.135, -0.18, 0.07, 0.36);
    }

    ctx.restore();

    // Live stroke length & load readout badge during active simulation
    if (sim && sh) {
      const mx = (na.x + nb.x) * 0.5;
      const my = (na.y + nb.y) * 0.5;
      ctx.save();
      ctx.translate(mx + 0.42, my);
      const invZ = 1 / zoom;
      ctx.scale(invZ, invZ);
      const txt = failed
        ? 'ÜBERLAST'
        : `${sh.actualLength.toFixed(1).replace('.', ',')}m · ${Math.round(load * 100)}%`;
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      const tw = ctx.measureText(txt).width;
      ctx.fillStyle = failed ? 'rgba(153, 27, 27, 0.92)' : 'rgba(15, 23, 42, 0.84)';
      ctx.beginPath();
      ctx.roundRect(-tw * 0.5 - 5, -9, tw + 10, 18, 4);
      ctx.fill();
      ctx.fillStyle = statusCol;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, 0, 0.5);
      ctx.restore();
    }
  }
}

function drawCounterweights(
  ctx: CanvasRenderingContext2D,
  bp: BlueprintData,
  sim: SimState | null
) {
  const cwIds = new Map<string, number>();
  for (const n of bp.nodes) {
    if (n.extraMass && n.extraMass > 0) cwIds.set(n.id, n.extraMass);
  }
  if (cwIds.size === 0) return;

  const list = sim ? sim.nodes : bp.nodes;
  for (const n of list) {
    const mass = cwIds.get(n.id);
    if (!mass) continue;
    ctx.save();
    ctx.translate(n.x, n.y);
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.roundRect(-0.34, -0.22, 0.68, 0.44, 0.06);
    ctx.fill();
    ctx.stroke();
    // Diagonal hazard stripe indicating heavy counterweight mass
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 0.055;
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.14);
    ctx.lineTo(-0.04, 0.14);
    ctx.moveTo(0.06, -0.14);
    ctx.lineTo(0.24, 0.14);
    ctx.stroke();
    ctx.restore();
  }
}

function drawWeatherOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  season: SeasonType,
  time: number
) {
  ctx.save();
  if (season === 'winter') {
    // Falling soft snowflakes with gentle horizontal sway
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    const flakeCount = 70;
    for (let i = 0; i < flakeCount; i++) {
      const speed = 28 + (i % 6) * 11;
      const swayAmp = 14 + (i % 4) * 6;
      const x = ((i * 137.5 + time * 14 + Math.sin(time * 1.4 + i * 1.2) * swayAmp) % (w + 60)) - 30;
      const y = ((i * 191.3 + time * speed) % (h + 40)) - 20;
      const r = 1.3 + (i % 4) * 0.7;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (season === 'autumn') {
    // Fluttering, rotating golden & amber autumn leaves
    const leafCount = 35;
    for (let i = 0; i < leafCount; i++) {
      const speedX = 35 + (i % 4) * 12;
      const speedY = 22 + (i % 5) * 8;
      const x = ((i * 149.7 + time * speedX) % (w + 80)) - 40;
      const y = ((i * 183.1 + time * speedY + Math.sin(time * 1.8 + i) * 12) % (h + 50)) - 25;
      const rot = time * 2.2 + i * 1.7;
      const col =
        i % 3 === 0
          ? 'rgba(234, 88, 12, 0.75)'
          : i % 3 === 1
            ? 'rgba(217, 119, 6, 0.75)'
            : 'rgba(185, 28, 28, 0.7)';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.2, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (season === 'spring') {
    // Drifting pastel sakura & wildflower petals
    const petalCount = 28;
    for (let i = 0; i < petalCount; i++) {
      const speedX = 22 + (i % 3) * 8;
      const speedY = 16 + (i % 4) * 6;
      const x = ((i * 163.3 + time * speedX + Math.sin(time * 1.1 + i) * 16) % (w + 60)) - 30;
      const y = ((i * 211.7 + time * speedY) % (h + 40)) - 20;
      const rot = time * 1.8 + i;
      const col = i % 2 === 0 ? 'rgba(251, 207, 232, 0.72)' : 'rgba(254, 226, 226, 0.78)';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    } else if (season === 'desert') {
      // Drifting golden sand gusts & shimmering amber heat motes
      const sandCount = 34;
      for (let i = 0; i < sandCount; i++) {
        const speedX = 48 + (i % 5) * 14;
        const x = ((i * 157.3 + time * speedX) % (w + 60)) - 30;
        const y = ((i * 197.1 + Math.sin(time * 1.4 + i) * 16) % (h + 30)) - 15;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(253, 224, 171, 0.42)' : 'rgba(251, 146, 60, 0.34)';
        ctx.beginPath();
        ctx.ellipse(x, y, 3.6 + (i % 3), 1.3, 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (season === 'jungle') {
      // Floating luminous rainforest fireflies & drifting misty spores
      const flyCount = 30;
      for (let i = 0; i < flyCount; i++) {
        const x = ((i * 173.7 + Math.sin(time * 0.9 + i * 1.3) * 28) % w + w) % w;
        const y = ((i * 211.3 - time * (10 + (i % 3) * 4) + Math.cos(time * 1.1 + i) * 18) % h + h) % h;
        const glowAlpha = 0.25 + 0.38 * (0.5 + 0.5 * Math.sin(time * 3.1 + i * 1.7));
        ctx.fillStyle = `rgba(190, 242, 100, ${glowAlpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(x, y, 1.8 + (i % 3) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Summer: warm floating sunbeams & dust motes
      const moteCount = 20;
      ctx.fillStyle = 'rgba(254, 240, 138, 0.32)';
      for (let i = 0; i < moteCount; i++) {
        const x = ((i * 179 + Math.sin(time * 0.7 + i) * 20) % w + w) % w;
        const y = ((i * 223 - time * 12 + Math.cos(time * 0.9 + i) * 14) % h + h) % h;
        const r = 1.2 + (i % 3) * 0.8;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  ctx.restore();
}

function drawGhostBlueprint(ctx: CanvasRenderingContext2D, bp: BlueprintData, zoom: number) {
  const nodeMap = new Map<string, NodeData>();
  for (const n of bp.nodes) nodeMap.set(n.id, n);
  ctx.save();
  ctx.setLineDash([0.16, 0.14]);
  ctx.lineCap = 'round';
  for (const m of bp.members) {
    const a = nodeMap.get(m.a);
    const b = nodeMap.get(m.b);
    if (!a || !b) continue;
    ctx.strokeStyle =
      m.material === 'road'
        ? 'rgba(30, 58, 82, 0.4)'
        : m.material === 'steel'
          ? 'rgba(54, 104, 150, 0.42)'
          : m.material === 'cable'
            ? 'rgba(30, 41, 59, 0.32)'
            : 'rgba(184, 122, 61, 0.42)';
    ctx.lineWidth = Math.max(2 / zoom, MATERIALS[m.material].strokeWidth * 0.012);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSingleMember(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  material: MaterialType,
  opts: {
    stress?: number;
    showStress?: boolean;
    hovered?: boolean;
    locked?: boolean;
    movable?: boolean;
    slackRatio?: number;
    zoom: number;
  }
) {
  const spec = MATERIALS[material];
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 0.02) return;

  const baseColor = opts.showStress && opts.stress !== undefined ? stressToColor(opts.stress) : spec.color;
  const drawColor = opts.hovered
    ? '#dc2626'
    : opts.movable && !(opts.showStress && (opts.stress ?? 0) > 0.22)
      ? material === 'road'
        ? '#334155'
        : '#d97706'
      : opts.locked
        ? '#475569'
        : baseColor;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (material === 'cable') {
    const slack = opts.slackRatio ?? 0;
    const sag = Math.min(0.65, Math.max(0, slack) * 2.8);
    ctx.strokeStyle = drawColor;
    ctx.lineWidth = opts.hovered ? 0.095 : 0.055;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    if (sag > 0.02) {
      ctx.quadraticCurveTo((ax + bx) * 0.5, (ay + by) * 0.5 + sag, bx, by);
    } else {
      ctx.lineTo(bx, by);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Dark outer silhouette for crisp readability against bright sky
  const thick =
    material === 'road' ? 0.2 : material === 'steel' ? 0.16 : 0.13;
  const angle = Math.atan2(dy, dx);
  const roadDrop = material === 'road' ? 0.1 : 0;

  ctx.translate(ax, ay);
  ctx.rotate(angle);
  if (roadDrop !== 0) {
    ctx.translate(0, Math.cos(angle) >= 0 ? roadDrop : -roadDrop);
  }

  ctx.strokeStyle = opts.hovered ? '#7f1d1d' : 'rgba(20, 32, 46, 0.45)';
  ctx.lineWidth = thick + 0.055;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(len, 0);
  ctx.stroke();

  // Main material body
  ctx.strokeStyle = drawColor;
  ctx.lineWidth = thick;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(len, 0);
  ctx.stroke();

  if (material === 'road' && !(opts.showStress && (opts.stress ?? 0) > 0.08)) {
    // Subtle asphalt center line (amber safety dash for movable hydraulic decks!)
    ctx.strokeStyle = opts.movable ? 'rgba(251, 191, 36, 0.96)' : 'rgba(255, 224, 130, 0.78)';
    ctx.lineWidth = opts.movable ? 0.048 : 0.032;
    ctx.setLineDash(opts.movable ? [0.22, 0.16] : [0.28, 0.24]);
    ctx.beginPath();
    ctx.moveTo(0.18, 0);
    ctx.lineTo(len - 0.18, 0);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (material === 'wood') {
    // Light timber highlight bevel
    ctx.strokeStyle = 'rgba(255, 238, 210, 0.35)';
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.moveTo(0.15, -0.028);
    ctx.lineTo(len - 0.15, -0.028);
    ctx.stroke();
  } else if (material === 'steel') {
    // Crisp I-beam flange & cross-rivet feel
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    ctx.moveTo(0.16, -0.042);
    ctx.lineTo(len - 0.16, -0.042);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.moveTo(0.16, 0.042);
    ctx.lineTo(len - 0.16, 0.042);
    ctx.stroke();
  }

  // Stress pulse highlight when near breaking (> 78%)
  if (opts.showStress && opts.stress !== undefined && opts.stress > 0.78) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = Math.max(0.03, 1.4 / opts.zoom);
    ctx.setLineDash([0.16, 0.16]);
    ctx.beginPath();
    ctx.moveTo(0.15, 0);
    ctx.lineTo(len - 0.15, 0);
    ctx.stroke();
  }

  ctx.restore();
}

function drawBlueprintMembers(
  ctx: CanvasRenderingContext2D,
  bp: BlueprintData,
  hoveredMemberId: string | null,
  zoom: number
) {
  const nodeMap = new Map<string, NodeData>();
  for (const n of bp.nodes) nodeMap.set(n.id, n);

  // Draw non-road structural members behind road deck
  const drawLayer = (filterRoad: boolean) => {
    for (const m of bp.members) {
      if ((m.material === 'road') !== filterRoad) continue;
      const a = nodeMap.get(m.a);
      const b = nodeMap.get(m.b);
      if (!a || !b) continue;
      drawSingleMember(ctx, a.x, a.y, b.x, b.y, m.material, {
        hovered: !m.locked && m.id === hoveredMemberId,
        locked: m.locked,
        movable: m.movable,
        zoom,
      });
    }
  };

  drawLayer(false);
  drawLayer(true);
}

function drawSimulatedMembers(
  ctx: CanvasRenderingContext2D,
  sim: SimState,
  showStress: boolean,
  zoom: number
) {
  const drawLayer = (filterRoad: boolean) => {
    for (let i = 0; i < sim.members.length; i++) {
      const m: SimMember = sim.members[i];
      if (m.broken) continue;
      if ((m.material === 'road') !== filterRoad) continue;
      const a = sim.nodes[m.aIndex];
      const b = sim.nodes[m.bIndex];
      const curLen = Math.hypot(b.x - a.x, b.y - a.y);
      const slackRatio = m.material === 'cable' ? Math.max(0, (m.restLength - curLen) / m.restLength) : 0;
      drawSingleMember(ctx, a.x, a.y, b.x, b.y, m.material, {
        stress: m.stress,
        showStress,
        movable: m.movable,
        slackRatio,
        zoom,
      });
    }
  };

  drawLayer(false);
  drawLayer(true);
}

function drawNodePin(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  fixed: boolean,
  anchorKind: NodeData['anchorKind'] | undefined,
  hovered: boolean,
  isPivot: boolean = false
) {
  ctx.save();
  const r = isPivot ? 0.21 : fixed ? 0.165 : 0.115;

  if (hovered) {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, r + 0.11, 0, Math.PI * 2);
    ctx.fill();
  }

  // Heavy bronze bearing ring for hydraulic pivot/trunnion hinges
  if (isPivot) {
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.arc(x, y, r + 0.045, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Outer ring
  ctx.fillStyle = fixed ? '#b91c1c' : '#334155';
  if (anchorKind === 'tower') ctx.fillStyle = '#0f766e';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Inner metallic pin head
  ctx.fillStyle = fixed ? '#fde68a' : '#e2e8f0';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.56, 0, Math.PI * 2);
  ctx.fill();

  // Center bolt hole
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.22, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawBlueprintNodes(
  ctx: CanvasRenderingContext2D,
  bp: BlueprintData,
  hoveredNodeId: string | null,
  _zoom: number
) {
  for (const n of bp.nodes) {
    drawNodePin(ctx, n.x, n.y, n.fixed, n.anchorKind, n.id === hoveredNodeId, Boolean(n.isPivot));
  }
}

function drawSimulatedNodes(ctx: CanvasRenderingContext2D, sim: SimState, _zoom: number) {
  for (const n of sim.nodes) {
    drawNodePin(ctx, n.x, n.y, n.fixed, n.anchorKind, false, Boolean(n.isPivot));
  }
}

function drawPreviewSegment(ctx: CanvasRenderingContext2D, p: PreviewState, zoom: number) {
  const { startPos, endPos, material, valid, length, cost } = p;
  const isHyd = material === 'hydraulic' || material === 'hydraulicSupport';
  const maxL = isHyd ? HYDRAULIC_SPECS[material].maxLength : MATERIALS[material].maxLength;

  ctx.save();
  if (isHyd && length > 0.15) {
    const angle = Math.atan2(endPos.y - startPos.y, endPos.x - startPos.x);
    const accent = material === 'hydraulicSupport' ? '#0ea5e9' : '#f59e0b';
    ctx.save();
    ctx.translate(startPos.x, startPos.y);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = valid ? '#e2e8f0' : '#fca5a5';
    ctx.lineWidth = 0.085;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(length, 0);
    ctx.stroke();
    const bLen = Math.min(length * 0.72, 2.0);
    ctx.fillStyle = valid ? '#1e3a52' : '#7f1d1d';
    ctx.beginPath();
    ctx.roundRect(0, -0.16, bLen, 0.32, 0.05);
    ctx.fill();
    ctx.fillStyle = valid ? accent : '#dc2626';
    ctx.fillRect(Math.max(0, bLen - 0.16), -0.18, 0.14, 0.36);
    ctx.restore();
  } else {
    ctx.strokeStyle = valid ? '#16a34a' : '#dc2626';
    ctx.lineWidth = 0.085;
    ctx.setLineDash([0.18, 0.12]);
    ctx.beginPath();
    ctx.moveTo(startPos.x, startPos.y);
    ctx.lineTo(endPos.x, endPos.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Max length hint circle around start node
  ctx.strokeStyle = valid ? 'rgba(22, 163, 74, 0.2)' : 'rgba(220, 38, 38, 0.28)';
  ctx.lineWidth = 1.5 / zoom;
  ctx.beginPath();
  ctx.arc(startPos.x, startPos.y, maxL, 0, Math.PI * 2);
  ctx.stroke();

  // Start & end preview dots
  ctx.fillStyle = valid ? '#16a34a' : '#dc2626';
  ctx.beginPath();
  ctx.arc(startPos.x, startPos.y, 0.11, 0, Math.PI * 2);
  ctx.arc(endPos.x, endPos.y, 0.11, 0, Math.PI * 2);
  ctx.fill();

  // World-space floating label (length & cost)
  const midX = (startPos.x + endPos.x) * 0.5;
  const midY = (startPos.y + endPos.y) * 0.5 - 0.36;
  const label = valid
    ? `${formatLength(length)} · ${formatCurrency(cost)}`
    : p.reason === 'too-long'
      ? `Zu lang (${formatLength(length)} / max ${formatLength(maxL)})`
      : p.reason === 'disabled'
        ? 'Hydraulik gesperrt'
        : p.reason === 'placement-locked'
          ? 'Nur feste Hydraulik'
          : p.reason === 'limit-reached'
            ? 'Hydraulik-Limit erreicht'
            : formatLength(length);

  ctx.save();
  ctx.translate(midX, midY);
  const invZ = 1 / zoom;
  ctx.scale(invZ, invZ);
  ctx.font = '600 12px "IBM Plex Mono", monospace';
  const tw = ctx.measureText(label).width;
  const pw = tw + 16;
  const ph = 24;
  ctx.fillStyle = valid ? 'rgba(22, 42, 60, 0.92)' : 'rgba(153, 27, 27, 0.94)';
  ctx.beginPath();
  ctx.roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 6);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0.5);
  ctx.restore();

  ctx.restore();
}

function drawVehicle(ctx: CanvasRenderingContext2D, v: SimVehicle, _zoom: number) {
  const { spec } = v;
  const bw = spec.bodyWidth;
  const bh = spec.bodyHeight;

  ctx.save();
  ctx.translate(v.cx, v.cy);
  ctx.rotate(v.angle);

  // Subtle drop shadow under chassis
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.beginPath();
  ctx.roundRect(-bw * 0.48, bh * 0.38, bw * 0.96, 0.12, 0.06);
  ctx.fill();

  if (spec.type === 'truck') {
    // Cargo box
    ctx.fillStyle = spec.accentColor;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.roundRect(-bw * 0.49, -bh * 0.52, bw * 0.68, bh * 0.88, 0.08);
    ctx.fill();
    ctx.stroke();

    // Accent band on cargo box
    ctx.fillStyle = spec.color;
    ctx.fillRect(-bw * 0.49, -bh * 0.06, bw * 0.68, bh * 0.16);

    // Cab
    ctx.fillStyle = spec.color;
    ctx.beginPath();
    ctx.moveTo(bw * 0.2, bh * 0.36);
    ctx.lineTo(bw * 0.2, -bh * 0.32);
    ctx.lineTo(bw * 0.37, -bh * 0.32);
    ctx.lineTo(bw * 0.49, -bh * 0.02);
    ctx.lineTo(bw * 0.49, bh * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Windshield
    ctx.fillStyle = '#c2e4f8';
    ctx.beginPath();
    ctx.moveTo(bw * 0.25, -bh * 0.26);
    ctx.lineTo(bw * 0.35, -bh * 0.26);
    ctx.lineTo(bw * 0.44, -bh * 0.02);
    ctx.lineTo(bw * 0.25, -bh * 0.02);
    ctx.closePath();
    ctx.fill();
  } else if (spec.type === 'van') {
    ctx.fillStyle = spec.color;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.roundRect(-bw * 0.48, -bh * 0.46, bw * 0.82, bh * 0.82, 0.12);
    ctx.fill();
    ctx.stroke();
    // Sloped nose
    ctx.beginPath();
    ctx.moveTo(bw * 0.26, -bh * 0.42);
    ctx.lineTo(bw * 0.48, -bh * 0.04);
    ctx.lineTo(bw * 0.48, bh * 0.36);
    ctx.lineTo(bw * 0.26, bh * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Window
    ctx.fillStyle = '#c2e4f8';
    ctx.beginPath();
    ctx.moveTo(bw * 0.18, -bh * 0.36);
    ctx.lineTo(bw * 0.26, -bh * 0.36);
    ctx.lineTo(bw * 0.41, -bh * 0.06);
    ctx.lineTo(bw * 0.18, -bh * 0.06);
    ctx.closePath();
    ctx.fill();
    // Side stripe
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-bw * 0.44, bh * 0.02, bw * 0.56, bh * 0.14);
  } else if (spec.type === 'suv') {
    ctx.fillStyle = spec.color;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.04;
    // Lower body
    ctx.beginPath();
    ctx.roundRect(-bw * 0.48, -bh * 0.06, bw * 0.96, bh * 0.46, 0.1);
    ctx.fill();
    ctx.stroke();
    // Cabin
    ctx.beginPath();
    ctx.moveTo(-bw * 0.42, -bh * 0.04);
    ctx.lineTo(-bw * 0.34, -bh * 0.48);
    ctx.lineTo(bw * 0.14, -bh * 0.48);
    ctx.lineTo(bw * 0.32, -bh * 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Windows
    ctx.fillStyle = '#c2e4f8';
    ctx.fillRect(-bw * 0.3, -bh * 0.39, bw * 0.22, bh * 0.28);
    ctx.beginPath();
    ctx.moveTo(-bw * 0.04, -bh * 0.39);
    ctx.lineTo(bw * 0.11, -bh * 0.39);
    ctx.lineTo(bw * 0.25, -bh * 0.11);
    ctx.lineTo(-bw * 0.04, -bh * 0.11);
    ctx.closePath();
    ctx.fill();
  } else {
    // Hatchback Pkw
    ctx.fillStyle = spec.color;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.roundRect(-bw * 0.48, -bh * 0.06, bw * 0.96, bh * 0.46, 0.14);
    ctx.fill();
    ctx.stroke();
    // Rounded roof
    ctx.beginPath();
    ctx.moveTo(-bw * 0.36, -bh * 0.04);
    ctx.lineTo(-bw * 0.2, -bh * 0.48);
    ctx.lineTo(bw * 0.1, -bh * 0.48);
    ctx.lineTo(bw * 0.28, -bh * 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Windows
    ctx.fillStyle = '#c2e4f8';
    ctx.beginPath();
    ctx.moveTo(-bw * 0.26, -bh * 0.09);
    ctx.lineTo(-bw * 0.15, -bh * 0.39);
    ctx.lineTo(bw * 0.07, -bh * 0.39);
    ctx.lineTo(bw * 0.2, -bh * 0.09);
    ctx.closePath();
    ctx.fill();
  }

  // Headlight glow
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(bw * 0.44, bh * 0.04, 0.08, 0.14);
  // Taillight
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(-bw * 0.5, bh * 0.04, 0.06, 0.13);

  ctx.restore();

  // Draw rotating wheels at exact physics positions
  for (const w of [v.rear, v.front]) {
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(w.angle);
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, 0, w.radius, 0, Math.PI * 2);
    ctx.fill();
    // Hubcap rim
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(0, 0, w.radius * 0.56, 0, Math.PI * 2);
    ctx.fill();
    // Spokes so spin is clearly readable
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.moveTo(-w.radius * 0.48, 0);
    ctx.lineTo(w.radius * 0.48, 0);
    ctx.moveTo(0, -w.radius * 0.48);
    ctx.lineTo(0, w.radius * 0.48);
    ctx.stroke();
    ctx.restore();
  }
}

export type { MemberData };

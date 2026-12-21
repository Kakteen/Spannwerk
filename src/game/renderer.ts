import { MATERIALS } from './materials';
import { ParticlePool } from './particles';
import { formatCurrency, formatLength, GRID_STEP, stressToColor } from './rules';
import {
  BlueprintData,
  LevelDef,
  MaterialType,
  MemberData,
  NodeData,
  PlayMode,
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
  material: MaterialType;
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

  // 1. Sunlit daylight sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0, '#9cc7e6');
  skyGrad.addColorStop(0.52, '#cde4f3');
  skyGrad.addColorStop(0.84, '#edf4f7');
  skyGrad.addColorStop(1, '#dcebf2');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle sun disc in upper right negative space
  const sunX = w * 0.82;
  const sunY = h * 0.16;
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
  sunHalo.addColorStop(0, 'rgba(255, 250, 232, 0.92)');
  sunHalo.addColorStop(0.28, 'rgba(255, 248, 220, 0.36)');
  sunHalo.addColorStop(1, 'rgba(255, 248, 220, 0)');
  ctx.fillStyle = sunHalo;
  ctx.fillRect(sunX - 160, sunY - 160, 320, 320);

  // 2. Drifting stylized clouds (screen-space parallax)
  drawClouds(ctx, w, h, worldTime);

  // 3. Layered Alpine mountains (parallax silhouette)
  drawMountainLayers(ctx, w, h, camera);

  // Enter world-space transform
  ctx.save();
  ctx.translate(w * 0.5 + camera.shakeX, h * 0.5 + camera.shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.cx, -camera.cy);

  // 4. Water surface stretching continuously across the canyon behind cliffs
  drawWaterBack(ctx, level, worldTime, camera, w, h);

  // 5. Drafting blueprint grid in build mode (soft radial feel, no harsh cloud box)
  if (state.showGrid && state.mode === 'build' && !state.isTitle) {
    drawDraftingGrid(ctx, level, camera);
  }

  // 6. Faceted low-poly cliff abutments, piers, towers & road approaches (in front of water!)
  drawCliffsAndRoads(ctx, level);

  // 7. Stylized pine trees on cliffs
  for (const tree of level.trees) {
    drawTree(ctx, tree, worldTime);
  }

  // 9. Start chevron & waving Goal flag banner
  drawStartAndGoalMarkers(ctx, level, worldTime);

  // 10. Ghost reference solution (Tipp toggle)
  if (state.showGhost && state.mode === 'build' && !state.isTitle) {
    drawGhostBlueprint(ctx, level.solution, camera.zoom);
  }

  // 11. Bridge structure (either static blueprint or live simulated bridge)
  if (state.mode === 'simulating' && state.sim) {
    drawSimulatedMembers(ctx, state.sim, state.showStress, camera.zoom);
    drawSimulatedNodes(ctx, state.sim, camera.zoom);
  } else {
    drawBlueprintMembers(ctx, state.blueprint, state.hoveredMemberId, camera.zoom);
    drawBlueprintNodes(ctx, state.blueprint, state.hoveredNodeId, camera.zoom);
  }

  // 12. Vehicles
  if (state.mode === 'simulating' && state.sim) {
    for (const v of state.sim.vehicles) {
      drawVehicle(ctx, v, camera.zoom);
    }
  } else if (!state.isTitle) {
    // Show vehicles parked waiting at start line during build mode
    for (const spec of level.vehicles) {
      const wheelY = -spec.wheelRadius;
      const staticV: SimVehicle = {
        spec,
        rear: {
          x: spec.startX - spec.wheelBase * 0.5,
          y: wheelY,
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
          x: spec.startX + spec.wheelBase * 0.5,
          y: wheelY,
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
        cx: spec.startX,
        cy: wheelY - spec.bodyHeight * 0.52,
        angle: 0,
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
  drawWaterHighlights(ctx, level, worldTime, camera, w, h);

  ctx.restore();
}

function drawClouds(ctx: CanvasRenderingContext2D, w: number, h: number, time: number) {
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  const clouds = [
    { baseX: 0.12, y: 0.14, scale: 1.0, speed: 6 },
    { baseX: 0.44, y: 0.09, scale: 1.25, speed: 4.5 },
    { baseX: 0.72, y: 0.22, scale: 0.85, speed: 7.2 },
    { baseX: 0.91, y: 0.12, scale: 0.95, speed: 5.5 },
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

function drawMountainLayers(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera) {
  const pxOffset = -cam.cx * 3;
  const horizonY = h * 0.62 - cam.cy * 4;

  // Far range
  ctx.fillStyle = '#adc7dc';
  ctx.beginPath();
  ctx.moveTo(-40, h);
  const farPeaks = [
    [0.0, -90],
    [0.14, -170],
    [0.29, -110],
    [0.45, -210],
    [0.62, -135],
    [0.78, -195],
    [0.92, -125],
    [1.08, -165],
  ];
  for (const [fx, dy] of farPeaks) {
    ctx.lineTo(fx * w + pxOffset * 0.25, horizonY + dy);
  }
  ctx.lineTo(w + 40, h);
  ctx.closePath();
  ctx.fill();

  // Subtle sunlit snow caps on highest distant peaks
  ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
  const snowPeaks = [
    [0.14, -170, 32],
    [0.45, -210, 44],
    [0.78, -195, 38],
  ];
  for (const [fx, dy, size] of snowPeaks) {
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

  // Mid range (cool slate-blue-sage)
  ctx.fillStyle = '#92b4c8';
  ctx.beginPath();
  ctx.moveTo(-40, h);
  const midPeaks = [
    [-0.04, -55],
    [0.12, -120],
    [0.26, -70],
    [0.4, -115],
    [0.54, -45],
    [0.7, -125],
    [0.86, -80],
    [1.05, -135],
  ];
  for (const [fx, dy] of midPeaks) {
    ctx.lineTo(fx * w + pxOffset * 0.55, horizonY + dy + 28);
  }
  ctx.lineTo(w + 40, h);
  ctx.closePath();
  ctx.fill();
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

function drawCliffsAndRoads(ctx: CanvasRenderingContext2D, level: LevelDef) {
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
    } else if (cliff.kind === 'pier') {
      // Stone rock pier in river
      ctx.fillStyle = '#736d66';
      ctx.fill();
      ctx.strokeStyle = '#534e48';
      ctx.lineWidth = 0.05;
      ctx.stroke();
      // Concrete foundation pad on top of pier
      const topL = pts[0].x;
      const topR = pts[1].x;
      const topY = pts[0].y;
      ctx.fillStyle = '#bfc6cb';
      ctx.fillRect(topL - 0.12, topY - 0.06, topR - topL + 0.24, 0.32);
      ctx.fillStyle = '#8a949c';
      ctx.fillRect(topL - 0.12, topY + 0.22, topR - topL + 0.24, 0.08);
    } else {
      // Earthy low-poly rock strata cliff with crisp geometric facets
      const grad = ctx.createLinearGradient(0, 0, 0, 8.5);
      grad.addColorStop(0, '#96826d');
      grad.addColorStop(0.5, '#766757');
      grad.addColorStop(1, '#4f453b');
      ctx.fillStyle = grad;
      ctx.fill();

      // Clip internal rock strata facets strictly inside cliff silhouette
      ctx.save();
      ctx.clip();
      const edgeX = cliff.kind === 'left' ? pts[1].x : pts[0].x;
      const dir = cliff.kind === 'left' ? -1 : 1;

      // Diagonal geometric rock strata layers
      ctx.fillStyle = 'rgba(255, 240, 218, 0.08)';
      ctx.beginPath();
      ctx.moveTo(edgeX, 0);
      ctx.lineTo(edgeX + dir * 2.2, 0);
      ctx.lineTo(edgeX + dir * 3.8, 3.8);
      ctx.lineTo(edgeX + dir * 0.6, 5.2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(42, 32, 24, 0.14)';
      ctx.beginPath();
      ctx.moveTo(edgeX + dir * 1.4, 2.2);
      ctx.lineTo(edgeX + dir * 6.5, 1.4);
      ctx.lineTo(edgeX + dir * 8.2, 5.6);
      ctx.lineTo(edgeX + dir * 2.6, 6.2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 236, 206, 0.06)';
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
      ctx.fillStyle = 'rgba(255, 244, 224, 0.14)';
      ctx.beginPath();
      ctx.moveTo(edgeX, 0);
      ctx.lineTo(edgeX + dir * 0.55, 0);
      ctx.lineTo(edgeX + dir * 2.2, 12);
      ctx.lineTo(edgeX + dir * 1.4, 12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Subtle dark outline along cliff lip
      ctx.strokeStyle = 'rgba(58, 46, 36, 0.4)';
      ctx.lineWidth = 0.045;
      ctx.stroke();

      // Lush grassy ledge top cap
      const topLeft = pts[0].x;
      const topRight = pts[1].x;
      ctx.fillStyle = '#5f9a56';
      ctx.fillRect(topLeft, 0.1, topRight - topLeft, 0.44);
      ctx.fillStyle = '#477a40';
      ctx.fillRect(topLeft, 0.46, topRight - topLeft, 0.16);
      // Soft overhang shadow strip under grass
      ctx.fillStyle = 'rgba(34, 26, 20, 0.22)';
      ctx.fillRect(topLeft, 0.62, topRight - topLeft, 0.12);

      // Asphalt approach roadway on cliff top (flush at y = 0)
      ctx.fillStyle = '#3b4550';
      ctx.fillRect(topLeft, 0, topRight - topLeft, 0.24);
      ctx.fillStyle = '#252d36';
      ctx.fillRect(topLeft, 0.2, topRight - topLeft, 0.05);
      // Dashed white center stripe
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.lineWidth = 0.042;
      ctx.setLineDash([0.55, 0.45]);
      ctx.beginPath();
      ctx.moveTo(topLeft, 0.1);
      ctx.lineTo(topRight, 0.1);
      ctx.stroke();
      ctx.setLineDash([]);

      // Concrete abutment block at gap edge
      const blockX = cliff.kind === 'left' ? edgeX - 0.58 : edgeX - 0.02;
      ctx.fillStyle = '#cfd5da';
      ctx.fillRect(blockX, 0, 0.6, 0.68);
      ctx.fillStyle = '#9aa4ad';
      ctx.fillRect(blockX, 0.46, 0.6, 0.22);
      ctx.strokeStyle = '#626d78';
      ctx.lineWidth = 0.035;
      ctx.strokeRect(blockX, 0, 0.6, 0.68);
    }

    ctx.restore();
  }
}

function drawTree(ctx: CanvasRenderingContext2D, tree: TreeProp, time: number) {
  const sway = Math.sin(time * 1.1 + tree.x * 0.7) * 0.025;
  ctx.save();
  ctx.translate(tree.x, tree.y);
  ctx.scale(tree.scale, tree.scale);

  // Trunk
  ctx.fillStyle = '#6c4f3a';
  ctx.fillRect(-0.1, -0.65, 0.2, 0.65);

  // Layered conifer triangles
  const shades = tree.variant === 0 ? ['#346346', '#3f7653', '#4d8a62'] : tree.variant === 1 ? ['#2f5a4a', '#3b6d5a', '#48826b'] : ['#3d6b3d', '#4c804c', '#5b945a'];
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
  }
  ctx.restore();
}

function drawStartAndGoalMarkers(ctx: CanvasRenderingContext2D, level: LevelDef, time: number) {
  // Goal checkered banner flag on right cliff
  const gx = level.goalX;
  ctx.save();
  ctx.translate(gx, 0);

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

  // Waving flag
  const wave = Math.sin(time * 4.5) * 0.06;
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
  ctx.fillRect(gx - 0.18, -0.05, 0.36, 0.09);
  ctx.restore();
}

function drawWaterBack(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  time: number,
  cam: Camera,
  w: number,
  h: number
) {
  const left = cam.cx - (w / cam.zoom) * 0.7;
  const right = cam.cx + (w / cam.zoom) * 0.7;
  const bottom = cam.cy + (h / cam.zoom) * 0.8 + 4;
  const wy = level.waterLevel;

  const grad = ctx.createLinearGradient(0, wy, 0, bottom);
  grad.addColorStop(0, '#62b3d8');
  grad.addColorStop(0.32, '#3d8db7');
  grad.addColorStop(1, '#1f5374');

  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  for (let x = left; x <= right; x += 0.5) {
    const wave = Math.sin(x * 0.9 + time * 1.8) * 0.055 + Math.cos(x * 1.7 - time * 1.2) * 0.028;
    ctx.lineTo(x, wy + wave);
  }
  ctx.lineTo(right, bottom);
  ctx.closePath();
  ctx.fill();

  // Crisp sunlit surface crest highlight
  ctx.strokeStyle = 'rgba(232, 248, 255, 0.78)';
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  for (let x = left; x <= right; x += 0.45) {
    const wave = Math.sin(x * 0.9 + time * 1.8) * 0.055 + Math.cos(x * 1.7 - time * 1.2) * 0.028;
    if (x === left) ctx.moveTo(x, wy + wave);
    else ctx.lineTo(x, wy + wave);
  }
  ctx.stroke();

  // Gentle depth shimmer bands inside the river
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 0.04;
  for (let row = 0; row < 4; row++) {
    const ry = wy + 0.55 + row * 0.75;
    for (let i = -3; i <= 3; i++) {
      const rx = ((i * 2.8 + Math.sin(time * 0.7 + row * 1.9 + i) * 0.45));
      const rw = 0.8 + (row % 2) * 0.5;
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
  _h: number
) {
  // Draw gentle foreground caustic lines strictly within the open canyon channel
  const leftCliff = level.cliffs.find((c) => c.kind === 'left');
  const rightCliff = level.cliffs.find((c) => c.kind === 'right');
  const minX = leftCliff ? leftCliff.points[1].x - 0.65 : -6;
  const maxX = rightCliff ? rightCliff.points[0].x + 0.65 : 6;
  const wy = level.waterLevel;

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.lineWidth = 0.045;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const sx = minX + ((i + 0.5) / 6) * (maxX - minX) + Math.sin(time * 1.2 + i * 1.7) * 0.25;
    const sy = wy + 0.25 + (i % 3) * 0.22;
    ctx.beginPath();
    ctx.moveTo(sx - 0.32, sy);
    ctx.lineTo(sx + 0.32, sy);
    ctx.stroke();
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
  const drawColor = opts.hovered ? '#dc2626' : baseColor;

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
    // Subtle asphalt center line on top deck
    ctx.strokeStyle = 'rgba(255, 224, 130, 0.78)';
    ctx.lineWidth = 0.032;
    ctx.setLineDash([0.28, 0.24]);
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
        hovered: m.id === hoveredMemberId,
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
  hovered: boolean
) {
  ctx.save();
  const r = fixed ? 0.165 : 0.115;

  if (hovered) {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, r + 0.11, 0, Math.PI * 2);
    ctx.fill();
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
    drawNodePin(ctx, n.x, n.y, n.fixed, n.anchorKind, n.id === hoveredNodeId);
  }
}

function drawSimulatedNodes(ctx: CanvasRenderingContext2D, sim: SimState, _zoom: number) {
  for (const n of sim.nodes) {
    drawNodePin(ctx, n.x, n.y, n.fixed, n.anchorKind, false);
  }
}

function drawPreviewSegment(ctx: CanvasRenderingContext2D, p: PreviewState, zoom: number) {
  const { startPos, endPos, material, valid, length, cost } = p;
  ctx.save();
  ctx.strokeStyle = valid ? '#16a34a' : '#dc2626';
  ctx.lineWidth = 0.085;
  ctx.setLineDash([0.18, 0.12]);
  ctx.beginPath();
  ctx.moveTo(startPos.x, startPos.y);
  ctx.lineTo(endPos.x, endPos.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Max length hint circle around start node
  const maxL = MATERIALS[material].maxLength;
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

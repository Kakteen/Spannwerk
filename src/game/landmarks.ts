import {
  ClearanceZone,
  LevelDef,
  LevelLandmark,
  SeasonType,
  SimState,
  WindConfig,
} from './types';

function getCliffSurfaceX(level: LevelDef, side: 'left' | 'right'): { x: number; y: number } {
  const cliff = level.cliffs.find((c) => c.kind === side);
  if (!cliff || cliff.points.length < 2) {
    return side === 'left'
      ? { x: -8, y: level.elevation?.leftY ?? 0 }
      : { x: 8, y: level.elevation?.rightY ?? 0 };
  }
  const edgeX = side === 'left' ? cliff.points[1].x : cliff.points[0].x;
  const edgeY = side === 'left' ? level.elevation?.leftY ?? cliff.points[1].y : level.elevation?.rightY ?? cliff.points[0].y;
  return { x: edgeX, y: edgeY };
}

function getPierTop(level: LevelDef): { x: number; y: number } | null {
  const pier = level.cliffs.find((c) => c.kind === 'pier');
  if (!pier || pier.points.length < 2) return null;
  return {
    x: (pier.points[0].x + pier.points[1].x) * 0.5,
    y: pier.points[0].y,
  };
}

/**
 * Resolves exact world anchor coordinates for a landmark on the current level.
 */
function resolveLandmarkPos(level: LevelDef, lm: LevelLandmark): { x: number; y: number } {
  const leftEdge = getCliffSurfaceX(level, 'left');
  const rightEdge = getCliffSurfaceX(level, 'right');
  const pier = getPierTop(level);
  const ox = lm.offsetX ?? 0;
  const oy = lm.offsetY ?? 0;

  if (lm.side === 'left') {
    return { x: leftEdge.x - 2.6 + ox, y: leftEdge.y + oy };
  }
  if (lm.side === 'right') {
    return { x: rightEdge.x + 2.6 + ox, y: rightEdge.y + oy };
  }
  if (lm.side === 'center') {
    const isBackdrop = lm.kind === 'waterfall' || lm.kind === 'rockArch' || lm.kind === 'dam';
    return {
      x: (isBackdrop ? 0 : pier ? pier.x : 0) + ox,
      y: (isBackdrop ? 0.5 : pier ? pier.y : level.waterLevel - 0.1) + oy,
    };
  }
  if (lm.side === 'water') {
    return { x: ox, y: level.waterLevel + oy };
  }
  // sky
  return { x: ox, y: -4.2 + oy };
}

export function drawBackgroundLandmarks(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  time: number,
  season: SeasonType
): void {
  const landmarks = level.landmarks;
  if (!landmarks || landmarks.length === 0) return;

  for (const lm of landmarks) {
    if (lm.kind === 'waterfall' || lm.kind === 'balloon' || lm.kind === 'rockArch' || lm.kind === 'dam') {
      const pos = resolveLandmarkPos(level, lm);
      drawSingleLandmark(ctx, lm, pos.x, pos.y, level, time, season);
    }
  }
}

export function drawForegroundLandmarks(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  time: number,
  season: SeasonType
): void {
  const landmarks = level.landmarks;
  if (!landmarks || landmarks.length === 0) return;

  for (const lm of landmarks) {
    if (lm.kind === 'waterfall' || lm.kind === 'balloon' || lm.kind === 'rockArch' || lm.kind === 'dam') {
      continue;
    }
    const pos = resolveLandmarkPos(level, lm);
    drawSingleLandmark(ctx, lm, pos.x, pos.y, level, time, season);
  }
}

function drawSingleLandmark(
  ctx: CanvasRenderingContext2D,
  lm: LevelLandmark,
  x: number,
  y: number,
  level: LevelDef,
  time: number,
  season: SeasonType
): void {
  const s = lm.scale ?? 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  switch (lm.kind) {
    case 'windmill': {
      // Cozy Dutch/Alpine stone windmill with animated rotating wooden sails
      ctx.fillStyle = '#e7dfd1';
      ctx.strokeStyle = '#6f6556';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-0.75, 0);
      ctx.lineTo(-0.42, -2.8);
      ctx.lineTo(0.42, -2.8);
      ctx.lineTo(0.75, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Wooden trim bands
      ctx.fillStyle = '#8b6f4e';
      ctx.fillRect(-0.57, -1.5, 1.14, 0.14);
      // Door & window
      ctx.fillStyle = '#5a3b22';
      ctx.beginPath();
      ctx.roundRect(-0.2, -0.78, 0.4, 0.78, [0.2, 0.2, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(-0.14, -2.15, 0.28, 0.34);

      // Conical roof cap
      ctx.fillStyle = season === 'winter' ? '#cbd5e1' : '#b45309';
      ctx.beginPath();
      ctx.moveTo(-0.55, -2.78);
      ctx.lineTo(0, -3.55);
      ctx.lineTo(0.55, -2.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Rotating sails
      const windSpeed = level.wind ? 1.8 + Math.abs(level.wind.force) * 0.45 : 0.85;
      ctx.save();
      ctx.translate(0, -2.55);
      ctx.rotate(time * windSpeed);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI * 0.5);
        ctx.fillStyle = '#6d4c2c';
        ctx.fillRect(-0.04, 0, 0.08, -2.15);
        ctx.fillStyle = lm.color ?? '#f5f0e6';
        ctx.strokeStyle = '#927858';
        ctx.lineWidth = 0.03;
        ctx.fillRect(0.04, -2.02, 0.38, 1.48);
        ctx.strokeRect(0.04, -2.02, 0.38, 1.48);
        // Lattice lines
        ctx.beginPath();
        for (let ly = -1.7; ly < -0.6; ly += 0.32) {
          ctx.moveTo(0.04, ly);
          ctx.lineTo(0.42, ly);
        }
        ctx.stroke();
      }
      ctx.fillStyle = '#4a3520';
      ctx.beginPath();
      ctx.arc(0, 0, 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'lighthouse': {
      // Iconic red-and-white striped lighthouse with sweeping golden beam
      const beamDir = Math.sin(time * 1.15);
      ctx.save();
      ctx.translate(0, -3.45);
      const beamGrad = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 5.2);
      beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
      beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(beamDir > 0 ? 5.2 : -5.2, -1.1);
      ctx.lineTo(beamDir > 0 ? 5.2 : -5.2, 1.1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const stripes = 5;
      for (let i = 0; i < stripes; i++) {
        const t0 = i / stripes;
        const t1 = (i + 1) / stripes;
        const y0 = -t0 * 3.1;
        const y1 = -t1 * 3.1;
        const w0 = 0.65 - t0 * 0.25;
        const w1 = 0.65 - t1 * 0.25;
        ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f8fafc';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 0.04;
        ctx.beginPath();
        ctx.moveTo(-w0, y0);
        ctx.lineTo(w0, y0);
        ctx.lineTo(w1, y1);
        ctx.lineTo(-w1, y1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Gallery deck & lantern room
      ctx.fillStyle = '#334155';
      ctx.fillRect(-0.52, -3.18, 1.04, 0.14);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-0.3, -3.62, 0.6, 0.44);
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.moveTo(-0.42, -3.62);
      ctx.lineTo(0, -4.18);
      ctx.lineTo(0.42, -3.62);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'cabin': {
      // Cozy alpine timber cabin with glowing warm windows & smoking chimney
      ctx.fillStyle = '#92400e';
      ctx.fillRect(0.65, -2.15, 0.3, 0.9);
      // Animated smoke puffs
      for (let i = 0; i < 3; i++) {
        const p = ((time * 0.5 + i * 0.33) % 1);
        ctx.fillStyle = `rgba(241, 245, 249, ${(1 - p) * 0.65})`;
        ctx.beginPath();
        ctx.arc(0.8 + p * 0.7, -2.25 - p * 1.1, 0.14 + p * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#8b5a2b';
      ctx.strokeStyle = '#4a2e14';
      ctx.lineWidth = 0.05;
      ctx.fillRect(-1.05, -1.25, 2.1, 1.25);
      ctx.strokeRect(-1.05, -1.25, 2.1, 1.25);
      // Log lines
      ctx.strokeStyle = 'rgba(74, 46, 20, 0.35)';
      for (let ly = -1.0; ly < -0.1; ly += 0.25) {
        ctx.beginPath();
        ctx.moveTo(-1.05, ly);
        ctx.lineTo(1.05, ly);
        ctx.stroke();
      }
      // Pitched roof
      ctx.fillStyle = season === 'winter' ? '#f8fafc' : '#7f1d1d';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-1.35, -1.22);
      ctx.lineTo(0, -2.28);
      ctx.lineTo(1.35, -1.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing windows & door
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-0.78, -0.82, 0.42, 0.38);
      ctx.fillRect(0.36, -0.82, 0.42, 0.38);
      ctx.fillStyle = '#451a03';
      ctx.fillRect(-0.2, -0.78, 0.4, 0.78);
      break;
    }

    case 'castle': {
      // Grand medieval stone fortress keep with turrets & waving banner
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.05;
      // Main keep
      ctx.fillRect(-1.45, -2.15, 2.9, 2.15);
      ctx.strokeRect(-1.45, -2.15, 2.9, 2.15);
      // Left & right towers
      ctx.fillStyle = '#8494a7';
      ctx.fillRect(-1.75, -3.15, 0.72, 3.15);
      ctx.strokeRect(-1.75, -3.15, 0.72, 3.15);
      ctx.fillRect(1.03, -3.15, 0.72, 3.15);
      ctx.strokeRect(1.03, -3.15, 0.72, 3.15);
      // Battlements
      ctx.fillStyle = '#cbd5e1';
      for (let bx = -1.2; bx <= 0.9; bx += 0.46) {
        ctx.fillRect(bx, -2.42, 0.28, 0.28);
      }
      // Pointed turret roofs
      ctx.fillStyle = lm.color ?? '#1e40af';
      for (const tx of [-1.39, 1.39]) {
        ctx.beginPath();
        ctx.moveTo(tx - 0.5, -3.15);
        ctx.lineTo(tx, -4.05);
        ctx.lineTo(tx + 0.5, -3.15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Waving royal banner
      const wave = Math.sin(time * 4) * 0.08;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(0, -2.15);
      ctx.lineTo(0, -3.35);
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(0, -3.35);
      ctx.lineTo(0.85, -3.16 + wave);
      ctx.lineTo(0, -2.92);
      ctx.closePath();
      ctx.fill();
      // Arch gate
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(-0.42, -1.05, 0.84, 1.05, [0.42, 0.42, 0, 0]);
      ctx.fill();
      break;
    }

    case 'crane': {
      // Tall yellow lattice construction crane with gently swaying hook
      const dir = lm.side === 'right' ? -1 : 1;
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 0.09;
      ctx.beginPath();
      // Vertical mast
      ctx.moveTo(-0.22, 0);
      ctx.lineTo(-0.22, -4.8);
      ctx.moveTo(0.22, 0);
      ctx.lineTo(0.22, -4.8);
      for (let my = 0; my > -4.6; my -= 0.65) {
        ctx.moveTo(-0.22, my);
        ctx.lineTo(0.22, my - 0.65);
        ctx.moveTo(0.22, my);
        ctx.lineTo(-0.22, my - 0.65);
      }
      // Horizontal jib boom
      ctx.moveTo(-dir * 1.4, -4.55);
      ctx.lineTo(dir * 3.8, -4.55);
      ctx.moveTo(-dir * 1.2, -4.85);
      ctx.lineTo(dir * 3.4, -4.55);
      ctx.moveTo(0, -5.45);
      ctx.lineTo(-dir * 1.4, -4.55);
      ctx.moveTo(0, -5.45);
      ctx.lineTo(dir * 3.8, -4.55);
      ctx.stroke();
      // Counterweight
      ctx.fillStyle = '#475569';
      ctx.fillRect(-dir * 1.45 - 0.25, -4.55, 0.72, 0.42);
      // Swaying cable & steel beam load
      const sway = Math.sin(time * 1.1) * 0.16;
      const hx = dir * 2.6 + sway;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.moveTo(dir * 2.6, -4.55);
      ctx.lineTo(hx, -2.95);
      ctx.stroke();
      ctx.fillStyle = '#eab308';
      ctx.fillRect(hx - 0.12, -3.02, 0.24, 0.18);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(hx - 0.72, -2.74, 1.44, 0.18);
      break;
    }

    case 'factory': {
      // Industrial brick factory with twin smokestacks & animated smoke
      ctx.fillStyle = '#7c2d12';
      ctx.strokeStyle = '#3b1507';
      ctx.lineWidth = 0.05;
      // Twin chimneys
      for (const cx of [-0.95, 0.45]) {
        ctx.fillStyle = '#57534e';
        ctx.beginPath();
        ctx.moveTo(cx - 0.26, -1.6);
        ctx.lineTo(cx - 0.16, -3.9);
        ctx.lineTo(cx + 0.16, -3.9);
        ctx.lineTo(cx + 0.26, -1.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Warning band
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(cx - 0.18, -3.55, 0.36, 0.2);
        // Animated rising smoke
        for (let i = 0; i < 4; i++) {
          const p = ((time * 0.42 + i * 0.25 + cx * 0.2) % 1);
          const windShift = (level.wind?.force ?? 0.6) * p * 0.85;
          ctx.fillStyle = `rgba(226, 232, 240, ${(1 - p) * 0.58})`;
          ctx.beginPath();
          ctx.arc(cx + p * 0.8 + windShift, -4.0 - p * 1.6, 0.2 + p * 0.38, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Sawtooth roof hall
      ctx.fillStyle = '#9a3412';
      ctx.beginPath();
      ctx.moveTo(-1.55, 0);
      ctx.lineTo(-1.55, -1.65);
      ctx.lineTo(-0.5, -2.2);
      ctx.lineTo(-0.5, -1.65);
      ctx.lineTo(0.55, -2.2);
      ctx.lineTo(0.55, -1.65);
      ctx.lineTo(1.55, -2.2);
      ctx.lineTo(1.55, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Lit industrial windows
      ctx.fillStyle = '#fde68a';
      for (let wx = -1.2; wx <= 0.95; wx += 0.62) {
        ctx.fillRect(wx, -1.05, 0.38, 0.52);
      }
      break;
    }

    case 'waterfall': {
      // Dramatic animated background waterfall emerging from a sculpted rocky cliff ridge
      const fallTop = -4.8;
      const fallBot = level.waterLevel - y + 0.15;
      const grad = ctx.createLinearGradient(0, fallTop, 0, fallBot);
      grad.addColorStop(0, 'rgba(224, 242, 254, 0.92)');
      grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.76)');
      grad.addColorStop(1, 'rgba(186, 230, 253, 0.92)');

      // Sculpted low-poly rock cliff shoulders rising behind the cascade
      ctx.fillStyle =
        season === 'winter'
          ? '#475569'
          : season === 'desert'
            ? '#9a4f2d'
            : season === 'jungle'
              ? '#2e4738'
              : '#5e5850';
      ctx.beginPath();
      ctx.moveTo(-4.4, fallBot);
      ctx.lineTo(-3.4, fallTop + 1.2);
      ctx.lineTo(-2.1, fallTop - 0.15);
      ctx.lineTo(-1.3, fallTop + 0.12);
      ctx.lineTo(1.3, fallTop + 0.12);
      ctx.lineTo(2.2, fallTop - 0.25);
      ctx.lineTo(3.5, fallTop + 1.3);
      ctx.lineTo(4.5, fallBot);
      ctx.closePath();
      ctx.fill();

      // Sunlit rock facet highlight
      ctx.fillStyle = season === 'winter' ? 'rgba(241, 245, 249, 0.16)' : 'rgba(255, 240, 220, 0.12)';
      ctx.beginPath();
      ctx.moveTo(-2.1, fallTop - 0.15);
      ctx.lineTo(-1.3, fallTop + 0.12);
      ctx.lineTo(-1.5, fallBot);
      ctx.lineTo(-3.2, fallBot);
      ctx.closePath();
      ctx.fill();

      // Optional winter snow cap or jungle moss cap on cliff shoulders
      if (season === 'winter' || season === 'jungle') {
        ctx.fillStyle = season === 'winter' ? '#f8fafc' : '#10b981';
        ctx.beginPath();
        ctx.moveTo(-2.1, fallTop - 0.15);
        ctx.lineTo(-1.3, fallTop + 0.12);
        ctx.lineTo(-1.5, fallTop + 0.55);
        ctx.lineTo(-2.9, fallTop + 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(2.2, fallTop - 0.25);
        ctx.lineTo(1.3, fallTop + 0.12);
        ctx.lineTo(1.6, fallTop + 0.55);
        ctx.lineTo(3.0, fallTop + 0.75);
        ctx.closePath();
        ctx.fill();
      }

      // Cascading water sheet
      ctx.fillStyle = grad;
      ctx.fillRect(-1.35, fallTop + 0.1, 2.7, fallBot - fallTop - 0.1);

      // Crest foam lip at top of fall
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.ellipse(0, fallTop + 0.12, 1.4, 0.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Falling vertical foam streaks
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 0.11;
      for (let i = -3; i <= 3; i++) {
        const fx = i * 0.36;
        const offset = ((time * 3.8 + i * 0.7) % 1) * 1.4;
        for (let fy = fallTop + 0.2 + offset; fy < fallBot - 0.5; fy += 1.4) {
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.lineTo(fx, Math.min(fallBot, fy + 0.72));
          ctx.stroke();
        }
      }
      // Rising splash mist clouds at base
      for (let i = -2; i <= 2; i++) {
        const r = 0.75 + Math.sin(time * 2.8 + i * 1.6) * 0.18;
        ctx.fillStyle = 'rgba(240, 249, 255, 0.65)';
        ctx.beginPath();
        ctx.arc(i * 0.65, fallBot - 0.15, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'balloon': {
      // Colorful hot air balloon gently bobbing & drifting across the sky
      const bobY = Math.sin(time * 0.85 + (lm.offsetX ?? 0)) * 0.42;
      const swayX = Math.cos(time * 0.45) * 0.3;
      ctx.translate(swayX, bobY);
      // Basket ropes & wicker basket
      ctx.strokeStyle = '#5c4033';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.moveTo(-0.24, 0.1);
      ctx.lineTo(-0.18, 0.65);
      ctx.moveTo(0.24, 0.1);
      ctx.lineTo(0.18, 0.65);
      ctx.stroke();
      ctx.fillStyle = '#a16207';
      ctx.fillRect(-0.22, 0.65, 0.44, 0.32);
      // Envelope
      ctx.fillStyle = lm.color ?? '#ef4444';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.arc(0, -0.78, 1.05, Math.PI * 0.82, Math.PI * 2.18);
      ctx.lineTo(0.28, 0.12);
      ctx.lineTo(-0.28, 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Decorative stripes
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.ellipse(0, -0.78, 0.42, 1.02, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-1.02, -0.9, 2.04, 0.22);
      break;
    }

    case 'watchtower':
    case 'ruin': {
      // Weathered stone watchtower or ancient arched ruin
      ctx.fillStyle =
        season === 'desert' ? '#d4a373' : season === 'jungle' ? '#6b7c70' : '#a8a29e';
      ctx.strokeStyle =
        season === 'desert' ? '#92400e' : season === 'jungle' ? '#2d3f35' : '#57534e';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-0.68, 0);
      ctx.lineTo(-0.62, -2.1);
      ctx.lineTo(-0.28, -2.35);
      ctx.lineTo(-0.08, -1.95);
      ctx.lineTo(0.25, -2.25);
      ctx.lineTo(0.62, -1.75);
      ctx.lineTo(0.68, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Arched opening
      ctx.fillStyle = '#292524';
      ctx.beginPath();
      ctx.roundRect(-0.26, -0.92, 0.52, 0.92, [0.26, 0.26, 0, 0]);
      ctx.fill();
      // Ivy / moss / desert scrub patch
      ctx.fillStyle =
        season === 'autumn'
          ? '#ea580c'
          : season === 'winter'
            ? '#f8fafc'
            : season === 'desert'
              ? '#ca8a04'
              : season === 'jungle'
                ? '#059669'
                : '#16a34a';
      ctx.beginPath();
      ctx.arc(-0.4, -1.6, 0.26, 0, Math.PI * 2);
      ctx.arc(-0.2, -1.9, 0.22, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'sunkenShip': {
      // Dramatic half-submerged wooden shipwreck resting tilted in the river
      ctx.save();
      ctx.rotate(-0.34 + Math.sin(time * 0.9) * 0.03);
      ctx.fillStyle = '#5c3a21';
      ctx.strokeStyle = '#2e1a0c';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-1.35, -0.2);
      ctx.lineTo(1.15, -0.2);
      ctx.lineTo(0.75, 0.55);
      ctx.lineTo(-0.95, 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Broken mast & tattered sail
      ctx.strokeStyle = '#4a2e14';
      ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.moveTo(0, -0.2);
      ctx.lineTo(0.1, -1.85);
      ctx.moveTo(-0.55, -1.25);
      ctx.lineTo(0.75, -1.15);
      ctx.stroke();
      ctx.fillStyle = 'rgba(241, 245, 249, 0.65)';
      ctx.beginPath();
      ctx.moveTo(-0.45, -1.2);
      ctx.lineTo(0.65, -1.12);
      ctx.lineTo(0.35, -0.58);
      ctx.lineTo(-0.18, -0.78);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'flowerArch': {
      // Welcoming spring blossom arch over the roadside
      ctx.strokeStyle = '#5c3a21';
      ctx.lineWidth = 0.11;
      ctx.beginPath();
      ctx.arc(0, 0, 1.45, Math.PI, 0);
      ctx.stroke();
      const colors = ['#f472b6', '#fbcfe8', '#fde047', '#ffffff'];
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI + (i / 10) * Math.PI;
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 1.45, Math.sin(a) * 1.45, 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'windsock': {
      // Orange-and-white striped aviation windsock responding to actual wind force
      const wForce = level.wind?.force ?? 2;
      const dir = wForce >= 0 ? 1 : -1;
      const gust = Math.sin(time * 5.2) * 0.12;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -2.55);
      ctx.stroke();
      const droop = Math.max(0.08, 0.55 - Math.abs(wForce) * 0.14) + gust;
      const segs = 4;
      for (let i = 0; i < segs; i++) {
        const x0 = dir * i * 0.34;
        const x1 = dir * (i + 1) * 0.34;
        const y0 = -2.48 + i * droop * 0.25;
        const y1 = -2.48 + (i + 1) * droop * 0.25;
        const r0 = 0.2 - i * 0.028;
        const r1 = 0.2 - (i + 1) * 0.028;
        ctx.fillStyle = i % 2 === 0 ? '#f97316' : '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(x0, y0 - r0);
        ctx.lineTo(x1, y1 - r1);
        ctx.lineTo(x1, y1 + r1);
        ctx.lineTo(x0, y0 + r0);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'snowman': {
      // Festive winter snowman with carrot nose, scarf, and top hat
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.arc(0, -0.42, 0.44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -1.04, 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -1.5, 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Scarf
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-0.26, -1.32, 0.52, 0.12);
      ctx.fillRect(0.14, -1.24, 0.1, 0.36);
      // Carrot nose
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(0, -1.5);
      ctx.lineTo(0.28, -1.46);
      ctx.lineTo(0, -1.42);
      ctx.closePath();
      ctx.fill();
      // Hat
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-0.28, -1.72, 0.56, 0.08);
      ctx.fillRect(-0.18, -2.06, 0.36, 0.36);
      break;
    }

    case 'pumpkinPatch': {
      // Autumn pumpkins clustered on the cliff edge
      const px = [-0.55, 0.02, 0.52];
      const pr = [0.28, 0.35, 0.24];
      px.forEach((off, i) => {
        ctx.fillStyle = '#ea580c';
        ctx.strokeStyle = '#9a3412';
        ctx.lineWidth = 0.04;
        ctx.beginPath();
        ctx.ellipse(off, -pr[i] * 0.85, pr[i], pr[i] * 0.82, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#3f6212';
        ctx.fillRect(off - 0.04, -pr[i] * 1.85, 0.08, 0.2);
      });
      break;
    }

    case 'tent':
    case 'campfire': {
      // Cozy mountain campsite with tent & flickering campfire
      ctx.fillStyle = lm.color ?? '#f59e0b';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-1.05, 0);
      ctx.lineTo(-0.2, -1.25);
      ctx.lineTo(0.65, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.moveTo(-0.42, 0);
      ctx.lineTo(-0.2, -0.78);
      ctx.lineTo(0.02, 0);
      ctx.closePath();
      ctx.fill();
      // Campfire
      const flicker = Math.sin(time * 9) * 0.06;
      ctx.fillStyle = '#78350f';
      ctx.fillRect(0.85, -0.1, 0.55, 0.1);
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(0.95, -0.08);
      ctx.lineTo(1.12, -0.58 + flicker);
      ctx.lineTo(1.3, -0.08);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(1.03, -0.08);
      ctx.lineTo(1.12, -0.38 - flicker * 0.5);
      ctx.lineTo(1.22, -0.08);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'observatory': {
      // Alpine astronomical dome
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.05;
      ctx.fillRect(-1.0, -1.35, 2.0, 1.35);
      ctx.strokeRect(-1.0, -1.35, 2.0, 1.35);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, -1.35, 0.98, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Telescope slit & barrel
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-0.18, -2.3, 0.36, 0.95);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 0.14;
      ctx.beginPath();
      ctx.moveTo(0, -1.65);
      ctx.lineTo(0.55, -2.65);
      ctx.stroke();
      break;
    }

    case 'radar': {
      // Sweeping mountain weather radar dish
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.moveTo(-0.55, 0);
      ctx.lineTo(0, -2.0);
      ctx.lineTo(0.55, 0);
      ctx.moveTo(-0.32, -0.85);
      ctx.lineTo(0.32, -0.85);
      ctx.stroke();
      ctx.save();
      ctx.translate(0, -2.15);
      ctx.rotate(-0.45 + Math.sin(time * 0.9) * 0.25);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 0.18;
      ctx.beginPath();
      ctx.arc(0, 0, 0.68, Math.PI * 0.65, Math.PI * 1.35);
      ctx.stroke();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-0.68, 0);
      ctx.lineTo(-1.12, 0);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'silo': {
      // Tall agricultural grain silo
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.05;
      ctx.fillRect(-0.7, -2.6, 1.4, 2.6);
      ctx.strokeRect(-0.7, -2.6, 1.4, 2.6);
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(0, -2.6, 0.7, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#64748b';
      for (let sy = -0.6; sy > -2.5; sy -= 0.6) {
        ctx.beginPath();
        ctx.moveTo(-0.7, sy);
        ctx.lineTo(0.7, sy);
        ctx.stroke();
      }
      break;
    }

    case 'signalTower': {
      // Alpine steel radio/signal lattice mast with blinking red beacon
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      ctx.moveTo(-0.55, 0);
      ctx.lineTo(-0.12, -3.7);
      ctx.moveTo(0.55, 0);
      ctx.lineTo(0.12, -3.7);
      for (let ly = 0; ly > -3.4; ly -= 0.7) {
        const w0 = 0.55 * (1 - Math.abs(ly) / 4.2);
        ctx.moveTo(-w0, ly);
        ctx.lineTo(w0, ly - 0.5);
        ctx.moveTo(w0, ly);
        ctx.lineTo(-w0, ly - 0.5);
      }
      ctx.stroke();
      const blink = Math.sin(time * 4.5) > 0;
      ctx.fillStyle = blink ? '#ef4444' : '#7f1d1d';
      ctx.beginPath();
      ctx.arc(0, -3.78, 0.14, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'skiLift': {
      // Winter gondola pylon + swaying red ski cabin
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -3.2);
      ctx.moveTo(-0.9, -3.15);
      ctx.lineTo(0.9, -3.15);
      ctx.stroke();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.moveTo(-2.5, -2.55);
      ctx.lineTo(2.5, -3.65);
      ctx.stroke();
      const gx = Math.sin(time * 0.55) * 1.4;
      const gy = -3.1 - gx * 0.22;
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.roundRect(gx - 0.36, gy + 0.18, 0.72, 0.56, 0.1);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(gx - 0.26, gy + 0.26, 0.52, 0.24);
      break;
    }

    case 'iceberg': {
      // Sharp faceted glacier iceberg emerging from icy river
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-1.2, 0.15);
      ctx.lineTo(-0.65, -0.95);
      ctx.lineTo(0.15, -1.65);
      ctx.lineTo(0.85, -0.75);
      ctx.lineTo(1.25, 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Shaded facet
      ctx.fillStyle = '#7dd3fc';
      ctx.beginPath();
      ctx.moveTo(0.15, -1.65);
      ctx.lineTo(0.85, -0.75);
      ctx.lineTo(1.25, 0.15);
      ctx.lineTo(0.25, 0.15);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'rockArch': {
      // Majestic distant sandstone natural arch framing the canyon
      ctx.fillStyle =
        season === 'winter'
          ? '#64748b'
          : season === 'desert'
            ? '#c2410c'
            : season === 'jungle'
              ? '#2e5945'
              : '#b45309';
      ctx.globalAlpha = 0.36;
      ctx.beginPath();
      ctx.arc(0, 4.2, 6.2, Math.PI, 0);
      ctx.lineTo(4.0, 4.2);
      ctx.arc(0, 4.2, 4.0, 0, Math.PI, true);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'dam': {
      // Concrete arch dam wall spanning background canyon
      ctx.fillStyle = season === 'desert' ? '#a88468' : '#94a3b8';
      ctx.globalAlpha = 0.55;
      ctx.fillRect(-10, -2.5, 20, 7.5);
      ctx.fillStyle = season === 'jungle' ? 'rgba(110, 231, 183, 0.45)' : 'rgba(224, 242, 254, 0.5)';
      ctx.fillRect(-1.2, -2.1, 2.4, 7.1);
      break;
    }

    case 'scarecrow': {
      // Rustic autumn scarecrow
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -1.85);
      ctx.moveTo(-0.7, -1.35);
      ctx.lineTo(0.7, -1.35);
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-0.32, -1.45, 0.64, 0.62);
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, -1.78, 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.moveTo(-0.42, -1.96);
      ctx.lineTo(0, -2.35);
      ctx.lineTo(0.42, -1.96);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'pyramid': {
      // Monumental stepped sandstone pyramid with golden apex capstone
      ctx.fillStyle = '#e6b873';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-1.85, 0);
      ctx.lineTo(0, -2.85);
      ctx.lineTo(1.85, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Shaded right facet
      ctx.fillStyle = '#b47436';
      ctx.beginPath();
      ctx.moveTo(0, -2.85);
      ctx.lineTo(1.85, 0);
      ctx.lineTo(0.28, 0);
      ctx.closePath();
      ctx.fill();
      // Golden capstone
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(-0.24, -2.48);
      ctx.lineTo(0, -2.85);
      ctx.lineTo(0.24, -2.48);
      ctx.closePath();
      ctx.fill();
      // Entrance portal
      ctx.fillStyle = '#451a03';
      ctx.fillRect(-0.22, -0.56, 0.44, 0.56);
      break;
    }

    case 'cactus': {
      // Sculpted desert Saguaro cactus with ribbed stems & blossom
      ctx.fillStyle = '#2e7d32';
      ctx.strokeStyle = '#1b5e20';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.roundRect(-0.24, -2.45, 0.48, 2.45, [0.24, 0.24, 0, 0]);
      ctx.fill();
      ctx.stroke();
      // Left arm
      ctx.beginPath();
      ctx.roundRect(-0.88, -1.78, 0.34, 0.72, [0.17, 0.17, 0.1, 0.1]);
      ctx.roundRect(-0.88, -1.28, 0.68, 0.3, 0.12);
      ctx.fill();
      ctx.stroke();
      // Right arm
      ctx.beginPath();
      ctx.roundRect(0.54, -2.05, 0.34, 0.86, [0.17, 0.17, 0.1, 0.1]);
      ctx.roundRect(0.2, -1.42, 0.68, 0.3, 0.12);
      ctx.fill();
      ctx.stroke();
      // Blossom crown
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(0, -2.54, 0.13, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'oasis': {
      // Turquoise desert oasis pool & leaning date palm
      ctx.fillStyle = '#2dd4bf';
      ctx.strokeStyle = '#0d9488';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.ellipse(0.15, -0.04, 1.35, 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Curved date palm trunk
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.2;
      ctx.beginPath();
      ctx.moveTo(-0.7, 0);
      ctx.quadraticCurveTo(-0.95, -1.25, -0.42, -2.45);
      ctx.stroke();
      // Swaying palm fronds
      const pSway = Math.sin(time * 1.4) * 0.07;
      ctx.fillStyle = '#16a34a';
      for (const ang of [-2.6, -2.0, -1.3, -0.5, 0.2]) {
        ctx.save();
        ctx.translate(-0.42, -2.45);
        ctx.rotate(ang + pSway);
        ctx.beginPath();
        ctx.ellipse(0.62, 0, 0.68, 0.16, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    case 'mesa': {
      // Stratified red-ochre desert mesa butte
      ctx.fillStyle = '#c2410c';
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-1.75, 0);
      ctx.lineTo(-1.25, -1.15);
      ctx.lineTo(-0.85, -1.25);
      ctx.lineTo(-0.68, -2.35);
      ctx.lineTo(0.68, -2.35);
      ctx.lineTo(0.95, -1.25);
      ctx.lineTo(1.35, -1.1);
      ctx.lineTo(1.75, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fdba74';
      ctx.fillRect(-0.78, -1.65, 1.56, 0.22);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(-1.12, -0.82, 2.24, 0.24);
      break;
    }

    case 'solarTower': {
      // Desert solar thermal receiver tower with glowing amber core & heliostat mirrors
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-0.36, 0);
      ctx.lineTo(-0.22, -2.6);
      ctx.lineTo(0.22, -2.6);
      ctx.lineTo(0.36, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      const pulse = 0.72 + Math.sin(time * 3.2) * 0.2;
      ctx.fillStyle = `rgba(251, 191, 36, ${pulse})`;
      ctx.beginPath();
      ctx.arc(0, -2.8, 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-0.2, -2.95, 0.4, 0.35);
      // Angled heliostat mirrors
      ctx.fillStyle = '#38bdf8';
      for (const mx of [-1.25, -0.85, 0.85, 1.25]) {
        ctx.save();
        ctx.translate(mx, -0.18);
        ctx.rotate(mx < 0 ? -0.32 : 0.32);
        ctx.fillRect(-0.2, -0.06, 0.4, 0.1);
        ctx.restore();
      }
      break;
    }

    case 'temple': {
      // Moss-draped stepped jungle Maya/Aztec ziggurat temple
      ctx.fillStyle = '#64746b';
      ctx.strokeStyle = '#2d3f35';
      ctx.lineWidth = 0.05;
      const tiers = [
        { w: 2.6, y: -0.65, h: 0.65 },
        { w: 1.95, y: -1.3, h: 0.65 },
        { w: 1.35, y: -1.95, h: 0.65 },
        { w: 0.88, y: -2.6, h: 0.65 },
      ];
      tiers.forEach((t) => {
        ctx.fillStyle = '#64746b';
        ctx.fillRect(-t.w * 0.5, t.y, t.w, t.h);
        ctx.strokeRect(-t.w * 0.5, t.y, t.w, t.h);
        // Moss rim
        ctx.fillStyle = '#10b981';
        ctx.fillRect(-t.w * 0.5, t.y, t.w, 0.12);
      });
      // Sanctuary doorway & hanging vines
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(-0.22, -2.42, 0.44, 0.47);
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 0.06;
      for (const vx of [-0.75, 0.55]) {
        ctx.beginPath();
        ctx.moveTo(vx, -1.9);
        ctx.quadraticCurveTo(vx + Math.sin(time * 1.8 + vx) * 0.1, -1.2, vx + 0.04, -0.45);
        ctx.stroke();
      }
      break;
    }

    case 'totem': {
      // Carved colorful jungle wooden totem pole
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 0.05;
      ctx.fillRect(-0.32, -2.85, 0.64, 2.85);
      ctx.strokeRect(-0.32, -2.85, 0.64, 2.85);
      // Carved mask bands
      const maskCols = ['#ef4444', '#facc15', '#10b981'];
      maskCols.forEach((col, mi) => {
        const my = -0.65 - mi * 0.85;
        ctx.fillStyle = col;
        ctx.fillRect(-0.34, my - 0.3, 0.68, 0.38);
        ctx.fillStyle = '#fef3c7';
        ctx.beginPath();
        ctx.arc(-0.14, my - 0.12, 0.07, 0, Math.PI * 2);
        ctx.arc(0.14, my - 0.12, 0.07, 0, Math.PI * 2);
        ctx.fill();
      });
      // Wing/crest arms
      ctx.fillStyle = '#0d9488';
      ctx.beginPath();
      ctx.moveTo(-0.32, -2.55);
      ctx.lineTo(-0.95, -2.82);
      ctx.lineTo(-0.32, -2.25);
      ctx.moveTo(0.32, -2.55);
      ctx.lineTo(0.95, -2.82);
      ctx.lineTo(0.32, -2.25);
      ctx.fill();
      break;
    }

    case 'stiltHut': {
      // Rainforest wooden stilt hut with palm-thatch roof & lantern
      ctx.strokeStyle = '#5c3a21';
      ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.moveTo(-0.75, 0);
      ctx.lineTo(-0.75, -0.8);
      ctx.moveTo(0.75, 0);
      ctx.lineTo(0.75, -0.8);
      ctx.stroke();
      ctx.fillStyle = '#92400e';
      ctx.fillRect(-0.95, -1.75, 1.9, 0.95);
      // Thatch gable roof
      ctx.fillStyle = '#a16207';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-1.25, -1.7);
      ctx.lineTo(0, -2.7);
      ctx.lineTo(1.25, -1.7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Warm expedition lantern window
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-0.28, -1.45, 0.56, 0.44);
      break;
    }

    case 'palmGrove': {
      // Lush cluster of jungle palms & giant fern fronds
      const swayP = Math.sin(time * 1.3) * 0.06;
      const trunks = [
        { bx: -0.5, tx: -0.85, ty: -2.5 },
        { bx: 0.4, tx: 0.72, ty: -2.25 },
      ];
      trunks.forEach((tr) => {
        ctx.strokeStyle = '#6b4226';
        ctx.lineWidth = 0.18;
        ctx.beginPath();
        ctx.moveTo(tr.bx, 0);
        ctx.quadraticCurveTo((tr.bx + tr.tx) * 0.5, tr.ty * 0.55, tr.tx, tr.ty);
        ctx.stroke();
        ctx.fillStyle = '#059669';
        for (const a of [-2.5, -1.7, -0.9, -0.2, 0.4]) {
          ctx.save();
          ctx.translate(tr.tx, tr.ty);
          ctx.rotate(a + swayP);
          ctx.beginPath();
          ctx.ellipse(0.55, 0, 0.62, 0.15, 0.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      });
      // Base ferns
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(0, -0.1, 0.55, Math.PI, 0);
      ctx.fill();
      break;
    }

    case 'vineArch': {
      // Living jungle archway draped in swinging vines & orchids
      ctx.strokeStyle = '#3f6212';
      ctx.lineWidth = 0.16;
      ctx.beginPath();
      ctx.arc(0, 0, 1.55, Math.PI, 0);
      ctx.stroke();
      ctx.strokeStyle = '#16a34a';
      ctx.lineWidth = 0.055;
      for (let i = -2; i <= 2; i++) {
        const vx = i * 0.48;
        const vyTop = -Math.sqrt(Math.max(0.2, 1.55 * 1.55 - vx * vx));
        const swayV = Math.sin(time * 1.6 + i) * 0.09;
        ctx.beginPath();
        ctx.moveTo(vx, vyTop);
        ctx.quadraticCurveTo(vx + swayV, vyTop + 0.45, vx + swayV * 1.4, vyTop + 0.92);
        ctx.stroke();
      }
      const orchidCols = ['#f472b6', '#fbbf24', '#c084fc'];
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI + (i / 8) * Math.PI;
        ctx.fillStyle = orchidCols[i % orchidCols.length];
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 1.55, Math.sin(a) * 1.55, 0.13, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }

  ctx.restore();
}

export function drawClearanceZone(
  ctx: CanvasRenderingContext2D,
  zone: ClearanceZone,
  time: number,
  zoom: number
): void {
  ctx.save();
  const halfW = zone.width * 0.5;
  const topY = zone.y - zone.height;

  // Translucent hatched corridor silhouette
  ctx.fillStyle =
    zone.kind === 'balloon'
      ? 'rgba(245, 158, 11, 0.10)'
      : 'rgba(14, 165, 233, 0.11)';
  ctx.strokeStyle =
    zone.kind === 'balloon'
      ? 'rgba(217, 119, 6, 0.65)'
      : 'rgba(2, 132, 199, 0.68)';
  ctx.lineWidth = Math.max(0.04, 1.5 / zoom);
  ctx.setLineDash([0.24, 0.18]);
  ctx.fillRect(zone.x - halfW, topY, zone.width, zone.height);
  ctx.strokeRect(zone.x - halfW, topY, zone.width, zone.height);
  ctx.setLineDash([]);

  // Animated vessel gliding through the passage
  const glide = Math.sin(time * 0.55) * Math.min(2.2, halfW * 0.65);
  ctx.translate(zone.x + glide, zone.y);

  if (zone.kind === 'ship') {
    // Large industrial cargo container ship
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(-2.1, -0.35);
    ctx.lineTo(2.15, -0.35);
    ctx.lineTo(1.75, 0.16);
    ctx.lineTo(-1.85, 0.16);
    ctx.closePath();
    ctx.fill();
    // Containers
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-1.55, -0.82, 0.9, 0.47);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-0.55, -0.82, 0.9, 0.47);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-1.1, -1.25, 0.9, 0.43);
    // Bridge tower
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0.8, -1.55, 0.72, 1.2);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0.95, -1.4, 0.42, 0.25);
  } else if (zone.kind === 'ferry') {
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(-1.6, -0.3);
    ctx.lineTo(1.6, -0.3);
    ctx.lineTo(1.25, 0.15);
    ctx.lineTo(-1.25, 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-1.2, -0.78, 2.4, 0.48);
    ctx.fillStyle = '#e0f2fe';
    for (let wx = -0.9; wx <= 0.7; wx += 0.45) {
      ctx.fillRect(wx, -0.66, 0.26, 0.22);
    }
  } else if (zone.kind === 'balloon') {
    const bob = Math.sin(time * 1.4) * 0.18;
    ctx.translate(0, -zone.height * 0.55 + bob);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(0, 0, 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-0.14, 0.72, 0.28, 0.22);
  } else {
    // Classic river sailboat
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(-0.95, -0.22);
    ctx.lineTo(0.95, -0.22);
    ctx.lineTo(0.65, 0.12);
    ctx.lineTo(-0.7, 0.12);
    ctx.closePath();
    ctx.fill();
    // Mast & sails
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(0, -0.22);
    ctx.lineTo(0, -1.78);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0.04, -1.72);
    ctx.lineTo(0.82, -0.35);
    ctx.lineTo(0.04, -0.35);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(-0.04, -1.45);
    ctx.lineTo(-0.62, -0.35);
    ctx.lineTo(-0.04, -0.35);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export function drawWindStreaks(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  wind: WindConfig,
  time: number
): void {
  const dir = wind.force >= 0 ? 1 : -1;
  const speed = 260 + Math.abs(wind.force) * 85;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  const count = 18;
  for (let i = 0; i < count; i++) {
    const rawX = (i * 197 + dir * time * speed) % (w + 220);
    const x = rawX < 0 ? rawX + w + 220 : rawX;
    const drawX = x - 110;
    const y = 75 + ((i * 89) % (h * 0.65));
    const len = 36 + (i % 4) * 18;
    ctx.beginPath();
    ctx.moveTo(drawX, y);
    ctx.lineTo(drawX + dir * len, y + Math.sin(time * 2 + i) * 3);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawBonusStars(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  sim: SimState | null,
  time: number
): void {
  const levelStars = level.bonusStars ?? [];
  const stars = sim
    ? sim.bonusStars.map((s, idx) => ({ ...s, label: levelStars[idx]?.label }))
    : levelStars.map((s) => ({ ...s, collected: false }));
  if (stars.length === 0) return;

  const leftY = level.elevation?.leftY ?? 0;
  const rightY = level.elevation?.rightY ?? 0;
  const spanX = Math.max(1, level.bounds.maxX - level.bounds.minX);

  for (let i = 0; i < stars.length; i++) {
    const st = stars[i];
    if (st.collected) continue;
    const tRoad = Math.max(0, Math.min(1, (st.x - level.bounds.minX) / spanX));
    const roadY = leftY + (rightY - leftY) * tRoad;
    const isOffRoad = Math.abs(st.y - roadY) >= 1.15;
    const bob = Math.sin(time * 3.2 + i * 1.4) * 0.14;
    const pulse = 1 + Math.sin(time * 4.5 + i) * 0.08;

    ctx.save();
    ctx.translate(st.x, st.y + bob);

    // Subtle expanding radar ring for far-above or deep-canyon bonus stars
    if (isOffRoad) {
      const ringPhase = (time * 0.75 + i * 0.37) % 1;
      const ringR = 0.42 + ringPhase * 0.65;
      ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - ringPhase) * 0.52})`;
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.scale(pulse, pulse);

    // Glow halo
    const glow = ctx.createRadialGradient(0, 0, 0.05, 0, 0, isOffRoad ? 0.78 : 0.62);
    glow.addColorStop(0, isOffRoad ? 'rgba(253, 224, 71, 0.82)' : 'rgba(253, 224, 71, 0.65)');
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, isOffRoad ? 0.78 : 0.62, 0, Math.PI * 2);
    ctx.fill();

    // 5-point star polygon
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    for (let p = 0; p < 10; p++) {
      const r = p % 2 === 0 ? 0.36 : 0.16;
      const a = -Math.PI * 0.5 + (p * Math.PI) / 5;
      if (p === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Crisp compact elevation tag for creative off-path stars
    if (st.label && isOffRoad) {
      ctx.font = '700 0.28px "DM Sans", sans-serif';
      const labelW = ctx.measureText(st.label).width + 0.26;
      const tagY = st.y < roadY ? -0.68 : 0.68;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.74)';
      ctx.beginPath();
      ctx.roundRect(-labelW * 0.5, tagY - 0.18, labelW, 0.34, 0.12);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.label, 0, tagY);
    }

    ctx.restore();
  }
}

export function drawWaterDecor(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  time: number
): void {
  const decor = level.waterDecor;
  if (!decor || decor === 'none') return;
  const wy = level.waterLevel;

  ctx.save();
  if (decor === 'lilypads') {
    for (let i = -3; i <= 3; i++) {
      const lx = i * 2.1 + Math.sin(time * 0.7 + i * 1.3) * 0.25;
      const ly = wy + 0.08 + Math.cos(time * 1.1 + i) * 0.03;
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 0.38, 0.13, 0, 0.25, Math.PI * 2 - 0.1);
      ctx.lineTo(lx, ly);
      ctx.closePath();
      ctx.fill();
      if (Math.abs(i) % 2 === 1) {
        ctx.fillStyle = '#f472b6';
        ctx.beginPath();
        ctx.arc(lx + 0.08, ly - 0.09, 0.09, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (decor === 'buoys') {
    for (const bx of [-3.2, 3.2]) {
      const bob = Math.sin(time * 2.2 + bx) * 0.08;
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(bx - 0.2, wy + bob);
      ctx.lineTo(bx + 0.2, wy + bob);
      ctx.lineTo(bx + 0.12, wy - 0.58 + bob);
      ctx.lineTo(bx - 0.12, wy - 0.58 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx - 0.16, wy - 0.3 + bob, 0.32, 0.1);
      const blink = Math.sin(time * 5 + bx) > 0.2;
      ctx.fillStyle = blink ? '#fde047' : '#ca8a04';
      ctx.beginPath();
      ctx.arc(bx, wy - 0.65 + bob, 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (decor === 'rapids') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 0.08;
    for (let i = -4; i <= 4; i++) {
      const rx = ((i * 2.5 + time * 1.9 + 40) % 20) - 10;
      const ry = wy + 0.04 + Math.sin(time * 4 + i) * 0.06;
      ctx.beginPath();
      ctx.arc(rx, ry, 0.26, Math.PI, 0);
      ctx.stroke();
    }
  } else if (decor === 'mist') {
    for (let i = -3; i <= 3; i++) {
      const mx = i * 2.6 + Math.sin(time * 0.4 + i) * 0.7;
      ctx.fillStyle = 'rgba(241, 245, 249, 0.26)';
      ctx.beginPath();
      ctx.ellipse(mx, wy - 0.12, 1.9, 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

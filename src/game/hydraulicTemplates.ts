import {
  BlueprintData,
  HydraulicActuatorDef,
  MaterialType,
  MemberData,
  MovableDeckDef,
  NodeData,
  PivotDef,
} from './types';

export interface HydraulicBuildResult {
  anchors: NodeData[];
  solution: BlueprintData;
  hydraulics: HydraulicActuatorDef[];
  pivots: PivotDef[];
  movableDecks: MovableDeckDef[];
  pierPositions: Array<{ x: number; y: number; halfWidth: number }>;
  towerPositions: Array<{ x: number; topY: number; baseY: number; halfW: number }>;
  archLabel: string;
  mountTag: string;
  hint: string;
}

function makeIdFactory() {
  let n = 0;
  return (prefix: string) => `${prefix}_${++n}`;
}

/**
 * Helper to create a clean blueprint where node & member attributes (isPivot, guideX, extraMass, movable)
 * are strictly preserved.
 */
function addMember(
  members: MemberData[],
  nextId: (p: string) => string,
  a: string,
  b: string,
  material: MaterialType,
  opts?: { movable?: boolean; locked?: boolean }
) {
  if (a === b) return '';
  const dup = members.some((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a));
  if (dup) return '';
  const id = nextId('m');
  members.push({
    id,
    a,
    b,
    material,
    ...(opts?.movable ? { movable: true } : {}),
    ...(opts?.locked ? { locked: true } : {}),
  });
  return id;
}

/**
 * 1) VERTICAL LIFT BRIDGE (Hubbrücke)
 * Center span starts lowered (`liftDrop` meters below road) and is pushed straight up
 * along vertical steel guide towers by two synchronized hydraulic cylinders before vehicles cross!
 */
export function buildHydraulicLiftBridge(params: {
  halfSpan: number;
  liftHalfW: number; // e.g. 2 or 3 (deck is [-liftHalfW, +liftHalfW], 2m panels)
  liftDrop: number;  // e.g. 1.4 meters below y=0 at t=0
  cylinderMaxForce: number;
  liftDuration: number;
  heavy: boolean;
  startTime?: number;
  leftRockY?: number;
  rightRockY?: number;
}): HydraulicBuildResult {
  const {
    halfSpan,
    liftHalfW,
    liftDrop,
    cylinderMaxForce,
    liftDuration,
    heavy,
    startTime = 0.15,
    leftRockY = 2.5,
    rightRockY = 2.5,
  } = params;
  const nextId = makeIdFactory();
  const nodes: NodeData[] = [];
  const members: MemberData[] = [];
  const anchors: NodeData[] = [];
  const hydraulics: HydraulicActuatorDef[] = [];
  const pivots: PivotDef[] = [];
  const movableIds: string[] = [];
  const pierPositions: HydraulicBuildResult['pierPositions'] = [];
  const towerPositions: HydraulicBuildResult['towerPositions'] = [];

  const pierY = 3.2;
  const towerTopY = -4.2;
  const trussH = heavy ? 2.4 : 2.0;

  // Main fixed anchors
  const pushAnchor = (a: NodeData) => {
    anchors.push(a);
    nodes.push({ ...a });
    return a.id;
  };

  const aLeft = pushAnchor({ id: 'a_left', x: -halfSpan, y: 0, fixed: true, anchorKind: 'road' });
  const aLeftLow = pushAnchor({ id: 'a_left_low', x: -halfSpan, y: leftRockY, fixed: true, anchorKind: 'rock' });
  const aRight = pushAnchor({ id: 'a_right', x: halfSpan, y: 0, fixed: true, anchorKind: 'road' });
  const aRightLow = pushAnchor({ id: 'a_right_low', x: halfSpan, y: rightRockY, fixed: true, anchorKind: 'rock' });

  // Fixed approach piers directly underneath left & right ends of the lift span
  const aPierL = pushAnchor({ id: 'a_lift_pier_l', x: -liftHalfW, y: pierY, fixed: true, anchorKind: 'rock' });
  const aPierR = pushAnchor({ id: 'a_lift_pier_r', x: liftHalfW, y: pierY, fixed: true, anchorKind: 'rock' });
  pierPositions.push(
    { x: -liftHalfW, y: pierY, halfWidth: 0.65 },
    { x: liftHalfW, y: pierY, halfWidth: 0.65 }
  );
  // Subtle guide towers visually framing the vertical lift channel
  towerPositions.push(
    { x: -liftHalfW - 0.55, topY: towerTopY, baseY: pierY, halfW: 0.28 },
    { x: liftHalfW + 0.55, topY: towerTopY, baseY: pierY, halfW: 0.28 }
  );

  // Build fixed left approach truss from -halfSpan to -liftHalfW
  const addFixedApproach = (x0: number, x1: number, endAnchorId: string, lowAnchorId: string, pierAnchorId: string, isLeft: boolean) => {
    const segLen = Math.abs(x1 - x0);
    const steps = Math.max(1, Math.round(segLen / 2));
    const dx = (x1 - x0) / steps;
    const deckIds: string[] = [];
    const topIds: string[] = [];

    for (let i = 0; i <= steps; i++) {
      const x = x0 + i * dx;
      if (i === 0) {
        deckIds.push(endAnchorId);
      } else {
        const nid = nextId('nd');
        const fixed = Math.abs(Math.abs(x) - liftHalfW) < 0.05;
        nodes.push({ id: nid, x, y: 0, fixed, ...(fixed ? { anchorKind: 'road' as const } : {}) });
        if (fixed) anchors.push({ id: nid, x, y: 0, fixed: true, anchorKind: 'road' });
        deckIds.push(nid);
      }
      if (i > 0 && i < steps) {
        const tid = nextId('nt');
        nodes.push({ id: tid, x, y: -trussH, fixed: false });
        topIds.push(tid);
      } else {
        topIds.push('');
      }
    }

    const mat: MaterialType = heavy ? 'steel' : 'steel';
    for (let i = 0; i < steps; i++) {
      addMember(members, nextId, deckIds[i], deckIds[i + 1], 'road');
    }
    if (steps === 1) {
      const midTop = nextId('nt');
      nodes.push({ id: midTop, x: (x0 + x1) * 0.5, y: -trussH, fixed: false });
      addMember(members, nextId, deckIds[0], midTop, mat);
      addMember(members, nextId, deckIds[1], midTop, mat);
    } else {
      addMember(members, nextId, deckIds[0], topIds[1], mat);
      addMember(members, nextId, deckIds[steps], topIds[steps - 1], mat);
      for (let i = 1; i < steps - 1; i++) {
        addMember(members, nextId, topIds[i], topIds[i + 1], mat);
      }
      for (let i = 1; i < steps; i++) {
        addMember(members, nextId, deckIds[i], topIds[i], mat);
      }
      for (let i = 1; i < steps - 1; i++) {
        addMember(members, nextId, topIds[i], deckIds[i + 1], mat);
        addMember(members, nextId, deckIds[i], topIds[i + 1], mat);
      }
    }
    // Lower rock brace at cliff & vertical support down to lift pier
    addMember(members, nextId, lowAnchorId, deckIds[1], mat);
    addMember(members, nextId, pierAnchorId, deckIds[steps], mat);
    if (isLeft && steps >= 2) {
      addMember(members, nextId, pierAnchorId, deckIds[steps - 1], mat);
    } else if (!isLeft && steps >= 2) {
      addMember(members, nextId, pierAnchorId, deckIds[steps - 1], mat);
    }
  };

  addFixedApproach(-halfSpan, -liftHalfW, aLeft, aLeftLow, aPierL, true);
  addFixedApproach(halfSpan, liftHalfW, aRight, aRightLow, aPierR, false);

  // MOVABLE LIFT SPAN between -liftHalfW and +liftHalfW (starts lowered by liftDrop!)
  const liftPanels = Math.max(2, Math.round((liftHalfW * 2) / 2));
  const ldx = (liftHalfW * 2) / liftPanels;
  const liftDeckIds: string[] = [];
  const liftTopIds: string[] = [];

  for (let i = 0; i <= liftPanels; i++) {
    const x = -liftHalfW + i * ldx;
    const isEdge = i === 0 || i === liftPanels;
    const id = nextId('lift_d');
    // Outer edges ride cleanly inside vertical steel guide towers (guideX)!
    nodes.push({
      id,
      x,
      y: liftDrop,
      fixed: false,
      ...(isEdge ? { guideX: x } : {}),
    });
    liftDeckIds.push(id);
    if (isEdge) {
      pivots.push({ nodeId: id, kind: 'guide', label: 'Hubführung' });
    }

    const tid = nextId('lift_t');
    nodes.push({
      id: tid,
      x,
      y: liftDrop - 1.55,
      fixed: false,
      ...(isEdge ? { guideX: x } : {}),
    });
    liftTopIds.push(tid);
  }

  // Movable rigid steel truss deck (marked movable: true for visual highlight & deck tracking)
  for (let i = 0; i < liftPanels; i++) {
    const rId = addMember(members, nextId, liftDeckIds[i], liftDeckIds[i + 1], 'road', { movable: true });
    if (rId) movableIds.push(rId);
    const tId = addMember(members, nextId, liftTopIds[i], liftTopIds[i + 1], 'steel', { movable: true });
    if (tId) movableIds.push(tId);
    const d1 = addMember(members, nextId, liftDeckIds[i], liftTopIds[i + 1], 'steel', { movable: true });
    if (d1) movableIds.push(d1);
    const d2 = addMember(members, nextId, liftTopIds[i], liftDeckIds[i + 1], 'steel', { movable: true });
    if (d2) movableIds.push(d2);
  }
  for (let i = 0; i <= liftPanels; i++) {
    const vId = addMember(members, nextId, liftDeckIds[i], liftTopIds[i], 'steel', { movable: true });
    if (vId) movableIds.push(vId);
  }

  // Two synchronized vertical hydraulic lift cylinders pushing the deck straight from +liftDrop to 0.0!
  const startLen = pierY - liftDrop;
  const extendedLen = pierY; // pushes node y strictly to 0.0
  hydraulics.push(
    {
      id: 'hyd_lift_l',
      label: 'Hubzylinder Links',
      kind: 'lift',
      anchorId: aPierL,
      targetId: liftDeckIds[0],
      minLength: Math.max(0.6, startLen - 0.5),
      maxLength: extendedLen + 1.0,
      retractedLength: startLen,
      extendedLength: extendedLen,
      startTime,
      duration: liftDuration,
      maxForce: cylinderMaxForce,
      counterweightKg: 650,
    },
    {
      id: 'hyd_lift_r',
      label: 'Hubzylinder Rechts',
      kind: 'lift',
      anchorId: aPierR,
      targetId: liftDeckIds[liftPanels],
      minLength: Math.max(0.6, startLen - 0.5),
      maxLength: extendedLen + 1.0,
      retractedLength: startLen,
      extendedLength: extendedLen,
      startTime,
      duration: liftDuration,
      maxForce: cylinderMaxForce,
      counterweightKg: 650,
    }
  );

  return {
    anchors,
    solution: { nodes, members },
    hydraulics,
    pivots,
    movableDecks: [
      {
        id: 'deck_lift_center',
        memberIds: movableIds,
        kind: 'lift',
        label: 'Hubbrücke',
      },
    ],
    pierPositions,
    towerPositions,
    archLabel: 'Hubbrücke',
    mountTag: `Hub ${liftDrop.toFixed(1).replace('.', ',')} m`,
    hint: 'Die Hydraulikzylinder heben das mittlere Fahrbahnsegment vor der Überfahrt exakt auf Straßenniveau.',
  };
}

/**
 * 2) BASCULE DRAWBRIDGE (Klappbrücke)
 * One hinged leaf is pinned at a cliff trunnion (`isPivot: true`), starts tilted slightly open,
 * and is lowered smoothly into flush horizontal alignment by a cliff-anchored hydraulic cylinder!
 */
export function buildBasculeBridge(params: {
  halfSpan: number;
  leafLength: number; // e.g. 4m
  openAngleDeg: number; // e.g. 22° raised at t=0
  cylinderMaxForce: number;
  duration: number;
  heavy: boolean;
  side?: 'left' | 'right';
  oppRockY?: number;
}): HydraulicBuildResult {
  const {
    halfSpan,
    leafLength,
    openAngleDeg,
    cylinderMaxForce,
    duration,
    heavy,
    side = 'left',
    oppRockY = 2.5,
  } = params;
  const dir = side === 'left' ? 1 : -1;
  const nextId = makeIdFactory();
  const nodes: NodeData[] = [];
  const members: MemberData[] = [];
  const anchors: NodeData[] = [];
  const hydraulics: HydraulicActuatorDef[] = [];
  const pivots: PivotDef[] = [];
  const movableIds: string[] = [];
  const pierPositions: HydraulicBuildResult['pierPositions'] = [];
  const towerPositions: HydraulicBuildResult['towerPositions'] = [];

  const pushAnchor = (a: NodeData) => {
    anchors.push(a);
    nodes.push({ ...a });
    return a.id;
  };

  const pivotX = side === 'left' ? -halfSpan : halfSpan;
  const oppX = -pivotX;
  const landingX = pivotX + dir * leafLength;
  const cylAnchorY = 2.6;
  const pierY = 2.6;
  const trussH = heavy ? 2.4 : 2.0;

  const aPivot = pushAnchor({
    id: 'a_bascule_pivot',
    x: pivotX,
    y: 0,
    fixed: true,
    anchorKind: 'road',
    isPivot: true,
  });
  pivots.push({ nodeId: aPivot, kind: 'trunnion', label: 'Klapp-Drehpunkt' });

  const aCyl = pushAnchor({
    id: 'a_bascule_cyl',
    x: pivotX,
    y: cylAnchorY,
    fixed: true,
    anchorKind: 'rock',
  });
  const aOpp = pushAnchor({ id: 'a_opp_road', x: oppX, y: 0, fixed: true, anchorKind: 'road' });
  const aOppLow = pushAnchor({ id: 'a_opp_low', x: oppX, y: oppRockY, fixed: true, anchorKind: 'rock' });
  const aLandPier = pushAnchor({ id: 'a_land_pier', x: landingX, y: pierY, fixed: true, anchorKind: 'rock' });
  pierPositions.push({ x: landingX, y: pierY, halfWidth: 0.65 });

  // Fixed approach span on the opposite side up to landingX
  const fixedLen = Math.abs(oppX - landingX);
  const steps = Math.max(2, Math.round(fixedLen / 2));
  const fdx = (oppX - landingX) / steps;
  const fDeck: string[] = [];
  const fTop: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = landingX + i * fdx;
    if (i === steps) {
      fDeck.push(aOpp);
    } else {
      const nid = nextId('fd');
      const isLanding = i === 0;
      nodes.push({ id: nid, x, y: 0, fixed: isLanding, ...(isLanding ? { anchorKind: 'road' as const } : {}) });
      if (isLanding) anchors.push({ id: nid, x, y: 0, fixed: true, anchorKind: 'road' });
      fDeck.push(nid);
    }
    if (i > 0 && i < steps) {
      const tid = nextId('ft');
      nodes.push({ id: tid, x, y: -trussH, fixed: false });
      fTop.push(tid);
    } else {
      fTop.push('');
    }
  }
  for (let i = 0; i < steps; i++) addMember(members, nextId, fDeck[i], fDeck[i + 1], 'road');
  addMember(members, nextId, fDeck[0], fTop[1], 'steel');
  addMember(members, nextId, fDeck[steps], fTop[steps - 1], 'steel');
  for (let i = 1; i < steps - 1; i++) {
    addMember(members, nextId, fTop[i], fTop[i + 1], 'steel');
    addMember(members, nextId, fTop[i], fDeck[i + 1], 'steel');
    addMember(members, nextId, fDeck[i], fTop[i + 1], 'steel');
  }
  for (let i = 1; i < steps; i++) addMember(members, nextId, fDeck[i], fTop[i], 'steel');
  addMember(members, nextId, aOppLow, fDeck[steps - 1], 'steel');
  addMember(members, nextId, aLandPier, fDeck[0], 'steel');
  addMember(members, nextId, aLandPier, fDeck[1], 'steel');
  if (fixedLen >= 10) {
    const midIdx = Math.floor(steps / 2);
    const midX = landingX + midIdx * fdx;
    const aMidPier = pushAnchor({ id: 'a_bascule_mid_pier', x: midX, y: pierY, fixed: true, anchorKind: 'rock' });
    pierPositions.push({ x: midX, y: pierY, halfWidth: 0.65 });
    addMember(members, nextId, aMidPier, fDeck[midIdx], 'steel');
    if (midIdx > 0) addMember(members, nextId, aMidPier, fDeck[midIdx - 1], 'steel');
    if (midIdx < steps) addMember(members, nextId, aMidPier, fDeck[midIdx + 1], 'steel');
  }

  // MOVABLE BASCULE LEAF: 2-panel rigid steel truss rotated up by `openAngleDeg` around aPivot!
  const theta = (openAngleDeg * Math.PI) / 180;
  const rot = (lx: number, ly: number) => {
    // Rotate upward (negative y) by theta
    const cos = Math.cos(-theta);
    const sin = Math.sin(-theta);
    const rx = lx * cos - ly * sin;
    const ry = lx * sin + ly * cos;
    return { x: pivotX + dir * rx, y: ry };
  };

  const halfL = leafLength * 0.5;
  const leafH = heavy ? 2.1 : 1.9;
  const pMid = rot(halfL, 0);
  const pTip = rot(leafLength, 0);
  const pMidTop = rot(halfL, -leafH);
  const pTipTop = rot(leafLength, -leafH * 0.85);
  const pTipBot = rot(halfL, leafH * 0.65);

  const lMid = nextId('bl_mid');
  const lTip = nextId('bl_tip');
  const lTop = nextId('bl_top');
  const lTipTop = nextId('bl_tiptop');
  const lBot = nextId('bl_bot');
  nodes.push(
    { id: lMid, x: pMid.x, y: pMid.y, fixed: false },
    { id: lTip, x: pTip.x, y: pTip.y, fixed: false },
    { id: lTop, x: pMidTop.x, y: pMidTop.y, fixed: false },
    { id: lTipTop, x: pTipTop.x, y: pTipTop.y, fixed: false },
    { id: lBot, x: pTipBot.x, y: pTipBot.y, fixed: false }
  );

  // Leaf truss members (double-chord + lower keel transfers heavy traffic moment into steel, not road)
  for (const m of [
    [aPivot, lMid, 'road'] as const,
    [lMid, lTip, 'road'] as const,
    [aPivot, lTop, 'steel'] as const,
    [lMid, lTop, 'steel'] as const,
    [lTip, lTop, 'steel'] as const,
    [lTop, lTipTop, 'steel'] as const,
    [lTip, lTipTop, 'steel'] as const,
    [aPivot, lBot, 'steel'] as const,
    [lMid, lBot, 'steel'] as const,
    [lTip, lBot, 'steel'] as const,
  ]) {
    const id = addMember(members, nextId, m[0], m[1], m[2], { movable: true });
    if (id) movableIds.push(id);
  }

  // Exact hydraulic cylinder lengths: attach from landing pier up to leaf tip (front-supported bascule!)
  // This cuts road-deck bending tension drastically so heavy Chapter 9 truck convoys cross safely.
  const startLen = Math.hypot(pTip.x - landingX, pTip.y - pierY);
  const closedLen = pierY;

  hydraulics.push({
    id: 'hyd_bascule_main',
    label: 'Klappzylinder',
    kind: 'bascule',
    anchorId: aLandPier,
    targetId: lTip,
    minLength: Math.max(0.8, closedLen - 0.6),
    maxLength: startLen + 1.2,
    retractedLength: startLen,
    extendedLength: closedLen,
    startTime: 0.15,
    duration,
    maxForce: cylinderMaxForce,
    counterweightKg: 900,
  });

  return {
    anchors,
    solution: { nodes, members },
    hydraulics,
    pivots,
    movableDecks: [
      {
        id: 'deck_bascule',
        memberIds: movableIds,
        pivotNodeId: aPivot,
        kind: 'bascule',
        label: 'Klappflügel',
      },
    ],
    pierPositions,
    towerPositions,
    archLabel: 'Klappbrücke',
    mountTag: `Klappe ${openAngleDeg}°`,
    hint: 'Die Klappbrücke senkt sich hydraulisch um den Drehpunkt auf die feste Gegenfahrbahn.',
  };
}

/**
 * 3) DOUBLE-LEAF BASCULE / LIFT BRIDGE (Doppelklappbrücke / Doppelhubbrücke)
 * Two independent hydraulic leaves hinge from both cliff abutments and close smoothly
 * to meet exactly in the middle of the waterway!
 */
export function buildDoubleLiftBridge(params: {
  halfSpan: number;
  openAngleDeg: number;
  cylinderMaxForce: number;
  duration: number;
}): HydraulicBuildResult {
  const { halfSpan, openAngleDeg, cylinderMaxForce, duration } = params;
  const leafSpan = Math.min(4.0, Math.max(3.0, Math.floor(halfSpan * 0.5) * 2));
  const nextId = makeIdFactory();
  const nodes: NodeData[] = [];
  const members: MemberData[] = [];
  const anchors: NodeData[] = [];
  const hydraulics: HydraulicActuatorDef[] = [];
  const pivots: PivotDef[] = [];
  const pierPositions: HydraulicBuildResult['pierPositions'] = [];
  const movableDecks: MovableDeckDef[] = [];

  const pushAnchor = (a: NodeData) => {
    anchors.push(a);
    nodes.push({ ...a });
    return a.id;
  };

  const cylY = 2.6;
  const aLeft = pushAnchor({ id: 'a_left', x: -halfSpan, y: 0, fixed: true, anchorKind: 'road' });
  const aLeftLow = pushAnchor({ id: 'a_left_low', x: -halfSpan, y: cylY, fixed: true, anchorKind: 'rock' });
  const aRight = pushAnchor({ id: 'a_right', x: halfSpan, y: 0, fixed: true, anchorKind: 'road' });
  const aRightLow = pushAnchor({ id: 'a_right_low', x: halfSpan, y: cylY, fixed: true, anchorKind: 'rock' });

  // Two piers at -leafSpan and +leafSpan act as hinges if halfSpan > leafSpan, or direct shore hinges!
  let leftPivotId = aLeft;
  let rightPivotId = aRight;
  let leftPivotX = -halfSpan;
  let rightPivotX = halfSpan;
  let leftCylId = aLeftLow;
  let rightCylId = aRightLow;

  const remSide = halfSpan - leafSpan;
  if (remSide >= 2) {
    leftPivotX = -leafSpan;
    rightPivotX = leafSpan;
    leftPivotId = pushAnchor({ id: 'a_dl_pl', x: leftPivotX, y: 0, fixed: true, anchorKind: 'road', isPivot: true });
    rightPivotId = pushAnchor({ id: 'a_dl_pr', x: rightPivotX, y: 0, fixed: true, anchorKind: 'road', isPivot: true });
    leftCylId = pushAnchor({ id: 'a_dl_cl', x: leftPivotX, y: cylY, fixed: true, anchorKind: 'rock' });
    rightCylId = pushAnchor({ id: 'a_dl_cr', x: rightPivotX, y: cylY, fixed: true, anchorKind: 'rock' });
    pierPositions.push(
      { x: leftPivotX, y: cylY, halfWidth: 0.65 },
      { x: rightPivotX, y: cylY, halfWidth: 0.65 }
    );
    // Fixed approach spans
    const addShoreSpan = (sx0: number, sx1: number, id0: string, id1: string, lowId: string, pierId: string) => {
      const steps = Math.max(1, Math.round(Math.abs(sx1 - sx0) / 2));
      const dx = (sx1 - sx0) / steps;
      const dIds: string[] = [];
      for (let i = 0; i <= steps; i++) {
        if (i === 0) dIds.push(id0);
        else if (i === steps) dIds.push(id1);
        else {
          const id = nextId('shd');
          nodes.push({ id, x: sx0 + i * dx, y: 0, fixed: false });
          dIds.push(id);
        }
      }
      const topIds: string[] = [];
      for (let i = 0; i < steps; i++) {
        addMember(members, nextId, dIds[i], dIds[i + 1], 'road');
        const midTop = nextId('sht');
        nodes.push({ id: midTop, x: sx0 + (i + 0.5) * dx, y: -1.8, fixed: false });
        addMember(members, nextId, dIds[i], midTop, 'steel');
        addMember(members, nextId, dIds[i + 1], midTop, 'steel');
        topIds.push(midTop);
      }
      for (let i = 0; i < topIds.length - 1; i++) {
        addMember(members, nextId, topIds[i], topIds[i + 1], 'steel');
      }
      addMember(members, nextId, lowId, dIds[Math.min(1, steps)], 'steel');
      addMember(members, nextId, pierId, dIds[steps], 'steel');
    };
    addShoreSpan(-halfSpan, leftPivotX, aLeft, leftPivotId, aLeftLow, leftCylId);
    addShoreSpan(halfSpan, rightPivotX, aRight, rightPivotId, aRightLow, rightCylId);
  } else {
    anchors[0].isPivot = true;
    anchors[2].isPivot = true;
    nodes[0].isPivot = true;
    nodes[2].isPivot = true;
  }

  pivots.push(
    { nodeId: leftPivotId, kind: 'trunnion', label: 'Linker Drehpunkt' },
    { nodeId: rightPivotId, kind: 'trunnion', label: 'Rechter Drehpunkt' }
  );

  // Build each leaf rotated up by openAngleDeg
  const actualLeafLen = Math.abs(leftPivotX);
  const theta = (openAngleDeg * Math.PI) / 180;

  const buildLeaf = (pivotId: string, pivotX: number, cylId: string, dir: 1 | -1, label: string) => {
    const mIds: string[] = [];
    const rot = (lx: number, ly: number) => {
      const c = Math.cos(-theta);
      const s = Math.sin(-theta);
      return { x: pivotX + dir * (lx * c - ly * s), y: lx * s + ly * c };
    };
    const halfL = actualLeafLen * 0.5;
    const pm = rot(halfL, 0);
    const pt = rot(actualLeafLen, 0);
    const ph = rot(halfL, -1.6);

    const midId = nextId('dl_m');
    const tipId = nextId('dl_tip');
    const topId = nextId('dl_top');
    nodes.push(
      { id: midId, x: pm.x, y: pm.y, fixed: false },
      { id: tipId, x: pt.x, y: pt.y, fixed: false },
      { id: topId, x: ph.x, y: ph.y, fixed: false }
    );
    for (const [a, b, mat] of [
      [pivotId, midId, 'road'] as const,
      [midId, tipId, 'road'] as const,
      [pivotId, topId, 'steel'] as const,
      [midId, topId, 'steel'] as const,
      [tipId, topId, 'steel'] as const,
    ]) {
      const id = addMember(members, nextId, a, b, mat, { movable: true });
      if (id) mIds.push(id);
    }

    const startLen = Math.hypot(pm.x - pivotX, pm.y - cylY);
    const closedLen = Math.hypot(halfL, cylY);
    hydraulics.push({
      id: dir === 1 ? 'hyd_dl_left' : 'hyd_dl_right',
      label,
      kind: 'doubleLift',
      anchorId: cylId,
      targetId: midId,
      minLength: Math.max(0.8, closedLen - 0.6),
      maxLength: startLen + 1.2,
      retractedLength: startLen,
      extendedLength: closedLen,
      startTime: 0.15,
      duration,
      maxForce: cylinderMaxForce,
      counterweightKg: 800,
    });
    movableDecks.push({
      id: dir === 1 ? 'deck_dl_left' : 'deck_dl_right',
      memberIds: mIds,
      pivotNodeId: pivotId,
      kind: 'bascule',
      label,
    });
  };

  buildLeaf(leftPivotId, leftPivotX, leftCylId, 1, 'Flügel Links');
  buildLeaf(rightPivotId, rightPivotX, rightCylId, -1, 'Flügel Rechts');

  return {
    anchors,
    solution: { nodes, members },
    hydraulics,
    pivots,
    movableDecks,
    pierPositions,
    towerPositions: [],
    archLabel: 'Doppelhubbrücke',
    mountTag: `2× Klappe ${openAngleDeg}°`,
    hint: 'Zwei synchronisierte Hydraulikzylinder schließen beide Brückenflügel exakt in der Mitte.',
  };
}

/**
 * 4) SWING / BALANCED PIVOT BRIDGE (Drehbrücke / Wippbrücke)
 * A central island trunnion balances a movable truss span with a counterweight on the far side
 * and a hydraulic actuator leveling it into road alignment!
 */
export function buildSwingBridge(params: {
  halfSpan: number;
  tiltDeg: number;
  cylinderMaxForce: number;
  duration: number;
}): HydraulicBuildResult {
  const { halfSpan, tiltDeg, cylinderMaxForce, duration } = params;
  const armLen = Math.min(4.0, Math.max(3.0, Math.floor(halfSpan * 0.5) * 2));
  const nextId = makeIdFactory();
  const nodes: NodeData[] = [];
  const members: MemberData[] = [];
  const anchors: NodeData[] = [];
  const hydraulics: HydraulicActuatorDef[] = [];
  const pivots: PivotDef[] = [];
  const pierPositions: HydraulicBuildResult['pierPositions'] = [];
  const movableIds: string[] = [];

  const pushAnchor = (a: NodeData) => {
    anchors.push(a);
    nodes.push({ ...a });
    return a.id;
  };

  const pierY = 2.6;
  const aLeft = pushAnchor({ id: 'a_left', x: -halfSpan, y: 0, fixed: true, anchorKind: 'road' });
  const aRight = pushAnchor({ id: 'a_right', x: halfSpan, y: 0, fixed: true, anchorKind: 'road' });
  const aLeftLow = pushAnchor({ id: 'a_left_low', x: -halfSpan, y: pierY, fixed: true, anchorKind: 'rock' });
  const aRightLow = pushAnchor({ id: 'a_right_low', x: halfSpan, y: pierY, fixed: true, anchorKind: 'rock' });
  const aCenter = pushAnchor({
    id: 'a_swing_pivot',
    x: 0,
    y: 0,
    fixed: true,
    anchorKind: 'road',
    isPivot: true,
  });
  const aCyl = pushAnchor({ id: 'a_swing_cyl', x: -armLen, y: pierY, fixed: true, anchorKind: 'rock' });
  const aPierR = pushAnchor({ id: 'a_swing_pr', x: armLen, y: pierY, fixed: true, anchorKind: 'rock' });

  pierPositions.push(
    { x: 0, y: pierY, halfWidth: 0.72 },
    { x: -armLen, y: pierY, halfWidth: 0.58 },
    { x: armLen, y: pierY, halfWidth: 0.58 }
  );
  pivots.push({ nodeId: aCenter, kind: 'hinge', label: 'Zentral-Drehpunkt' });

  // Fixed shore approaches when halfSpan > armLen
  const addApproach = (sx0: number, sx1: number, id0: string, id1: string, lowId: string, pierId: string) => {
    const d = Math.abs(sx1 - sx0);
    if (d < 1.5) return;
    const steps = Math.max(1, Math.round(d / 2));
    const dx = (sx1 - sx0) / steps;
    const ids: string[] = [];
    for (let i = 0; i <= steps; i++) {
      if (i === 0) ids.push(id0);
      else if (i === steps) ids.push(id1);
      else {
        const nid = nextId('sd');
        nodes.push({ id: nid, x: sx0 + i * dx, y: 0, fixed: false });
        ids.push(nid);
      }
    }
    const topIds: string[] = [];
    for (let i = 0; i < steps; i++) {
      addMember(members, nextId, ids[i], ids[i + 1], 'road');
      const tid = nextId('st');
      nodes.push({ id: tid, x: sx0 + (i + 0.5) * dx, y: -1.8, fixed: false });
      addMember(members, nextId, ids[i], tid, 'steel');
      addMember(members, nextId, ids[i + 1], tid, 'steel');
      topIds.push(tid);
    }
    for (let i = 0; i < topIds.length - 1; i++) {
      addMember(members, nextId, topIds[i], topIds[i + 1], 'steel');
    }
    addMember(members, nextId, lowId, ids[Math.min(1, steps)], 'steel');
    addMember(members, nextId, pierId, ids[steps], 'steel');
  };

  if (halfSpan > armLen + 0.5) {
    const aJoinL = pushAnchor({ id: 'a_sw_jl', x: -armLen, y: 0, fixed: true, anchorKind: 'road' });
    const aJoinR = pushAnchor({ id: 'a_sw_jr', x: armLen, y: 0, fixed: true, anchorKind: 'road' });
    addApproach(-halfSpan, -armLen, aLeft, aJoinL, aLeftLow, aCyl);
    addApproach(halfSpan, armLen, aRight, aJoinR, aRightLow, aPierR);
  }

  // Balanced movable see-saw truss rotated around (0, 0) by tiltDeg
  const theta = (tiltDeg * Math.PI) / 180;
  const rot = (x: number, y: number) => ({
    x: x * Math.cos(theta) - y * Math.sin(theta),
    y: x * Math.sin(theta) + y * Math.cos(theta),
  });

  const pL = rot(-armLen, 0);
  const pR = rot(armLen, 0);
  const pTL = rot(-armLen * 0.5, -1.9);
  const pTR = rot(armLen * 0.5, -1.9);
  const pBL = rot(-armLen * 0.5, 0.9);
  const pCW = rot(armLen * 0.5, 0.9);
  const cwMass = 420;

  const nL = nextId('sw_l');
  const nR = nextId('sw_r');
  const nTL = nextId('sw_tl');
  const nTR = nextId('sw_tr');
  const nBL = nextId('sw_bl');
  const nCW = nextId('sw_cw');
  nodes.push(
    { id: nL, x: pL.x, y: pL.y, fixed: false },
    { id: nR, x: pR.x, y: pR.y, fixed: false },
    { id: nTL, x: pTL.x, y: pTL.y, fixed: false },
    { id: nTR, x: pTR.x, y: pTR.y, fixed: false },
    { id: nBL, x: pBL.x, y: pBL.y, fixed: false },
    { id: nCW, x: pCW.x, y: pCW.y, fixed: false, extraMass: cwMass }
  );

  for (const [a, b, mat] of [
    [nL, aCenter, 'road'] as const,
    [aCenter, nR, 'road'] as const,
    [nL, nTL, 'steel'] as const,
    [nTL, aCenter, 'steel'] as const,
    [nTL, nTR, 'steel'] as const,
    [nTR, aCenter, 'steel'] as const,
    [nTR, nR, 'steel'] as const,
    [aCenter, nBL, 'steel'] as const,
    [nL, nBL, 'steel'] as const,
    [nTL, nBL, 'steel'] as const,
    [nBL, nCW, 'steel'] as const,
    [aCenter, nCW, 'steel'] as const,
    [nR, nCW, 'steel'] as const,
    [nTR, nCW, 'steel'] as const,
  ]) {
    const id = addMember(members, nextId, a, b, mat, { movable: true });
    if (id) movableIds.push(id);
  }

  const startLen = Math.hypot(pL.x - -armLen, pL.y - pierY);
  const closedLen = pierY;

  hydraulics.push({
    id: 'hyd_swing_level',
    label: 'Drehbrücken-Zylinder',
    kind: 'swing',
    anchorId: aCyl,
    targetId: nL,
    minLength: Math.max(0.8, Math.min(startLen, closedLen) - 0.5),
    maxLength: Math.max(startLen, closedLen) + 1.0,
    retractedLength: startLen,
    extendedLength: closedLen,
    startTime: 0.15,
    duration,
    maxForce: cylinderMaxForce,
    counterweightKg: cwMass,
  });

  return {
    anchors,
    solution: { nodes, members },
    hydraulics,
    pivots,
    movableDecks: [
      {
        id: 'deck_swing',
        memberIds: movableIds,
        pivotNodeId: aCenter,
        kind: 'swing',
        label: 'Drehbrücke',
        counterweight: { nodeId: nCW, mass: cwMass },
      },
    ],
    pierPositions,
    towerPositions: [],
    archLabel: 'Drehbrücke',
    mountTag: `Neigung ${tiltDeg}°`,
    hint: 'Der Hydraulikzylinder richtet den mittig gelagerten Brückenträger samt Gegengewicht waagerecht aus.',
  };
}

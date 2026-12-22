import {
  EdgeRouting,
  FlowDirection,
  NodeLane,
  PortSide,
  ProcessEdge,
  ProcessNode,
} from '../types/process';

export interface SnapGuide {
  orientation: 'vertical' | 'horizontal';
  position: number;
  isSpine?: boolean;
}

export interface VisualBounds {
  left: number;
  top: number;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

export interface ResolvedEdgeGeometry {
  start: { x: number; y: number; side: PortSide };
  end: { x: number; y: number; side: PortSide };
  pathD: string;
  midpoint: { x: number; y: number };
  crossingPoint: { x: number; y: number } | null;
}

const SPINE_ZONE_HALF_WIDTH = 44;

/**
 * Determines which lane a shape belongs to strictly from its horizontal world X relative to the Meridian (x = 0):
 * - Left of Meridian (x < -44) -> External (EXT)
 * - Right of Meridian (x > +44) -> Internal (INT)
 * - On Meridian (|x| <= 44) -> Neutral Spine (SPINE)
 */
export function inferLaneFromX(x: number): NodeLane {
  if (x < -SPINE_ZONE_HALF_WIDTH) return 'external';
  if (x > SPINE_ZONE_HALF_WIDTH) return 'internal';
  return 'spine';
}

export function getVerticalRange(nodes: ProcessNode[]): { minY: number; maxY: number } {
  if (nodes.length === 0) return { minY: 60, maxY: 600 };
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    if (n.y < minY) minY = n.y;
    if (n.y + n.height > maxY) maxY = n.y + n.height;
  }
  return { minY, maxY };
}

export function getNodeVisualBounds(
  node: ProcessNode,
  flowDirection: FlowDirection,
  range: { minY: number; maxY: number }
): VisualBounds {
  const left = node.x - node.width / 2;
  const top =
    flowDirection === 'bottom-to-top'
      ? range.minY + (range.maxY - (node.y + node.height))
      : node.y;

  return {
    left,
    top,
    centerX: node.x,
    centerY: top + node.height / 2,
    width: node.width,
    height: node.height,
  };
}

export function visualDeltaYToCanonical(deltaY: number, flowDirection: FlowDirection): number {
  return flowDirection === 'bottom-to-top' ? -deltaY : deltaY;
}

export function getVisualPortSide(port: PortSide, flowDirection: FlowDirection): PortSide {
  if (flowDirection === 'bottom-to-top') {
    if (port === 'top') return 'bottom';
    if (port === 'bottom') return 'top';
  }
  return port;
}

export function getPortAnchor(
  bounds: VisualBounds,
  port: PortSide,
  parallelOffset = 0
): { x: number; y: number; side: PortSide } {
  const maxH = Math.min(28, Math.max(0, bounds.width * 0.28));
  const maxV = Math.min(22, Math.max(0, bounds.height * 0.28));
  const clampedH = Math.max(-maxH, Math.min(maxH, parallelOffset));
  const clampedV = Math.max(-maxV, Math.min(maxV, parallelOffset));

  switch (port) {
    case 'top':
      return { x: bounds.centerX + clampedH, y: bounds.top, side: 'top' };
    case 'bottom':
      return {
        x: bounds.centerX + clampedH,
        y: bounds.top + bounds.height,
        side: 'bottom',
      };
    case 'left':
      return { x: bounds.left, y: bounds.centerY + clampedV, side: 'left' };
    case 'right':
      return {
        x: bounds.left + bounds.width,
        y: bounds.centerY + clampedV,
        side: 'right',
      };
  }
}

/**
 * Computes symmetric visual lane offsets (in px) for edges that share the same node pair
 * so bidirectional loops and parallel branches never overlap identically.
 */
export function computeParallelEdgeOffsets(
  edges: ProcessEdge[],
  spreadPx = 22
): Map<string, number> {
  const groups = new Map<string, ProcessEdge[]>();
  for (const edge of edges) {
    const pairKey =
      edge.sourceId <= edge.targetId
        ? `${edge.sourceId}::${edge.targetId}`
        : `${edge.targetId}::${edge.sourceId}`;
    const bucket = groups.get(pairKey);
    if (bucket) bucket.push(edge);
    else groups.set(pairKey, [edge]);
  }

  const offsets = new Map<string, number>();
  groups.forEach((group) => {
    if (group.length <= 1) {
      offsets.set(group[0].id, 0);
      return;
    }
    group.forEach((edge, idx) => {
      const centredIndex = idx - (group.length - 1) / 2;
      offsets.set(edge.id, centredIndex * spreadPx);
    });
  });
  return offsets;
}

/**
 * Chooses the cleanest visual exit and entry ports automatically based on relative shape positions
 * so dragging shapes across the Meridian never creates twisted or backwards loops.
 */
export function resolveSmartPorts(
  src: VisualBounds,
  tgt: VisualBounds,
  sourceShape: ProcessNode['shape']
): { sourceSide: PortSide; targetSide: PortSide } {
  const dx = tgt.centerX - src.centerX;
  const dy = tgt.centerY - src.centerY;

  // Decision gates split naturally out of their left/right diamond tips when target is offset horizontally
  if (sourceShape === 'decision' && Math.abs(dx) > 110) {
    const sourceSide: PortSide = dx < 0 ? 'left' : 'right';
    const targetSide: PortSide =
      Math.abs(dy) > 45 ? (dy < 0 ? 'bottom' : 'top') : dx < 0 ? 'right' : 'left';
    return { sourceSide, targetSide };
  }

  // Primarily vertical progression (typical meandering river up or down the spine)
  if (Math.abs(dy) >= 56) {
    return dy < 0
      ? { sourceSide: 'top', targetSide: 'bottom' }
      : { sourceSide: 'bottom', targetSide: 'top' };
  }

  // Side-by-side horizontal handoff across or within lanes
  return dx >= 0
    ? { sourceSide: 'right', targetSide: 'left' }
    : { sourceSide: 'left', targetSide: 'right' };
}

/**
 * Smooth rounded 90-degree orthogonal river path (elbow radius 18px).
 */
export function buildOrthogonalRiverPath(
  start: { x: number; y: number; side: PortSide },
  end: { x: number; y: number; side: PortSide },
  parallelOffset = 0
): { pathD: string; midpoint: { x: number; y: number }; crossingY: number | null } {
  const r = 18;
  const isVerticalStart = start.side === 'top' || start.side === 'bottom';
  const isVerticalEnd = end.side === 'top' || end.side === 'bottom';

  // Straight vertical line
  if (isVerticalStart && isVerticalEnd && Math.abs(start.x - end.x) < 2) {
    return {
      pathD: `M ${start.x} ${start.y} L ${end.x} ${end.y}`,
      midpoint: { x: start.x, y: (start.y + end.y) / 2 },
      crossingY: null,
    };
  }

  // Straight horizontal line
  if (!isVerticalStart && !isVerticalEnd && Math.abs(start.y - end.y) < 2) {
    return {
      pathD: `M ${start.x} ${start.y} L ${end.x} ${end.y}`,
      midpoint: { x: (start.x + end.x) / 2, y: start.y },
      crossingY: start.x * end.x < 0 ? start.y : null,
    };
  }

  // Vertical -> Vertical (S-step across midY)
  if (isVerticalStart && isVerticalEnd) {
    const rawMidY = (start.y + end.y) / 2 + parallelOffset * 0.6;
    const minBandY = Math.min(start.y, end.y) + 12;
    const maxBandY = Math.max(start.y, end.y) - 12;
    const midY =
      maxBandY > minBandY ? Math.max(minBandY, Math.min(maxBandY, rawMidY)) : (start.y + end.y) / 2;
    const dx = end.x - start.x;
    const dy1 = midY - start.y;
    const dy2 = end.y - midY;
    const rad = Math.min(r, Math.abs(dx) / 2, Math.abs(dy1), Math.abs(dy2));

    if (rad < 2) {
      return {
        pathD: `M ${start.x} ${start.y} L ${start.x} ${midY} L ${end.x} ${midY} L ${end.x} ${end.y}`,
        midpoint: { x: (start.x + end.x) / 2, y: midY },
        crossingY: start.x * end.x < 0 ? midY : null,
      };
    }

    const dirX = dx > 0 ? 1 : -1;
    const dirY1 = dy1 > 0 ? 1 : -1;
    const dirY2 = dy2 > 0 ? 1 : -1;

    const p1y = midY - dirY1 * rad;
    const p2x = start.x + dirX * rad;
    const p3x = end.x - dirX * rad;
    const p4y = midY + dirY2 * rad;

    const pathD = [
      `M ${start.x} ${start.y}`,
      `L ${start.x} ${p1y}`,
      `Q ${start.x} ${midY} ${p2x} ${midY}`,
      `L ${p3x} ${midY}`,
      `Q ${end.x} ${midY} ${end.x} ${p4y}`,
      `L ${end.x} ${end.y}`,
    ].join(' ');

    return {
      pathD,
      midpoint: { x: (start.x + end.x) / 2, y: midY },
      crossingY: start.x * end.x < 0 ? midY : null,
    };
  }

  // Horizontal -> Vertical L-bend (e.g. Decision Left/Right -> Action Top/Bottom)
  if (!isVerticalStart && isVerticalEnd) {
    const cornerX = end.x;
    const cornerY = start.y;
    const dx = cornerX - start.x;
    const dy = end.y - cornerY;
    const rad = Math.min(r, Math.abs(dx), Math.abs(dy));

    if (rad < 2) {
      return {
        pathD: `M ${start.x} ${start.y} L ${cornerX} ${cornerY} L ${end.x} ${end.y}`,
        midpoint: { x: (start.x + cornerX) / 2, y: cornerY },
        crossingY: start.x * end.x < 0 ? cornerY : null,
      };
    }

    const dirX = dx > 0 ? 1 : -1;
    const dirY = dy > 0 ? 1 : -1;
    const pathD = [
      `M ${start.x} ${start.y}`,
      `L ${cornerX - dirX * rad} ${cornerY}`,
      `Q ${cornerX} ${cornerY} ${cornerX} ${cornerY + dirY * rad}`,
      `L ${end.x} ${end.y}`,
    ].join(' ');

    return {
      pathD,
      midpoint: { x: cornerX, y: (cornerY + end.y) / 2 },
      crossingY: start.x * end.x < 0 ? cornerY : null,
    };
  }

  // Vertical -> Horizontal L-bend
  if (isVerticalStart && !isVerticalEnd) {
    const cornerX = start.x;
    const cornerY = end.y;
    const dx = end.x - cornerX;
    const dy = cornerY - start.y;
    const rad = Math.min(r, Math.abs(dx), Math.abs(dy));

    if (rad < 2) {
      return {
        pathD: `M ${start.x} ${start.y} L ${cornerX} ${cornerY} L ${end.x} ${end.y}`,
        midpoint: { x: (cornerX + end.x) / 2, y: cornerY },
        crossingY: start.x * end.x < 0 ? cornerY : null,
      };
    }

    const dirX = dx > 0 ? 1 : -1;
    const dirY = dy > 0 ? 1 : -1;
    const pathD = [
      `M ${start.x} ${start.y}`,
      `L ${cornerX} ${cornerY - dirY * rad}`,
      `Q ${cornerX} ${cornerY} ${cornerX + dirX * rad} ${cornerY}`,
      `L ${end.x} ${end.y}`,
    ].join(' ');

    return {
      pathD,
      midpoint: { x: (cornerX + end.x) / 2, y: cornerY },
      crossingY: start.x * end.x < 0 ? cornerY : null,
    };
  }

  // Horizontal -> Horizontal S-step across midX
  const rawMidX = (start.x + end.x) / 2 + parallelOffset * 0.6;
  const minBandX = Math.min(start.x, end.x) + 12;
  const maxBandX = Math.max(start.x, end.x) - 12;
  const midX =
    maxBandX > minBandX ? Math.max(minBandX, Math.min(maxBandX, rawMidX)) : (start.x + end.x) / 2;
  const dy = end.y - start.y;
  const dx1 = midX - start.x;
  const dx2 = end.x - midX;
  const rad = Math.min(r, Math.abs(dy) / 2, Math.abs(dx1), Math.abs(dx2));

  if (rad < 2) {
    return {
      pathD: `M ${start.x} ${start.y} L ${midX} ${start.y} L ${midX} ${end.y} L ${end.x} ${end.y}`,
      midpoint: { x: midX, y: (start.y + end.y) / 2 },
      crossingY: start.x * end.x < 0 ? (start.y + end.y) / 2 : null,
    };
  }

  const dirY = dy > 0 ? 1 : -1;
  const dirX1 = dx1 > 0 ? 1 : -1;
  const dirX2 = dx2 > 0 ? 1 : -1;
  const pathD = [
    `M ${start.x} ${start.y}`,
    `L ${midX - dirX1 * rad} ${start.y}`,
    `Q ${midX} ${start.y} ${midX} ${start.y + dirY * rad}`,
    `L ${midX} ${end.y - dirY * rad}`,
    `Q ${midX} ${end.y} ${midX + dirX2 * rad} ${end.y}`,
    `L ${end.x} ${end.y}`,
  ].join(' ');

  return {
    pathD,
    midpoint: { x: midX, y: (start.y + end.y) / 2 },
    crossingY: start.x * end.x < 0 ? (start.y + end.y) / 2 : null,
  };
}

/**
 * Smooth organic cubic Bezier river curve + exact control points for intersection solving.
 */
function getBezierControlPoints(
  start: { x: number; y: number; side: PortSide },
  end: { x: number; y: number; side: PortSide },
  parallelOffset = 0
) {
  const dist = Math.hypot(end.x - start.x, end.y - start.y);
  const offset = Math.min(Math.max(dist * 0.42, 46), 140);

  const perpShift = (() => {
    if (parallelOffset === 0 || dist < 1) return { x: 0, y: 0 };
    const nx = -(end.y - start.y) / dist;
    const ny = (end.x - start.x) / dist;
    const mag = parallelOffset * 1.4;
    return { x: nx * mag, y: ny * mag };
  })();

  const projectControl = (pt: { x: number; y: number; side: PortSide }) => {
    switch (pt.side) {
      case 'top':
        return { x: pt.x + perpShift.x, y: pt.y - offset + perpShift.y };
      case 'bottom':
        return { x: pt.x + perpShift.x, y: pt.y + offset + perpShift.y };
      case 'left':
        return { x: pt.x - offset + perpShift.x, y: pt.y + perpShift.y };
      case 'right':
        return { x: pt.x + offset + perpShift.x, y: pt.y + perpShift.y };
    }
  };

  return { c1: projectControl(start), c2: projectControl(end) };
}

function evalCubicBezier(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number
): { x: number; y: number } {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

/**
 * Finds where a cubic Bezier river curve actually crosses x = 0 via coarse scan + bisection.
 */
function solveBezierMeridianCrossing(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number }
): { x: number; y: number } | null {
  const samples = 24;
  let prevT = 0;
  let prevX = p0.x;

  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const pt = evalCubicBezier(p0, p1, p2, p3, t);
    if (prevX === 0 || pt.x === 0 || (prevX < 0 && pt.x > 0) || (prevX > 0 && pt.x < 0)) {
      let lo = prevT;
      let hi = t;
      let loX = prevX;
      for (let iter = 0; iter < 28; iter++) {
        const mid = (lo + hi) / 2;
        const midX = evalCubicBezier(p0, p1, p2, p3, mid).x;
        if ((loX <= 0 && midX <= 0) || (loX >= 0 && midX >= 0)) {
          lo = mid;
          loX = midX;
        } else {
          hi = mid;
        }
      }
      const crossing = evalCubicBezier(p0, p1, p2, p3, (lo + hi) / 2);
      return { x: 0, y: crossing.y };
    }
    prevT = t;
    prevX = pt.x;
  }
  return null;
}

export function buildBezierEdgePath(
  start: { x: number; y: number; side: PortSide },
  end: { x: number; y: number; side: PortSide }
): string {
  const { c1, c2 } = getBezierControlPoints(start, end);
  return `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`;
}

function segmentHitsObstacle(
  a: { x: number; y: number },
  b: { x: number; y: number },
  ob: VisualBounds,
  pad = 14
): boolean {
  const left = ob.left - pad;
  const right = ob.left + ob.width + pad;
  const top = ob.top - pad;
  const bottom = ob.top + ob.height + pad;

  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);

  if (Math.abs(a.x - b.x) < 1) {
    return a.x >= left && a.x <= right && maxY > top && minY < bottom;
  }
  if (Math.abs(a.y - b.y) < 1) {
    return a.y >= top && a.y <= bottom && maxX > left && minX < right;
  }
  return maxX > left && minX < right && maxY > top && minY < bottom;
}

function polylineHitsObstacles(
  pts: { x: number; y: number }[],
  obstacles: VisualBounds[],
  pad = 14
): boolean {
  for (let i = 0; i < pts.length - 1; i++) {
    for (const ob of obstacles) {
      if (segmentHitsObstacle(pts[i], pts[i + 1], ob, pad)) return true;
    }
  }
  return false;
}

function polylineToRoundedPath(
  rawPoints: { x: number; y: number }[],
  radius = 14
): { pathD: string; midpoint: { x: number; y: number }; crossingY: number | null } {
  // Collapse consecutive zero-length points & collinear middle vertices
  const deduped: { x: number; y: number }[] = [];
  for (const pt of rawPoints) {
    const last = deduped[deduped.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1) {
      deduped.push(pt);
    }
  }
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < deduped.length; i++) {
    const prev = pts[pts.length - 1];
    const curr = deduped[i];
    const next = deduped[i + 1];
    if (prev && next) {
      const sameX = Math.abs(prev.x - curr.x) < 1 && Math.abs(curr.x - next.x) < 1;
      const sameY = Math.abs(prev.y - curr.y) < 1 && Math.abs(curr.y - next.y) < 1;
      if (sameX || sameY) continue;
    }
    pts.push(curr);
  }

  let crossingY: number | null = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (Math.abs(a.y - b.y) < 1 && a.x * b.x < 0) {
      crossingY = a.y;
      break;
    }
  }

  let longestLen = -1;
  let midpoint = {
    x: (pts[0].x + pts[pts.length - 1].x) / 2,
    y: (pts[0].y + pts[pts.length - 1].y) / 2,
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (len > longestLen) {
      longestLen = len;
      midpoint = {
        x: (pts[i].x + pts[i + 1].x) / 2,
        y: (pts[i].y + pts[i + 1].y) / 2,
      };
    }
  }

  if (pts.length <= 2) {
    return {
      pathD: `M ${pts[0].x} ${pts[0].y} L ${pts[pts.length - 1].x} ${pts[pts.length - 1].y}`,
      midpoint,
      crossingY,
    };
  }

  const cmds: string[] = [`M ${pts[0].x} ${pts[0].y}`];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    if (r < 2) {
      cmds.push(`L ${curr.x} ${curr.y}`);
      continue;
    }
    const inX = curr.x - ((curr.x - prev.x) / d1) * r;
    const inY = curr.y - ((curr.y - prev.y) / d1) * r;
    const outX = curr.x + ((next.x - curr.x) / d2) * r;
    const outY = curr.y + ((next.y - curr.y) / d2) * r;
    cmds.push(`L ${inX} ${inY}`, `Q ${curr.x} ${curr.y} ${outX} ${outY}`);
  }
  cmds.push(`L ${pts[pts.length - 1].x} ${pts[pts.length - 1].y}`);

  return { pathD: cmds.join(' '), midpoint, crossingY };
}

function buildDetouredOrthogonalPath(
  start: { x: number; y: number; side: PortSide },
  end: { x: number; y: number; side: PortSide },
  obstacles: VisualBounds[],
  parallelOffset = 0
): { pathD: string; midpoint: { x: number; y: number }; crossingY: number | null } | null {
  if (obstacles.length === 0) return null;
  const isVerticalStart = start.side === 'top' || start.side === 'bottom';
  const isVerticalEnd = end.side === 'top' || end.side === 'bottom';

  // 1. Vertical -> Vertical obstacle detour
  if (isVerticalStart && isVerticalEnd) {
    const minSegY = Math.min(start.y, end.y);
    const maxSegY = Math.max(start.y, end.y);
    const minSegX = Math.min(start.x, end.x);
    const maxSegX = Math.max(start.x, end.x);
    const pad = 16;

    const blockers = obstacles.filter((ob) => {
      const overlapsY = ob.top < maxSegY - 8 && ob.top + ob.height > minSegY + 8;
      const overlapsX = ob.left - pad <= maxSegX && ob.left + ob.width + pad >= minSegX;
      return overlapsY && overlapsX;
    });
    if (blockers.length === 0) return null;

    const minLeft = Math.min(...blockers.map((b) => b.left)) - 34;
    const maxRight = Math.max(...blockers.map((b) => b.left + b.width)) + 34;
    const avgX = (start.x + end.x) / 2;
    const baseDetourX = Math.abs(minLeft - avgX) <= Math.abs(maxRight - avgX) ? minLeft : maxRight;
    const detourX =
      baseDetourX + (baseDetourX <= avgX ? -Math.abs(parallelOffset) * 0.5 : Math.abs(parallelOffset) * 0.5) +
      parallelOffset * 0.35;

    const stub = 22;
    const dir1 = start.side === 'bottom' ? 1 : -1;
    const dir2 = end.side === 'top' ? -1 : 1;
    const exitY = start.y + dir1 * stub;
    const entryY = end.y + dir2 * stub;

    return polylineToRoundedPath(
      [
        { x: start.x, y: start.y },
        { x: start.x, y: exitY },
        { x: detourX, y: exitY },
        { x: detourX, y: entryY },
        { x: end.x, y: entryY },
        { x: end.x, y: end.y },
      ],
      14
    );
  }

  // 2. Orthogonal L-bend obstacle detour (Horizontal -> Vertical or Vertical -> Horizontal)
  if (isVerticalStart !== isVerticalEnd) {
    const corner = !isVerticalStart
      ? { x: end.x, y: start.y }
      : { x: start.x, y: end.y };
    const defaultPts = [start, corner, end];
    if (!polylineHitsObstacles(defaultPts, obstacles, 14)) {
      return null;
    }

    const minX = Math.min(start.x, end.x) - 24;
    const maxX = Math.max(start.x, end.x) + 24;
    const minY = Math.min(start.y, end.y) - 24;
    const maxY = Math.max(start.y, end.y) + 24;
    const relevantBlockers = obstacles.filter(
      (ob) =>
        ob.left + ob.width >= minX &&
        ob.left <= maxX &&
        ob.top + ob.height >= minY &&
        ob.top <= maxY
    );
    if (relevantBlockers.length === 0) return null;

    const clearLeft = Math.min(...relevantBlockers.map((b) => b.left)) - 34;
    const clearRight = Math.max(...relevantBlockers.map((b) => b.left + b.width)) + 34;
    const clearTop = Math.min(...relevantBlockers.map((b) => b.top)) - 32;
    const clearBottom = Math.max(...relevantBlockers.map((b) => b.top + b.height)) + 32;
    const stub = 26;

    const candidates: { x: number; y: number }[][] = [];
    if (!isVerticalStart && isVerticalEnd) {
      const exitX = start.x + (start.side === 'right' ? stub : -stub) + parallelOffset * 0.25;
      const entryY = end.y + (end.side === 'top' ? -stub : stub);
      for (const routeY of [clearTop + parallelOffset * 0.35, clearBottom + parallelOffset * 0.35]) {
        candidates.push([
          start,
          { x: exitX, y: start.y },
          { x: exitX, y: routeY },
          { x: end.x, y: routeY },
          end,
        ]);
      }
      for (const routeX of [clearLeft - parallelOffset * 0.35, clearRight + parallelOffset * 0.35]) {
        candidates.push([
          start,
          { x: routeX, y: start.y },
          { x: routeX, y: entryY },
          { x: end.x, y: entryY },
          end,
        ]);
      }
    } else {
      const exitY = start.y + (start.side === 'bottom' ? stub : -stub) + parallelOffset * 0.25;
      const entryX = end.x + (end.side === 'left' ? -stub : stub);
      for (const routeX of [clearLeft - parallelOffset * 0.35, clearRight + parallelOffset * 0.35]) {
        candidates.push([
          start,
          { x: start.x, y: exitY },
          { x: routeX, y: exitY },
          { x: routeX, y: end.y },
          end,
        ]);
      }
      for (const routeY of [clearTop + parallelOffset * 0.35, clearBottom + parallelOffset * 0.35]) {
        candidates.push([
          start,
          { x: start.x, y: routeY },
          { x: entryX, y: routeY },
          { x: entryX, y: end.y },
          end,
        ]);
      }
    }

    const manhattanLen = (pts: { x: number; y: number }[]) => {
      let sum = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        sum += Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y);
      }
      return sum;
    };

    const valid = candidates
      .filter((pts) => !polylineHitsObstacles(pts, obstacles, 10))
      .sort((a, b) => manhattanLen(a) - manhattanLen(b));

    const chosen = valid[0] ?? candidates.sort((a, b) => manhattanLen(a) - manhattanLen(b))[0];
    return polylineToRoundedPath(chosen, 14);
  }

  return null;
}

export function resolveEdgeGeometry(
  edge: ProcessEdge,
  srcNode: ProcessNode,
  srcBounds: VisualBounds,
  tgtBounds: VisualBounds,
  flowDirection: FlowDirection,
  routing: EdgeRouting,
  obstacleBounds: VisualBounds[] = [],
  parallelOffset = 0
): ResolvedEdgeGeometry {
  const useAuto = edge.portMode !== 'manual';
  const ports = useAuto
    ? resolveSmartPorts(srcBounds, tgtBounds, srcNode.shape)
    : {
        sourceSide: getVisualPortSide(edge.sourcePort, flowDirection),
        targetSide: getVisualPortSide(edge.targetPort, flowDirection),
      };

  const start = getPortAnchor(srcBounds, ports.sourceSide, parallelOffset);
  const end = getPortAnchor(tgtBounds, ports.targetSide, parallelOffset);

  if (routing === 'orthogonal') {
    const detoured = buildDetouredOrthogonalPath(start, end, obstacleBounds, parallelOffset);
    if (detoured) {
      return {
        start,
        end,
        pathD: detoured.pathD,
        midpoint: detoured.midpoint,
        crossingPoint: detoured.crossingY !== null ? { x: 0, y: detoured.crossingY } : null,
      };
    }

    const ortho = buildOrthogonalRiverPath(start, end, parallelOffset);
    return {
      start,
      end,
      pathD: ortho.pathD,
      midpoint: ortho.midpoint,
      crossingPoint: ortho.crossingY !== null ? { x: 0, y: ortho.crossingY } : null,
    };
  }

  const { c1, c2 } = getBezierControlPoints(start, end, parallelOffset);
  const pathD = `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`;
  const midpoint = evalCubicBezier(start, c1, c2, end, 0.5);
  const crossingPoint = solveBezierMeridianCrossing(start, c1, c2, end);

  return { start, end, pathD, midpoint, crossingPoint };
}

export function computeMagneticSnap(
  movingNode: ProcessNode,
  proposedX: number,
  proposedVisualTop: number,
  otherNodes: ProcessNode[],
  flowDirection: FlowDirection,
  range: { minY: number; maxY: number },
  threshold = 12
): { snappedX: number; snappedVisualTop: number; guides: SnapGuide[] } {
  let snappedX = proposedX;
  let snappedVisualTop = proposedVisualTop;
  const guides: SnapGuide[] = [];

  // Snap strongly onto the central Meridian line (x = 0)
  if (Math.abs(proposedX) <= threshold + 8) {
    snappedX = 0;
    guides.push({ orientation: 'vertical', position: 0, isSpine: true });
  }

  const movingCenterY = proposedVisualTop + movingNode.height / 2;

  for (const other of otherNodes) {
    if (other.id === movingNode.id) continue;
    const ob = getNodeVisualBounds(other, flowDirection, range);

    if (snappedX !== 0 && Math.abs(proposedX - ob.centerX) <= threshold) {
      snappedX = ob.centerX;
      guides.push({ orientation: 'vertical', position: ob.centerX });
    }

    if (Math.abs(movingCenterY - ob.centerY) <= threshold) {
      snappedVisualTop = ob.centerY - movingNode.height / 2;
      guides.push({ orientation: 'horizontal', position: ob.centerY });
    } else if (Math.abs(proposedVisualTop - ob.top) <= threshold) {
      snappedVisualTop = ob.top;
      guides.push({ orientation: 'horizontal', position: ob.top });
    }
  }

  return { snappedX, snappedVisualTop, guides };
}

export interface NodeTransformPatch {
  id: string;
  x: number;
  y: number;
  lane?: NodeLane;
}

/**
 * Reconstructs a pre-drag snapshot of a node list so Undo restores exact starting coordinates
 * even when live dragging has already updated current canvas state.
 */
export function buildPreDragNodesSnapshot(
  currentNodes: ProcessNode[],
  baseline: NodeTransformPatch[]
): ProcessNode[] {
  if (baseline.length === 0) return currentNodes;
  const baselineMap = new Map(baseline.map((b) => [b.id, b]));
  return currentNodes.map((node) => {
    const base = baselineMap.get(node.id);
    if (!base) return node;
    return {
      ...node,
      x: base.x,
      y: base.y,
      lane: base.lane ?? node.lane,
    };
  });
}

/**
 * Computes coordinates for the BPMN Default Flow diagonal slash tick near a source anchor.
 */
export function buildDefaultSlashLine(start: { x: number; y: number; side: PortSide }): {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
} {
  const offset = 13;
  const cx =
    start.side === 'left'
      ? start.x - offset
      : start.side === 'right'
        ? start.x + offset
        : start.x;
  const cy =
    start.side === 'top'
      ? start.y - offset
      : start.side === 'bottom'
        ? start.y + offset
        : start.y;
  return { x1: cx - 5, y1: cy + 5, x2: cx + 5, y2: cy - 5 };
}

export interface ZoomToFitResult {
  zoom: number;
  pan: { x: number; y: number };
}

/**
 * Computes zoom percentage and pan offset for "Zoom to Fit" while keeping the
 * Meridian balance line (x = 0) horizontally centred in the viewport.
 */
export function computeZoomToFit(
  boundsMap: Map<string, VisualBounds>,
  viewportWidth: number,
  viewportHeight: number
): ZoomToFitResult {
  if (boundsMap.size === 0) {
    return { zoom: 85, pan: { x: 0, y: 64 } };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  boundsMap.forEach((b) => {
    if (b.left < minX) minX = b.left;
    if (b.left + b.width > maxX) maxX = b.left + b.width;
    if (b.top < minY) minY = b.top;
    if (b.top + b.height > maxY) maxY = b.top + b.height;
  });

  // Measure horizontal extent symmetrically from x = 0 so both External and
  // Internal shapes fit while the Meridian remains dead-centre (pan.x = 0).
  const maxHalfExtentX = Math.max(0, -minX, maxX);
  const contentW = Math.max(500, maxHalfExtentX * 2 + 96);
  const contentH = Math.max(420, maxY - minY + 56);
  const fitScale = Math.min(
    1.0,
    Math.max(0.45, Math.min(viewportWidth / contentW, (viewportHeight - 44) / contentH))
  );
  const zoom = Math.round((fitScale * 100) / 5) * 5;

  return {
    zoom,
    pan: {
      x: 0,
      y: 28 - minY * (zoom / 100),
    },
  };
}

/**
 * Computes generous SVG & territory world bounds covering every node plus padding,
 * preventing spine truncation or Chromium SVG culling on long multi-stage workflows.
 */
export function computeWorldBounds(boundsMap: Map<string, VisualBounds>): WorldBounds {
  let minX = -2400;
  let maxX = 2400;
  let minY = -1800;
  let maxY = 3400;
  const pad = 1600;

  boundsMap.forEach((b) => {
    if (b.left - pad < minX) minX = Math.floor((b.left - pad) / 100) * 100;
    if (b.left + b.width + pad > maxX) maxX = Math.ceil((b.left + b.width + pad) / 100) * 100;
    if (b.top - pad < minY) minY = Math.floor((b.top - pad) / 100) * 100;
    if (b.top + b.height + pad > maxY) maxY = Math.ceil((b.top + b.height + pad) / 100) * 100;
  });

  return {
    minX,
    maxX,
    minY,
    maxY,
    width: Math.max(4800, maxX - minX),
    height: Math.max(5200, maxY - minY),
  };
}

/**
 * Tidies nodes into clean architectural alignment around the Meridian (x = 0)
 * while enforcing strict Left = External, Centre = Spine, Right = Internal placement
 * and optional topological rank ordering along connected flow edges.
 */
export function tidyNodesToSpine(
  nodes: ProcessNode[],
  edges: ProcessEdge[] = []
): ProcessNode[] {
  const rankById = new Map<string, number>();

  if (edges.length > 0 && nodes.length > 0) {
    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    const adj = new Map<string, string[]>();
    const inDeg = new Map<string, number>();
    nodes.forEach((n) => {
      adj.set(n.id, []);
      inDeg.set(n.id, 0);
    });

    edges.forEach((e) => {
      if (e.sourceId === e.targetId) return;
      if (!nodeById.has(e.sourceId) || !nodeById.has(e.targetId)) return;
      adj.get(e.sourceId)!.push(e.targetId);
      inDeg.set(e.targetId, (inDeg.get(e.targetId) ?? 0) + 1);
    });

    const unvisited = new Set(nodes.map((n) => n.id));
    const orderedIds: string[] = [];

    while (unvisited.size > 0) {
      const candidates = Array.from(unvisited)
        .filter((id) => (inDeg.get(id) ?? 0) === 0)
        .sort((a, b) => (nodeById.get(a)!.y ?? 0) - (nodeById.get(b)!.y ?? 0));

      const nextId =
        candidates[0] ??
        Array.from(unvisited).sort((a, b) => {
          const degDiff = (inDeg.get(a) ?? 0) - (inDeg.get(b) ?? 0);
          if (degDiff !== 0) return degDiff;
          return (nodeById.get(a)!.y ?? 0) - (nodeById.get(b)!.y ?? 0);
        })[0];

      unvisited.delete(nextId);
      orderedIds.push(nextId);
      const baseRank = rankById.get(nextId) ?? 0;
      rankById.set(nextId, baseRank);

      for (const tgtId of adj.get(nextId) ?? []) {
        inDeg.set(tgtId, Math.max(0, (inDeg.get(tgtId) ?? 0) - 1));
        if (unvisited.has(tgtId)) {
          rankById.set(tgtId, Math.max(rankById.get(tgtId) ?? 0, baseRank + 1));
        }
      }
    }
  }

  const laneSortOrder: Record<NodeLane, number> = { external: 0, spine: 1, internal: 2 };
  const sorted = [...nodes].sort((a, b) => {
    if (rankById.size > 0) {
      const rA = rankById.get(a.id) ?? 0;
      const rB = rankById.get(b.id) ?? 0;
      if (rA !== rB) return rA - rB;
    }
    if (Math.abs(a.y - b.y) > 2) return a.y - b.y;
    return laneSortOrder[a.lane] - laneSortOrder[b.lane];
  });

  let cursorY = 56;

  return sorted.map((node, idx) => {
    const lane: NodeLane =
      node.shape === 'terminal' ? 'spine' : node.lane;
    const laneX = lane === 'spine' ? 0 : lane === 'external' ? -285 : 285;
    const gap = 36;

    const nextNode: ProcessNode = {
      ...node,
      lane,
      x: laneX,
      y: cursorY,
    };

    const nextRaw = sorted[idx + 1];
    const sameTopRank =
      rankById.size > 0 && nextRaw
        ? (rankById.get(nextRaw.id) ?? 0) === (rankById.get(node.id) ?? 0)
        : nextRaw && Math.abs(nextRaw.y - node.y) < 36;
    const sharesRow =
      Boolean(nextRaw) &&
      Boolean(sameTopRank) &&
      lane !== 'spine' &&
      nextRaw!.lane !== 'spine' &&
      lane !== nextRaw!.lane;

    if (!sharesRow) {
      cursorY += node.height + gap;
    }
    return nextNode;
  });
}

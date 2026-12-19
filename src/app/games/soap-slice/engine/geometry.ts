export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export type Polygon = readonly Vec2[];

const EPSILON = 1e-9;

export function polygonArea(polygon: Polygon): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function polygonCentroid(polygon: Polygon): Vec2 {
  let x = 0;
  let y = 0;
  for (const p of polygon) {
    x += p.x;
    y += p.y;
  }
  return { x: x / polygon.length, y: y / polygon.length };
}

/**
 * 凸多角形を、lineFrom→lineTo を通る無限直線（線分ではない）で2つに分割する。
 * 直線が多角形の辺を一度も横切らない（全頂点が同じ側にある）場合は null を返す。
 * 石鹸を実際のナイフのように端から端まで一直線に切る挙動を表すため、
 * 線分ではなく直線として扱う。
 */
export function splitConvexPolygon(
  polygon: Polygon,
  lineFrom: Vec2,
  lineTo: Vec2,
): [Polygon, Polygon] | null {
  const dx = lineTo.x - lineFrom.x;
  const dy = lineTo.y - lineFrom.y;
  if (Math.abs(dx) < EPSILON && Math.abs(dy) < EPSILON) return null;

  const side = (p: Vec2): number => dx * (p.y - lineFrom.y) - dy * (p.x - lineFrom.x);

  const left: Vec2[] = [];
  const right: Vec2[] = [];

  for (let i = 0; i < polygon.length; i++) {
    const current = polygon[i];
    const next = polygon[(i + 1) % polygon.length];
    const sCurrent = side(current);

    if (sCurrent >= 0) left.push(current);
    if (sCurrent <= 0) right.push(current);

    const sNext = side(next);
    if ((sCurrent > 0 && sNext < 0) || (sCurrent < 0 && sNext > 0)) {
      const t = sCurrent / (sCurrent - sNext);
      const intersection: Vec2 = {
        x: current.x + (next.x - current.x) * t,
        y: current.y + (next.y - current.y) * t,
      };
      left.push(intersection);
      right.push(intersection);
    }
  }

  if (left.length < 3 || right.length < 3) return null;
  return [left, right];
}

/** 点が多角形の内側にあるかを判定する（交差数による偶奇判定。凹多角形でも成立）。 */
export function isPointInPolygon(point: Vec2, polygon: Polygon): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const pi = polygon[i];
    const pj = polygon[j];
    const crosses =
      pi.y > point.y !== pj.y > point.y &&
      point.x < ((pj.x - pi.x) * (point.y - pi.y)) / (pj.y - pi.y) + pi.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

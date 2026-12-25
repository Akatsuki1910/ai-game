export interface Vec2 {
  x: number;
  y: number;
}

export function sub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(a: Vec2, s: number): Vec2 {
  return { x: a.x * s, y: a.y * s };
}

export function length(a: Vec2): number {
  return Math.hypot(a.x, a.y);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** 線分 ab 上で点 p に最も近い点を返す（フリッパーとボールの当たり判定に使う）。 */
export function closestPointOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const ab = sub(b, a);
  const lengthSquared = ab.x * ab.x + ab.y * ab.y;
  if (lengthSquared === 0) return a;
  const t = clamp(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / lengthSquared, 0, 1);
  return { x: a.x + ab.x * t, y: a.y + ab.y * t };
}

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface WallRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface BallState {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
}

/** 壁に当たったときの反発係数。1に近いほどよく跳ね、小さいほど吸収される。 */
const WALL_RESTITUTION = 0.35;

function distance(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x1 - x2, y1 - y2);
}

/**
 * 円と矩形(AABB)の最近接点までの距離・方向を求める。
 * 円の中心が矩形の内側にある場合は、最短距離で脱出できる面を正規化方向として返す。
 */
function closestPointOnRect(
  cx: number,
  cy: number,
  rect: WallRect,
): { px: number; py: number; inside: boolean } {
  const halfW = rect.width / 2;
  const halfH = rect.height / 2;
  const minX = rect.x - halfW;
  const maxX = rect.x + halfW;
  const minY = rect.y - halfH;
  const maxY = rect.y + halfH;

  const clampedX = Math.min(Math.max(cx, minX), maxX);
  const clampedY = Math.min(Math.max(cy, minY), maxY);
  const inside = cx > minX && cx < maxX && cy > minY && cy < maxY;

  if (!inside) {
    return { px: clampedX, py: clampedY, inside };
  }

  // 内側にいる場合は、最も近い面まで押し出す。
  const distLeft = cx - minX;
  const distRight = maxX - cx;
  const distTop = cy - minY;
  const distBottom = maxY - cy;
  const minDist = Math.min(distLeft, distRight, distTop, distBottom);

  if (minDist === distLeft) return { px: minX, py: cy, inside };
  if (minDist === distRight) return { px: maxX, py: cy, inside };
  if (minDist === distTop) return { px: cx, py: minY, inside };
  return { px: cx, py: maxY, inside };
}

/**
 * ボールと矩形壁1枚の衝突を解決する。めり込んでいれば押し出し、
 * 法線方向の速度成分を反発係数に従って反転させる。
 */
export function resolveWallCollision(ball: BallState, radius: number, wall: WallRect): BallState {
  const { px, py, inside } = closestPointOnRect(ball.x, ball.y, wall);
  const dist = distance(ball.x, ball.y, px, py);

  if (!inside && dist >= radius) {
    return ball;
  }

  let nx: number;
  let ny: number;
  let penetration: number;

  if (inside) {
    // 中心が壁の内側にある場合は最近接面の方向へ押し出す（距離0でも安全）。
    nx = ball.x - px;
    ny = ball.y - py;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    penetration = radius + Math.hypot(ball.x - px, ball.y - py);
  } else if (dist < 1e-6) {
    nx = 1;
    ny = 0;
    penetration = radius;
  } else {
    nx = (ball.x - px) / dist;
    ny = (ball.y - py) / dist;
    penetration = radius - dist;
  }

  const x = ball.x + nx * penetration;
  const y = ball.y + ny * penetration;

  const velocityAlongNormal = ball.vx * nx + ball.vy * ny;
  const vx =
    velocityAlongNormal < 0 ? ball.vx - (1 + WALL_RESTITUTION) * velocityAlongNormal * nx : ball.vx;
  const vy =
    velocityAlongNormal < 0 ? ball.vy - (1 + WALL_RESTITUTION) * velocityAlongNormal * ny : ball.vy;

  return { x, y, vx, vy };
}

/** トレイの外枠(0..width, 0..height)の中にボールを閉じ込める。 */
export function clampToBounds(
  ball: BallState,
  radius: number,
  width: number,
  height: number,
): BallState {
  let { x, y, vx, vy } = ball;

  if (x - radius < 0) {
    x = radius;
    vx = Math.abs(vx) * WALL_RESTITUTION;
  } else if (x + radius > width) {
    x = width - radius;
    vx = -Math.abs(vx) * WALL_RESTITUTION;
  }

  if (y - radius < 0) {
    y = radius;
    vy = Math.abs(vy) * WALL_RESTITUTION;
  } else if (y + radius > height) {
    y = height - radius;
    vy = -Math.abs(vy) * WALL_RESTITUTION;
  }

  return { x, y, vx, vy };
}

export function isWithinCircle(x: number, y: number, target: Vec2, radius: number): boolean {
  return distance(x, y, target.x, target.y) < radius;
}

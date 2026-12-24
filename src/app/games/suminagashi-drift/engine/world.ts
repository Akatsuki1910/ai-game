export interface RingState {
  readonly index: number;
  angle: number;
  targetAngle: number;
  readonly angularVelocity: number;
}

export interface StampResult {
  success: boolean;
  level: number;
}

export const STARTING_INK = 100;
export const MIN_RING_COUNT = 3;
export const MAX_RING_COUNT = 7;

const AMBIENT_DRAIN_PER_SECOND = 4;
const WRONG_STAMP_PENALTY = 14;
const SUCCESS_REFILL = 20;
const MIN_TOLERANCE_RAD = (12 * Math.PI) / 180;
const INITIAL_TOLERANCE_RAD = (28 * Math.PI) / 180;
const TOLERANCE_STEP_RAD = (1.6 * Math.PI) / 180;
const BASE_ANGULAR_SPEED = 0.32;
const ANGULAR_SPEED_STEP = 0.045;
const MAX_ANGULAR_SPEED = 1.1;
const TWO_PI = Math.PI * 2;

function wrapAngle(angle: number): number {
  const wrapped = angle % TWO_PI;
  return wrapped < 0 ? wrapped + TWO_PI : wrapped;
}

/**
 * 任意の角度差を (-π, π] に正規化する。
 * 「現在角度にこの値を足せば最短経路で目的の角度に重なる」符号付きの差分として使う
 * (UI上のつまみ操作の差分計算と、目標角度までの誤差表示の両方で共通して使う)。
 */
export function shortestAngleDelta(delta: number): number {
  const wrapped = wrapAngle(delta);
  return wrapped > Math.PI ? wrapped - TWO_PI : wrapped;
}

/** 2つの角度の最短距離（0〜π）。周回をまたぐ側が近い場合もそちらを返す。 */
function angleDifference(a: number, b: number): number {
  return Math.abs(shortestAngleDelta(a - b));
}

/** シード値から [0,1) の疑似乱数を返す決定的なハッシュ。Math.random を避けてテストを再現可能にする。 */
function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * 墨流し(すみながし)の同心リングを合わせるパズルのワールド。
 * 各リングは一定の角速度で勝手に回転し続け(=滲んで動く墨)、
 * プレイヤーはリングをつまんで回し、全リングの目標角度との誤差が
 * 許容範囲(tolerance)に収まったタイミングで stamp() すると次の柄に進む。
 */
export class SuminagashiWorld {
  level = 1;
  ink = STARTING_INK;
  patternsCompleted = 0;
  isGameOver = false;
  tolerance = INITIAL_TOLERANCE_RAD;
  rings: RingState[] = [];

  onPatternCompleted: ((result: { level: number; ink: number }) => void) | null = null;
  onStampMissed: ((result: { level: number; ink: number }) => void) | null = null;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.level = 1;
    this.ink = STARTING_INK;
    this.patternsCompleted = 0;
    this.isGameOver = false;
    this.tolerance = INITIAL_TOLERANCE_RAD;
    this.rings = this.createRings(this.level);
  }

  private createRings(level: number): RingState[] {
    const count = Math.min(MAX_RING_COUNT, MIN_RING_COUNT + Math.floor((level - 1) / 2));
    const speed = Math.min(
      MAX_ANGULAR_SPEED,
      BASE_ANGULAR_SPEED + (level - 1) * ANGULAR_SPEED_STEP,
    );
    const rings: RingState[] = [];
    for (let i = 0; i < count; i++) {
      const seed = level * 97 + i * 13;
      const direction = i % 2 === 0 ? 1 : -1;
      const speedJitter = 0.85 + pseudoRandom(seed + 0.5) * 0.3;
      rings.push({
        index: i,
        angle: pseudoRandom(seed) * TWO_PI,
        targetAngle: pseudoRandom(seed + 100) * TWO_PI,
        angularVelocity: direction * speed * speedJitter,
      });
    }
    return rings;
  }

  /** 中心からの距離比(0〜1)から、どのリングを掴んだかを求める。 */
  ringIndexForRadiusRatio(radiusRatio: number): number {
    const ringCount = this.rings.length;
    const clamped = Math.min(0.999, Math.max(0, radiusRatio));
    return Math.min(ringCount - 1, Math.floor(clamped * ringCount));
  }

  twistRing(index: number, deltaAngle: number): void {
    if (this.isGameOver) return;
    const ring = this.rings[index];
    if (!ring) return;
    ring.angle = wrapAngle(ring.angle + deltaAngle);
  }

  ringError(index: number): number {
    const ring = this.rings[index];
    if (!ring) return Number.POSITIVE_INFINITY;
    return angleDifference(ring.angle, ring.targetAngle);
  }

  /** そのリングの現在角度に足せば目標角度へ最短で重なる、符号付きの差分(ラジアン)。 */
  ringSignedError(index: number): number {
    const ring = this.rings[index];
    if (!ring) return 0;
    return shortestAngleDelta(ring.targetAngle - ring.angle);
  }

  get maxError(): number {
    if (this.rings.length === 0) return 0;
    return Math.max(...this.rings.map((ring) => angleDifference(ring.angle, ring.targetAngle)));
  }

  step(deltaSeconds: number): void {
    if (this.isGameOver) return;
    for (const ring of this.rings) {
      ring.angle = wrapAngle(ring.angle + ring.angularVelocity * deltaSeconds);
    }
    this.ink = Math.max(0, this.ink - AMBIENT_DRAIN_PER_SECOND * deltaSeconds);
    if (this.ink <= 0) this.isGameOver = true;
  }

  attemptStamp(): StampResult {
    if (this.isGameOver) return { success: false, level: this.level };

    const isAligned = this.rings.every(
      (ring) => angleDifference(ring.angle, ring.targetAngle) <= this.tolerance,
    );

    if (isAligned) {
      this.patternsCompleted += 1;
      this.ink = Math.min(100, this.ink + SUCCESS_REFILL);
      this.level += 1;
      this.tolerance = Math.max(MIN_TOLERANCE_RAD, this.tolerance - TOLERANCE_STEP_RAD);
      this.rings = this.createRings(this.level);
      this.onPatternCompleted?.({ level: this.level, ink: this.ink });
      return { success: true, level: this.level };
    }

    this.ink = Math.max(0, this.ink - WRONG_STAMP_PENALTY);
    if (this.ink <= 0) this.isGameOver = true;
    this.onStampMissed?.({ level: this.level, ink: this.ink });
    return { success: false, level: this.level };
  }
}

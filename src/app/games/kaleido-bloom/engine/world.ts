export const PALETTE_SIZE = 5;
export const PETAL_COUNT = 6;
export const MIN_RING_COUNT = 3;
export const MAX_RING_COUNT = 5;
export const LIVES_START = 3;
export const START_ROUND_SECONDS = 9;
export const MIN_ROUND_SECONDS = 4.5;
export const ROUND_SECONDS_DECAY = 0.3;
export const RING_COUNT_UP_EVERY = 4;
export const BASE_POINTS = 100;
export const TIME_BONUS_PER_SECOND = 12;
export const ROTATION_SPEED = 0.18; // rad/秒。見た目の回転だけで判定の難しさには影響しない。

export interface BloomEvent {
  points: number;
  roundsCleared: number;
}

export interface RingDot {
  ring: number;
  petal: number;
  x: number;
  y: number;
  colorIndex: number;
}

function arraysEqual(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((value, index) => value === b[index]);
}

function randomPaletteIndex(): number {
  return Math.floor(Math.random() * PALETTE_SIZE);
}

function randomColors(length: number): number[] {
  return Array.from({ length }, () => randomPaletteIndex());
}

/** `avoid` と完全一致しないランダムな配列を作る（既に完成済みの的をもう一度出さないため）。 */
function randomDifferentFrom(avoid: readonly number[]): number[] {
  let candidate = randomColors(avoid.length);
  for (let attempt = 0; attempt < 20 && arraysEqual(candidate, avoid); attempt++) {
    candidate = randomColors(avoid.length);
  }
  if (arraysEqual(candidate, avoid)) {
    candidate = [...candidate];
    candidate[0] = (candidate[0] + 1) % PALETTE_SIZE;
  }
  return candidate;
}

/**
 * 万華鏡のように、1つのリング配色（ringColors）が花びらの数(PETAL_COUNT)だけ
 * 回転複製されて描かれる。プレイヤーはどの花びらの宝石をタップしても
 * 同じリングの色が変わり、全体に即座に反映される。
 */
export class KaleidoBloomWorld {
  width = 0;
  height = 0;
  ringCount = MIN_RING_COUNT;
  ringColors: number[] = [];
  targetColors: number[] = [];
  score = 0;
  lives = LIVES_START;
  roundsCleared = 0;
  roundTimeLimit = START_ROUND_SECONDS;
  roundTimeRemaining = START_ROUND_SECONDS;
  rotationAngle = 0;
  isOver = false;

  onBloom: ((event: BloomEvent) => void) | null = null;
  onLifeLost: (() => void) | null = null;

  constructor(width: number, height: number) {
    this.resize(width, height);
    this.reset();
  }

  reset(): void {
    this.score = 0;
    this.lives = LIVES_START;
    this.roundsCleared = 0;
    this.ringCount = MIN_RING_COUNT;
    this.roundTimeLimit = START_ROUND_SECONDS;
    this.roundTimeRemaining = START_ROUND_SECONDS;
    this.rotationAngle = 0;
    this.isOver = false;
    this.ringColors = randomColors(this.ringCount);
    this.targetColors = randomDifferentFrom(this.ringColors);
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
  }

  get centerX(): number {
    return this.width / 2;
  }

  get centerY(): number {
    return this.height / 2;
  }

  get outerRadius(): number {
    return Math.max(10, Math.min(this.width, this.height) * 0.44);
  }

  get innerRadius(): number {
    return this.outerRadius * 0.24;
  }

  get dotRadius(): number {
    return Math.max(6, this.outerRadius * 0.1);
  }

  ringRadius(ringIndex: number): number {
    if (this.ringCount <= 1) return this.innerRadius;
    const t = ringIndex / (this.ringCount - 1);
    return this.innerRadius + (this.outerRadius - this.innerRadius) * t;
  }

  /** 描画側が使う、全花びら×全リングの宝石の位置と色。 */
  getRingDots(): RingDot[] {
    const dots: RingDot[] = [];
    for (let petal = 0; petal < PETAL_COUNT; petal++) {
      const angle = this.rotationAngle + (petal * (Math.PI * 2)) / PETAL_COUNT;
      for (let ring = 0; ring < this.ringCount; ring++) {
        const radius = this.ringRadius(ring);
        dots.push({
          ring,
          petal,
          x: this.centerX + Math.cos(angle) * radius,
          y: this.centerY + Math.sin(angle) * radius,
          colorIndex: this.ringColors[ring],
        });
      }
    }
    return dots;
  }

  /** 座標から、タップされた宝石が属するリング番号を探す（どの花びらでも同じリングとして扱う）。 */
  ringIndexAt(x: number, y: number): number | null {
    const hitRadius = this.dotRadius * 1.5;
    let nearestRing: number | null = null;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const dot of this.getRingDots()) {
      const distance = Math.hypot(dot.x - x, dot.y - y);
      if (distance <= hitRadius && distance < nearestDistance) {
        nearestDistance = distance;
        nearestRing = dot.ring;
      }
    }
    return nearestRing;
  }

  cycleRing(ringIndex: number): void {
    if (this.isOver) return;
    if (ringIndex < 0 || ringIndex >= this.ringCount) return;
    this.ringColors[ringIndex] = (this.ringColors[ringIndex] + 1) % PALETTE_SIZE;
    this.checkBloom();
  }

  private checkBloom(): void {
    if (!arraysEqual(this.ringColors, this.targetColors)) return;

    const points = BASE_POINTS + Math.round(TIME_BONUS_PER_SECOND * this.roundTimeRemaining);
    this.score += points;
    this.roundsCleared += 1;

    if (this.roundsCleared % RING_COUNT_UP_EVERY === 0 && this.ringCount < MAX_RING_COUNT) {
      this.ringCount += 1;
      this.ringColors.push(randomPaletteIndex());
    }

    this.roundTimeLimit = Math.max(
      MIN_ROUND_SECONDS,
      START_ROUND_SECONDS - this.roundsCleared * ROUND_SECONDS_DECAY,
    );
    this.roundTimeRemaining = this.roundTimeLimit;
    this.targetColors = randomDifferentFrom(this.ringColors);

    this.onBloom?.({ points, roundsCleared: this.roundsCleared });
  }

  private failRound(): void {
    this.lives -= 1;
    this.onLifeLost?.();
    if (this.lives <= 0) {
      this.isOver = true;
      return;
    }
    this.roundTimeRemaining = this.roundTimeLimit;
    this.targetColors = randomDifferentFrom(this.ringColors);
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    this.rotationAngle = (this.rotationAngle + deltaSeconds * ROTATION_SPEED) % (Math.PI * 2);

    this.roundTimeRemaining = Math.max(0, this.roundTimeRemaining - deltaSeconds);
    if (this.roundTimeRemaining <= 0) {
      this.failRound();
    }
  }
}

export interface TakoyakiHole {
  id: number;
  x: number;
  y: number;
  /** まだ解禁されていない(=球が置かれていない)穴かどうか。 */
  isActive: boolean;
  /** 0〜1。今向いている面の焼け具合。1に達すると返されないまま焦げる。 */
  doneness: number;
  /** 返した(ひっくり返した)回数。REQUIRED_FLIPS に達すると1個完成する。 */
  flips: number;
}

export type FlipOutcome = "flipped" | "completed" | "early";

export interface FlipResult {
  outcome: FlipOutcome;
  holeId: number;
  pointsEarned: number;
  combo: number;
}

export interface BurnEvent {
  holeId: number;
  lifeRemaining: number;
}

export const HOLE_COUNT = 9;
export const INITIAL_ACTIVE_HOLES = 4;
export const START_LIFE = 3;
export const REQUIRED_FLIPS = 4;
/** この範囲の焼け具合で返すと成功。これより焼けていないと「早すぎ」で空振りになる。 */
export const GOOD_WINDOW: readonly [number, number] = [0.45, 0.9];
export const FLIP_POINTS = 20;
export const COMPLETE_BASE_POINTS = 100;
export const COMPLETE_COMBO_BONUS = 40;
/** これ以上完成させるたびに、未解禁の穴を1つ追加で解禁する。 */
export const UNLOCK_EVERY_COMPLETIONS = 3;

/**
 * 解禁する順番（3x3グリッドの行優先インデックス）。中央→四隅→辺の順に埋まることで
 * アクティブな穴が画面全体に偏りなく広がって見える。
 */
const UNLOCK_ORDER = [4, 0, 2, 6, 8, 1, 3, 5, 7] as const;

const HOLE_RADIUS_RATIO = 0.09;
const GRID_MARGIN_RATIO = 0.18;
const DONENESS_BASE_RATE = 0.16; // 1秒あたりの焼け進み（焼け具合0〜1基準）
const DONENESS_RATE_PER_COMPLETION = 0.012;
const DONENESS_RATE_MAX = 0.42;
const BURN_THRESHOLD = 1;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * 鉄板のたこ焼きを順番に返し続けるリアルタイム調理パズル。
 * 各穴は時間とともに焼け具合(doneness)が進み、ちょうどいい窓(GOOD_WINDOW)で
 * 返す(flip)と1回分カウントされる。REQUIRED_FLIPS 回返し切れば1個完成。
 * 窓より焼けすぎる(1.0到達)前に返さないと焦げてライフが減る。
 */
export class TakoyakiFlipWorld {
  width = 0;
  height = 0;
  holes: TakoyakiHole[] = [];
  score = 0;
  life = START_LIFE;
  combo = 0;
  completedCount = 0;
  isOver = false;

  onFlipResolved: ((result: FlipResult) => void) | null = null;
  onBurned: ((event: BurnEvent) => void) | null = null;

  private holeRadius = 0;
  private nextHoleId = 1;

  constructor(width: number, height: number) {
    this.resize(width, height);
    this.reset();
  }

  reset(): void {
    this.score = 0;
    this.life = START_LIFE;
    this.combo = 0;
    this.completedCount = 0;
    this.isOver = false;
    const initiallyActive: ReadonlySet<number> = new Set(
      UNLOCK_ORDER.slice(0, INITIAL_ACTIVE_HOLES),
    );
    this.holes = this.layoutPositions().map((pos, index) => ({
      id: this.nextHoleId++,
      x: pos.x,
      y: pos.y,
      isActive: initiallyActive.has(index),
      doneness: 0,
      flips: 0,
    }));
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this.holeRadius = Math.min(width, height) * HOLE_RADIUS_RATIO;

    const positions = this.layoutPositions();
    if (this.holes.length === positions.length) {
      this.holes = this.holes.map((hole, index) => ({
        ...hole,
        x: positions[index].x,
        y: positions[index].y,
      }));
    }
  }

  /** 指定座標にある解禁済みの穴へ返しを試みる。該当穴がなければ null。 */
  flipAt(x: number, y: number): FlipResult | null {
    if (this.isOver) return null;
    const hole = this.holeAt(x, y);
    if (!hole) return null;

    if (hole.doneness < GOOD_WINDOW[0]) {
      const result: FlipResult = {
        outcome: "early",
        holeId: hole.id,
        pointsEarned: 0,
        combo: this.combo,
      };
      this.onFlipResolved?.(result);
      return result;
    }

    hole.flips += 1;
    hole.doneness = 0;

    if (hole.flips >= REQUIRED_FLIPS) {
      this.combo += 1;
      this.completedCount += 1;
      const pointsEarned = COMPLETE_BASE_POINTS + (this.combo - 1) * COMPLETE_COMBO_BONUS;
      this.score += pointsEarned;
      hole.flips = 0;
      this.unlockNextHoleIfDue();
      const result: FlipResult = {
        outcome: "completed",
        holeId: hole.id,
        pointsEarned,
        combo: this.combo,
      };
      this.onFlipResolved?.(result);
      return result;
    }

    this.score += FLIP_POINTS;
    const result: FlipResult = {
      outcome: "flipped",
      holeId: hole.id,
      pointsEarned: FLIP_POINTS,
      combo: this.combo,
    };
    this.onFlipResolved?.(result);
    return result;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;
    const rate = this.donenessRate();

    for (const hole of this.holes) {
      if (!hole.isActive) continue;
      hole.doneness = clamp01(hole.doneness + rate * deltaSeconds);
      if (hole.doneness >= BURN_THRESHOLD) {
        this.combo = 0;
        hole.doneness = 0;
        hole.flips = 0;
        this.life -= 1;
        const lifeRemaining = clamp(this.life, 0, START_LIFE);
        this.life = lifeRemaining;
        this.onBurned?.({ holeId: hole.id, lifeRemaining });
        if (this.life <= 0) {
          this.isOver = true;
          return;
        }
      }
    }
  }

  getHoleRadius(): number {
    return this.holeRadius;
  }

  private donenessRate(): number {
    return Math.min(
      DONENESS_RATE_MAX,
      DONENESS_BASE_RATE + this.completedCount * DONENESS_RATE_PER_COMPLETION,
    );
  }

  private unlockNextHoleIfDue(): void {
    if (this.completedCount % UNLOCK_EVERY_COMPLETIONS !== 0) return;
    for (const index of UNLOCK_ORDER) {
      const hole = this.holes[index];
      if (hole && !hole.isActive) {
        hole.isActive = true;
        return;
      }
    }
  }

  private holeAt(x: number, y: number): TakoyakiHole | undefined {
    return this.holes.find(
      (hole) => hole.isActive && Math.hypot(hole.x - x, hole.y - y) <= this.holeRadius + 6,
    );
  }

  /** 3x3グリッドの穴の座標を、現在の width/height から求める。 */
  private layoutPositions(): Array<{ x: number; y: number }> {
    const marginX = this.width * GRID_MARGIN_RATIO;
    const marginY = this.height * GRID_MARGIN_RATIO;
    const usableWidth = Math.max(this.width - marginX * 2, 0);
    const usableHeight = Math.max(this.height - marginY * 2, 0);
    const columns = 3;
    const rows = 3;

    const positions: Array<{ x: number; y: number }> = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        positions.push({
          x: marginX + (usableWidth * (col + 0.5)) / columns,
          y: marginY + (usableHeight * (row + 0.5)) / rows,
        });
      }
    }
    return positions;
  }
}

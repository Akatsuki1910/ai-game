export interface Hoop {
  x: number;
  rimY: number;
  rimHalfWidth: number;
  boardX: number;
  boardTopY: number;
  /** ラウンドが進むほど縮むリングの難易度係数(1が初期サイズ)。 */
  scale: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  /** 今回の飛行でバックボードに当たったか(1回の飛行で1度だけ判定する)。 */
  touchedBoard: boolean;
  trail: { x: number; y: number }[];
}

export type ShotResult = "swish" | "bank";
export type ShotMissReason = "wide" | "ground" | "out" | "timeout";

export interface ShotResolution {
  /** ノータッチで決めた(swish)か、バックボードに当ててから決めた(bank)か。外した場合は null。 */
  result: ShotResult | null;
  points: number;
  combo: number;
  /** 外れた理由。決まった場合は undefined。 */
  missReason?: ShotMissReason;
  /** 結果が確定した位置(ポップアップ表示などに使う)。 */
  at: { x: number; y: number };
}

const START_LIVES = 3;
const GRAVITY_FRAC = 1.65;
const MIN_SPEED_FRAC = 0.75;
const MAX_SPEED_FRAC = 1.55;
const MAX_DRAG_FRAC = 0.3;
const GROUND_Y_FRAC = 0.86;
const ANCHOR_X_FRAC = 0.14;
const ANCHOR_HEIGHT_FRAC = 0.1;
const RIM_Y_FRAC = 0.42;
const RIM_HALF_WIDTH_FRAC = 0.05;
const MIN_HOOP_SCALE = 0.55;
const HOOP_SCALE_DECAY = 0.02;
const BOARD_OFFSET_FRAC = 0.045;
const BOARD_HEIGHT_FRAC = 0.14;
const BOARD_RESTITUTION = 0.55;
const HOOP_X_MIN_FRAC_START = 0.52;
const HOOP_X_MAX_FRAC_START = 0.62;
const HOOP_X_GROWTH_FRAC = 0.012;
const HOOP_X_MIN_FRAC_CAP = 0.72;
const HOOP_X_MAX_FRAC_CAP = 0.88;
const SWISH_POINTS = 30;
const BANK_POINTS = 20;
const COMBO_BONUS = 10;
const TRAIL_MAX_POINTS = 30;
const MAX_FLIGHT_SECONDS = 6;
const OUT_OF_BOUNDS_MARGIN_FRAC = 0.12;

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export class BuzzerBeaterWorld {
  width = 0;
  height = 0;

  anchorX = 0;
  anchorY = 0;
  groundY = 0;
  gravity = 0;
  minSpeed = 0;
  maxSpeed = 0;
  maxDrag = 0;
  outOfBoundsMargin = 0;

  hoop: Hoop;
  ball: Ball | null = null;
  ready = true;

  score = 0;
  lives = START_LIVES;
  combo = 0;
  round = 0;
  isOver = false;

  onShotResolved: ((resolution: ShotResolution) => void) | null = null;

  constructor(width: number, height: number) {
    this.hoop = { x: 0, rimY: 0, rimHalfWidth: 0, boardX: 0, boardTopY: 0, scale: 1 };
    this.resize(width, height);
    this.reset();
  }

  reset(): void {
    this.score = 0;
    this.lives = START_LIVES;
    this.combo = 0;
    this.round = 0;
    this.isOver = false;
    this.ball = null;
    this.ready = true;
    this.hoop = this.spawnHoop();
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const scaleX = this.width > 0 ? width / this.width : 1;
    const scaleY = this.height > 0 ? height / this.height : 1;
    const hasPrevSize = this.width > 0 && this.height > 0;

    this.width = width;
    this.height = height;

    const minDim = Math.min(width, height);
    this.anchorX = width * ANCHOR_X_FRAC;
    this.groundY = height * GROUND_Y_FRAC;
    this.anchorY = this.groundY - minDim * ANCHOR_HEIGHT_FRAC;
    this.gravity = minDim * GRAVITY_FRAC;
    this.minSpeed = minDim * MIN_SPEED_FRAC;
    this.maxSpeed = minDim * MAX_SPEED_FRAC;
    this.maxDrag = minDim * MAX_DRAG_FRAC;
    this.outOfBoundsMargin = minDim * OUT_OF_BOUNDS_MARGIN_FRAC;

    if (this.hoop.rimHalfWidth > 0) {
      this.hoop.rimHalfWidth = minDim * RIM_HALF_WIDTH_FRAC * this.hoop.scale;
    }

    if (hasPrevSize && (scaleX !== 1 || scaleY !== 1)) {
      this.hoop.x *= scaleX;
      this.hoop.rimY *= scaleY;
      this.hoop.boardX *= scaleX;
      this.hoop.boardTopY *= scaleY;
      if (this.ball) {
        this.ball.x *= scaleX;
        this.ball.y *= scaleY;
        for (const point of this.ball.trail) {
          point.x *= scaleX;
          point.y *= scaleY;
        }
      }
    }
  }

  private spawnHoop(): Hoop {
    const minDim = Math.min(this.width, this.height);
    const scale = Math.max(MIN_HOOP_SCALE, 1 - this.round * HOOP_SCALE_DECAY);

    const minXFrac = Math.min(
      HOOP_X_MIN_FRAC_START + this.round * HOOP_X_GROWTH_FRAC,
      HOOP_X_MIN_FRAC_CAP,
    );
    const maxXFrac = Math.min(
      HOOP_X_MAX_FRAC_START + this.round * HOOP_X_GROWTH_FRAC,
      HOOP_X_MAX_FRAC_CAP,
    );
    const x = this.width * randRange(minXFrac, Math.max(maxXFrac, minXFrac + 0.05));
    const rimY = this.height * RIM_Y_FRAC;

    return {
      x,
      rimY,
      rimHalfWidth: minDim * RIM_HALF_WIDTH_FRAC * scale,
      boardX: x + minDim * BOARD_OFFSET_FRAC,
      boardTopY: rimY - minDim * BOARD_HEIGHT_FRAC,
      scale,
    };
  }

  /** ドラッグ量/キー入力から求めた速度ベクトルでボールを放つ。準備中でなければ無視する。 */
  fire(vx: number, vy: number): void {
    if (!this.ready || this.isOver || this.ball) return;
    this.ready = false;
    this.ball = {
      x: this.anchorX,
      y: this.anchorY,
      vx,
      vy,
      age: 0,
      touchedBoard: false,
      trail: [],
    };
  }

  private resolveShot(
    result: ShotResult | null,
    at: { x: number; y: number },
    missReason?: ShotMissReason,
  ): void {
    this.ball = null;

    if (result) {
      const basePoints = result === "swish" ? SWISH_POINTS : BANK_POINTS;
      const points = basePoints + this.combo * COMBO_BONUS;
      this.score += points;
      this.onShotResolved?.({ result, points, combo: this.combo, at });
      this.combo += 1;
      this.round += 1;
      this.hoop = this.spawnHoop();
    } else {
      this.combo = 0;
      this.lives -= 1;
      this.onShotResolved?.({ result: null, points: 0, combo: 0, missReason, at });
      if (this.lives <= 0) {
        this.isOver = true;
      }
    }

    if (!this.isOver) this.ready = true;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    const ball = this.ball;
    if (!ball) return;

    ball.age += deltaSeconds;
    const prevX = ball.x;
    const prevY = ball.y;

    ball.vy += this.gravity * deltaSeconds;
    const nextX = prevX + ball.vx * deltaSeconds;
    const nextY = prevY + ball.vy * deltaSeconds;

    // バックボードとの衝突(この飛行で未判定、かつ的の後ろ側の板の高さ範囲内のみ)。
    let boardT: number | null = null;
    if (!ball.touchedBoard && prevX !== nextX) {
      const t = (this.hoop.boardX - prevX) / (nextX - prevX);
      if (t >= 0 && t <= 1) {
        const crossY = prevY + (nextY - prevY) * t;
        if (crossY >= this.hoop.boardTopY && crossY <= this.hoop.rimY) {
          boardT = t;
        }
      }
    }

    // リングの高さを下向きに通過する瞬間(ゴールの判定面)。
    let rimT: number | null = null;
    if (nextY > prevY && prevY !== nextY) {
      const t = (this.hoop.rimY - prevY) / (nextY - prevY);
      if (t >= 0 && t <= 1) rimT = t;
    }

    // 同一フレーム内で両方起こり得る場合は、時刻(t)が早い方を先に処理する。
    if (boardT !== null && (rimT === null || boardT <= rimT)) {
      const crossY = prevY + (nextY - prevY) * boardT;
      ball.x = this.hoop.boardX - 0.01;
      ball.y = crossY;
      ball.vx = -ball.vx * BOARD_RESTITUTION;
      ball.touchedBoard = true;
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > TRAIL_MAX_POINTS) ball.trail.shift();
      return;
    }

    if (rimT !== null) {
      const crossX = prevX + (nextX - prevX) * rimT;
      const at = { x: crossX, y: this.hoop.rimY };
      if (Math.abs(crossX - this.hoop.x) <= this.hoop.rimHalfWidth) {
        this.resolveShot(ball.touchedBoard ? "bank" : "swish", at);
      } else {
        this.resolveShot(null, at, "wide");
      }
      return;
    }

    ball.x = nextX;
    ball.y = nextY;
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > TRAIL_MAX_POINTS) ball.trail.shift();

    if (ball.y >= this.groundY) {
      this.resolveShot(null, { x: ball.x, y: this.groundY }, "ground");
      return;
    }
    if (ball.x < -this.outOfBoundsMargin || ball.x > this.width + this.outOfBoundsMargin) {
      this.resolveShot(null, { x: ball.x, y: ball.y }, "out");
      return;
    }
    if (ball.age >= MAX_FLIGHT_SECONDS) {
      this.resolveShot(null, { x: ball.x, y: ball.y }, "timeout");
    }
  }
}

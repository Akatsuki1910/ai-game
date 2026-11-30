export type SpinType = "straight" | "hook-left" | "hook-right";

export interface Pin {
  id: number;
  x: number;
  y: number;
  isStanding: boolean;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export type GamePhase = "aiming" | "rolling";

export interface ThrowSettledEvent {
  knockedCount: number;
  isStrike: boolean;
  isGutter: boolean;
  pointsEarned: number;
  combo: number;
}

export interface AimPreview {
  pullX: number;
  pullY: number;
  powerT: number;
}

export const BALL_RADIUS = 13;
export const PIN_RADIUS = 9;
const PIN_SPACING = 40;
const ROW_SPACING = 34;
// 隣接/斜め前方のピンだけを連鎖させるための半径（同列の2つ隣や後方には届かない距離）。
const CHAIN_RADIUS = 46;
const FORWARD_MARGIN = ROW_SPACING * 0.3;
const SETTLE_MARGIN = 20;
// 画面下部に重なるフックボタン列をボールの開始位置が隠さないための固定マージン。
const BALL_START_BOTTOM_MARGIN = 110;
const LANE_MARGIN_RATIO = 0.22;
const BASE_SPEED = 420;
const MIN_SPEED_MULT = 0.75;
const MAX_SPEED_MULT = 1.35;
const MAX_PULL = 110;
const MIN_PULL = 18;
const MAX_LATERAL_PULL = 90;
const LATERAL_SCALE = 1.6;
const BASE_LANE_BREAK_RANGE = 16;
const LANE_BREAK_RANGE_GROWTH = 3.2;
const SPIN_COUNTER_ACCEL = 46;
const POINTS_PER_PIN = 10;
const STRIKE_COMBO_BONUS = 25;
// 低速フレーム（タブ非アクティブからの復帰等）でもピンをすり抜けないよう固定幅で分割する。
const SUBSTEP_SECONDS = 1 / 120;
export const TOTAL_THROWS = 10;
const PIN_ROW_COUNTS = [1, 2, 3, 4] as const;

let nextId = 1;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export class PinAlleyWorld {
  width = 0;
  height = 0;
  phase: GamePhase = "aiming";
  ball: Ball = { x: 0, y: 0, vx: 0, vy: 0 };
  pins: Pin[] = [];
  score = 0;
  throwsUsed = 0;
  combo = 0;
  laneBreak = 0;
  selectedSpin: SpinType = "straight";
  isOver = false;

  onThrowSettled: ((event: ThrowSettledEvent) => void) | null = null;

  private isDragging = false;
  private dragCurrent: { x: number; y: number } | null = null;
  private pinBackRowY = 0;

  constructor(width: number, height: number) {
    this.resize(width, height);
    this.reset();
  }

  get laneLeft(): number {
    return this.width * LANE_MARGIN_RATIO;
  }

  get laneRight(): number {
    return this.width * (1 - LANE_MARGIN_RATIO);
  }

  /** ドラッグ中の引き幅と出力（0〜1）。ドラッグしていなければ null。 */
  get aimPreview(): AimPreview | null {
    if (!this.isDragging || !this.dragCurrent) return null;
    const pullX = clamp(this.dragCurrent.x - this.ball.x, -MAX_LATERAL_PULL, MAX_LATERAL_PULL);
    const pullY = clamp(this.dragCurrent.y - this.ball.y, 0, MAX_PULL);
    return { pullX, pullY, powerT: pullY / MAX_PULL };
  }

  reset(): void {
    this.phase = "aiming";
    this.score = 0;
    this.throwsUsed = 0;
    this.combo = 0;
    this.isOver = false;
    this.selectedSpin = "straight";
    this.isDragging = false;
    this.dragCurrent = null;
    this.ball = this.makeBallAtStart();
    this.rackNewPins();
    this.laneBreak = this.rollLaneBreak();
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const hadSize = this.width > 0 && this.height > 0;
    const scaleX = hadSize ? width / this.width : 1;
    const scaleY = hadSize ? height / this.height : 1;
    if (hadSize) {
      this.ball.vx *= scaleX;
      this.ball.vy *= scaleY;
    }
    this.width = width;
    this.height = height;

    if (this.phase === "rolling" && hadSize) {
      // 投球中は倒れた/立っているピンの状態・ボールの飛行位置を保ちたいので、位置だけ比例移動させる。
      this.ball.x *= scaleX;
      this.ball.y *= scaleY;
      this.pinBackRowY *= scaleY;
      for (const pin of this.pins) {
        pin.x *= scaleX;
        pin.y *= scaleY;
      }
    } else {
      // 構え中（次の投球前）は、ボール開始位置・ピン位置とも比率項と固定px項の混成で
      // 単純な比例スケールが効かないため、新しい画面サイズで作り直す。
      this.ball = this.makeBallAtStart();
      this.rackNewPins();
    }
  }

  /** ボール付近を押した時に呼ぶ。狙いを引き始める。 */
  startAim(x: number, y: number): void {
    if (this.phase !== "aiming" || this.isOver) return;
    this.isDragging = true;
    this.dragCurrent = { x, y };
  }

  updateAim(x: number, y: number): void {
    if (!this.isDragging) return;
    this.dragCurrent = { x, y };
  }

  selectSpin(spin: SpinType): void {
    if (this.phase !== "aiming" || this.isOver) return;
    this.selectedSpin = spin;
  }

  /** 指/マウスを離した時に呼ぶ。引きが十分なら投球、足りなければ構え直しになる。 */
  release(): void {
    if (!this.isDragging || !this.dragCurrent || this.phase !== "aiming" || this.isOver) {
      this.isDragging = false;
      this.dragCurrent = null;
      return;
    }
    const pullX = clamp(this.dragCurrent.x - this.ball.x, -MAX_LATERAL_PULL, MAX_LATERAL_PULL);
    const pullY = clamp(this.dragCurrent.y - this.ball.y, 0, MAX_PULL);
    this.isDragging = false;
    this.dragCurrent = null;
    if (pullY < MIN_PULL) return;

    const powerT = pullY / MAX_PULL;
    const speed = BASE_SPEED * (MIN_SPEED_MULT + (MAX_SPEED_MULT - MIN_SPEED_MULT) * powerT);
    this.ball.vx = -pullX * LATERAL_SCALE;
    this.ball.vy = -speed;
    this.phase = "rolling";
  }

  step(deltaSeconds: number): void {
    if (this.phase !== "rolling") return;
    let remaining = deltaSeconds;
    while (remaining > 0 && this.phase === "rolling") {
      const dt = Math.min(SUBSTEP_SECONDS, remaining);
      remaining -= dt;
      this.advanceBall(dt);
    }
  }

  /**
   * ボールの開始位置。画面下部の操作UI(フックボタン等)は横長の低い画面でも高さが
   * 一定のため、比率だけで決めると短い画面でボールがUIの下に隠れてつかめなくなる。
   * 画面下からの固定オフセットを下限にすることでUIと重ならないようにする。
   */
  private ballStartY(): number {
    return Math.max(this.height * 0.55, this.height - BALL_START_BOTTOM_MARGIN);
  }

  private makeBallAtStart(): Ball {
    return { x: this.width * 0.5, y: this.ballStartY(), vx: 0, vy: 0 };
  }

  private rackNewPins(): void {
    const centerX = this.width * 0.5;
    const headpinY = this.height * 0.34;
    const pins: Pin[] = [];
    PIN_ROW_COUNTS.forEach((count, row) => {
      const y = headpinY - row * ROW_SPACING;
      for (let i = 0; i < count; i++) {
        const offsetIndex = i - (count - 1) / 2;
        pins.push({ id: nextId++, x: centerX + offsetIndex * PIN_SPACING, y, isStanding: true });
      }
    });
    this.pins = pins;
    this.pinBackRowY = headpinY - (PIN_ROW_COUNTS.length - 1) * ROW_SPACING;
  }

  private rollLaneBreak(): number {
    const range = BASE_LANE_BREAK_RANGE + this.throwsUsed * LANE_BREAK_RANGE_GROWTH;
    return (Math.random() * 2 - 1) * range;
  }

  private spinCounterAccel(): number {
    if (this.selectedSpin === "hook-left") return -SPIN_COUNTER_ACCEL;
    if (this.selectedSpin === "hook-right") return SPIN_COUNTER_ACCEL;
    return 0;
  }

  private advanceBall(dt: number): void {
    const lateralAccel = this.laneBreak + this.spinCounterAccel();
    this.ball.vx += lateralAccel * dt;
    this.ball.x += this.ball.vx * dt;
    this.ball.y += this.ball.vy * dt;

    if (this.ball.x - BALL_RADIUS < this.laneLeft || this.ball.x + BALL_RADIUS > this.laneRight) {
      this.settleThrow(true);
      return;
    }

    for (const pin of this.pins) {
      if (!pin.isStanding) continue;
      const dist = Math.hypot(pin.x - this.ball.x, pin.y - this.ball.y);
      if (dist <= BALL_RADIUS + PIN_RADIUS) {
        this.toppleChain(pin);
      }
    }

    if (this.ball.y <= this.pinBackRowY - SETTLE_MARGIN) {
      this.settleThrow(false);
    }
  }

  /** 倒れたピンから前方（よりバックロー側）の近いピンへだけ連鎖的に倒す。 */
  private toppleChain(start: Pin): void {
    const queue: Pin[] = [start];
    start.isStanding = false;
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) continue;
      for (const pin of this.pins) {
        if (!pin.isStanding) continue;
        if (current.y - pin.y <= FORWARD_MARGIN) continue;
        const dist = Math.hypot(pin.x - current.x, pin.y - current.y);
        if (dist <= CHAIN_RADIUS) {
          pin.isStanding = false;
          queue.push(pin);
        }
      }
    }
  }

  private settleThrow(isGutter: boolean): void {
    const knockedCount = isGutter ? 0 : this.pins.filter((pin) => !pin.isStanding).length;
    const isStrike = !isGutter && knockedCount === 10;
    this.combo = isStrike ? this.combo + 1 : 0;
    const pointsEarned =
      knockedCount * POINTS_PER_PIN + (isStrike ? this.combo * STRIKE_COMBO_BONUS : 0);
    this.score += pointsEarned;

    this.onThrowSettled?.({ knockedCount, isStrike, isGutter, pointsEarned, combo: this.combo });

    this.throwsUsed += 1;
    this.phase = "aiming";
    this.ball = this.makeBallAtStart();

    if (this.throwsUsed >= TOTAL_THROWS) {
      this.isOver = true;
      return;
    }

    this.rackNewPins();
    this.laneBreak = this.rollLaneBreak();
    this.selectedSpin = "straight";
  }
}

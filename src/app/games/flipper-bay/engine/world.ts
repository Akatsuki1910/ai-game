import { clamp, closestPointOnSegment, length, scale, sub, type Vec2 } from "./vec2.ts";

export type FlipperSide = "left" | "right";

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  isInPlay: boolean;
  hasExitedLane: boolean;
}

export interface Flipper {
  readonly side: FlipperSide;
  pivotX: number;
  pivotY: number;
  length: number;
  restAngle: number;
  activeAngle: number;
  angle: number;
  angularVelocity: number;
  isActive: boolean;
}

export interface Bumper {
  readonly id: number;
  x: number;
  y: number;
  radius: number;
  flashTimer: number;
}

export interface BumperHitEvent {
  bumper: Bumper;
  points: number;
  multiplier: number;
}

export const START_BALLS = 3;
export const MAX_MULTIPLIER = 5;

const LANE_WIDTH_RATIO = 0.14;
const TOP_ENTRY_RATIO = 0.12;
const FLIPPER_Y_RATIO = 0.84;
const DOCK_MARGIN_RATIO = 0.08;
const BALL_RADIUS_RATIO = 0.035;
const BUMPER_RADIUS_RATIO = 0.065;
const FLIPPER_LENGTH_RATIO = 0.22;
const FLIPPER_THICKNESS_RATIO = 0.02;
const LEFT_PIVOT_X_RATIO = 0.3;
const RIGHT_PIVOT_OFFSET_RATIO = 0.05;

const BUMPER_LAYOUT_RATIOS: ReadonlyArray<{ xRatio: number; yRatio: number }> = [
  { xRatio: 0.32, yRatio: 0.27 },
  { xRatio: 0.55, yRatio: 0.2 },
  { xRatio: 0.44, yRatio: 0.38 },
];

const GRAVITY_RATIO = 5.5;
const LAUNCH_SPEED_RATIO = 3.2;
const LANE_EXIT_KICK_RATIO = 1.3;
const BUMPER_MIN_KICK_RATIO = 1.1;

const RESTITUTION = 0.72;
const FLIPPER_ANGULAR_SPEED = 14; // rad/秒
const FLIPPER_KICK_GAIN = 1.15;
const FLASH_DURATION = 0.18;
const BASE_BUMPER_SCORE = 100;
const PHYSICS_SUBSTEPS = 6;
const PLUNGER_CHARGE_RATE = 1.1; // 0→1 に満ちるまでの速さ(/秒)
const MIN_RELEASE_CHARGE = 0.25; // 軽く触れただけでも最低限は飛び出すようにする

const LEFT_REST_ANGLE = 0.55;
const LEFT_ACTIVE_ANGLE = -0.75;
const RIGHT_REST_ANGLE = Math.PI - 0.55;
const RIGHT_ACTIVE_ANGLE = Math.PI + 0.75;

function createFlipper(side: FlipperSide): Flipper {
  const restAngle = side === "left" ? LEFT_REST_ANGLE : RIGHT_REST_ANGLE;
  return {
    side,
    pivotX: 0,
    pivotY: 0,
    length: 0,
    restAngle,
    activeAngle: side === "left" ? LEFT_ACTIVE_ANGLE : RIGHT_ACTIVE_ANGLE,
    angle: restAngle,
    angularVelocity: 0,
    isActive: false,
  };
}

/**
 * 2枚のフリッパーとバンパー、プランジャー発射レーンを持つシンプルなピンボール盤。
 * 壁は矩形境界 + レーン仕切り(特定のY範囲だけ存在)という単純な形に割り切り、
 * 本物のピンボールのような「プランジャーで打ち上げ→上端で場内へ逸れる→
 * バンパーで跳ね→フリッパーで打ち返す→逃すとドレイン」の流れを再現する。
 */
export class FlipperBayWorld {
  width = 0;
  height = 0;
  ball: Ball;
  bumpers: Bumper[];
  score = 0;
  ballsRemaining = START_BALLS;
  multiplier = 1;
  plungerCharge = 0;
  isBallWaiting = true;
  isOver = false;

  onBumperHit: ((event: BumperHitEvent) => void) | null = null;
  onBallLost: (() => void) | null = null;

  private readonly leftFlipper: Flipper;
  private readonly rightFlipper: Flipper;
  private unit = 0;
  private laneWidth = 0;
  private dividerX = 0;
  private topEntryY = 0;
  private flipperY = 0;
  private launchDockX = 0;
  private launchDockY = 0;
  private gravity = 0;
  private launchSpeed = 0;
  private laneExitKick = 0;
  private bumperMinKick = 0;
  private flipperThickness = 0;

  constructor(width: number, height: number) {
    this.ball = { x: 0, y: 0, vx: 0, vy: 0, radius: 0, isInPlay: false, hasExitedLane: false };
    this.bumpers = BUMPER_LAYOUT_RATIOS.map((_, index) => ({
      id: index + 1,
      x: 0,
      y: 0,
      radius: 0,
      flashTimer: 0,
    }));
    this.leftFlipper = createFlipper("left");
    this.rightFlipper = createFlipper("right");
    this.resize(width, height);
    this.reset();
  }

  get flippers(): readonly Flipper[] {
    return [this.leftFlipper, this.rightFlipper];
  }

  reset(): void {
    this.score = 0;
    this.ballsRemaining = START_BALLS;
    this.multiplier = 1;
    this.isOver = false;
    this.plungerCharge = 0;
    for (const bumper of this.bumpers) bumper.flashTimer = 0;
    for (const flipper of this.flippers) {
      flipper.isActive = false;
      flipper.angle = flipper.restAngle;
      flipper.angularVelocity = 0;
    }
    this.dockBall();
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    if (this.width > 0 && this.height > 0 && this.ball.isInPlay) {
      const scaleX = width / this.width;
      const scaleY = height / this.height;
      this.ball.x *= scaleX;
      this.ball.y *= scaleY;
      this.ball.vx *= scaleX;
      this.ball.vy *= scaleY;
    }
    this.width = width;
    this.height = height;
    this.unit = Math.min(width, height);
    this.recomputeLayout();
    if (!this.ball.isInPlay) this.dockBall();
  }

  setFlipperActive(side: FlipperSide, isActive: boolean): void {
    if (this.isOver) return;
    const flipper = side === "left" ? this.leftFlipper : this.rightFlipper;
    flipper.isActive = isActive;
  }

  chargePlunger(deltaSeconds: number): void {
    if (this.isOver || !this.isBallWaiting) return;
    this.plungerCharge = clamp(this.plungerCharge + PLUNGER_CHARGE_RATE * deltaSeconds, 0, 1);
  }

  releasePlunger(): void {
    if (this.isOver || !this.isBallWaiting) return;
    const usedCharge = Math.max(this.plungerCharge, MIN_RELEASE_CHARGE);
    this.ball.vx = 0;
    this.ball.vy = -this.launchSpeed * usedCharge;
    this.ball.isInPlay = true;
    this.ball.hasExitedLane = false;
    this.isBallWaiting = false;
    this.plungerCharge = 0;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    for (const flipper of this.flippers) {
      const target = flipper.isActive ? flipper.activeAngle : flipper.restAngle;
      const maxStep = FLIPPER_ANGULAR_SPEED * deltaSeconds;
      const move = clamp(target - flipper.angle, -maxStep, maxStep);
      flipper.angularVelocity = deltaSeconds > 0 ? move / deltaSeconds : 0;
      flipper.angle += move;
    }

    for (const bumper of this.bumpers) {
      bumper.flashTimer = Math.max(0, bumper.flashTimer - deltaSeconds);
    }

    if (!this.ball.isInPlay) return;

    const substepDt = deltaSeconds / PHYSICS_SUBSTEPS;
    for (let i = 0; i < PHYSICS_SUBSTEPS; i++) {
      this.integrateBall(substepDt);
      this.resolveBoundsCollision();
      this.resolveLaneDividerCollision();
      this.resolveFlipperCollisions();
      this.resolveBumperCollisions();
      this.resolveLaneExit();
    }

    if (this.ball.y - this.ball.radius > this.height) {
      this.loseLife();
    }
  }

  private recomputeLayout(): void {
    const { width, height, unit } = this;
    this.laneWidth = width * LANE_WIDTH_RATIO;
    this.dividerX = width - this.laneWidth;
    this.topEntryY = height * TOP_ENTRY_RATIO;
    this.flipperY = height * FLIPPER_Y_RATIO;
    this.launchDockX = this.dividerX + this.laneWidth / 2;
    this.launchDockY = height - unit * DOCK_MARGIN_RATIO;

    this.gravity = unit * GRAVITY_RATIO;
    this.launchSpeed = unit * LAUNCH_SPEED_RATIO;
    this.laneExitKick = unit * LANE_EXIT_KICK_RATIO;
    this.bumperMinKick = unit * BUMPER_MIN_KICK_RATIO;
    this.flipperThickness = unit * FLIPPER_THICKNESS_RATIO;

    this.ball.radius = unit * BALL_RADIUS_RATIO;

    const bumperRadius = unit * BUMPER_RADIUS_RATIO;
    this.bumpers.forEach((bumper, index) => {
      const ratios = BUMPER_LAYOUT_RATIOS[index];
      bumper.x = width * ratios.xRatio;
      bumper.y = height * ratios.yRatio;
      bumper.radius = bumperRadius;
    });

    const flipperLength = unit * FLIPPER_LENGTH_RATIO;
    this.leftFlipper.pivotX = width * LEFT_PIVOT_X_RATIO;
    this.leftFlipper.pivotY = this.flipperY;
    this.leftFlipper.length = flipperLength;

    this.rightFlipper.pivotX = this.dividerX - unit * RIGHT_PIVOT_OFFSET_RATIO;
    this.rightFlipper.pivotY = this.flipperY;
    this.rightFlipper.length = flipperLength;
  }

  private dockBall(): void {
    this.ball.x = this.launchDockX;
    this.ball.y = this.launchDockY;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.isInPlay = false;
    this.ball.hasExitedLane = false;
    this.isBallWaiting = true;
  }

  private integrateBall(dt: number): void {
    this.ball.vy += this.gravity * dt;
    this.ball.x += this.ball.vx * dt;
    this.ball.y += this.ball.vy * dt;
  }

  private resolveBoundsCollision(): void {
    const ball = this.ball;
    if (ball.x < ball.radius) {
      ball.x = ball.radius;
      ball.vx = Math.abs(ball.vx) * RESTITUTION;
    } else if (ball.x > this.width - ball.radius) {
      ball.x = this.width - ball.radius;
      ball.vx = -Math.abs(ball.vx) * RESTITUTION;
    }
    if (ball.y < ball.radius) {
      ball.y = ball.radius;
      ball.vy = Math.abs(ball.vy) * RESTITUTION;
    }
  }

  /** レーン仕切りは発射レーンと本体フィールドを分けるが、フリッパー帯より下には存在しない。 */
  private resolveLaneDividerCollision(): void {
    const ball = this.ball;
    if (ball.y < this.topEntryY || ball.y > this.flipperY) return;
    if (ball.x < this.dividerX) {
      if (ball.x + ball.radius > this.dividerX) {
        ball.x = this.dividerX - ball.radius;
        ball.vx = -Math.abs(ball.vx) * RESTITUTION;
      }
    } else if (ball.x - ball.radius < this.dividerX) {
      ball.x = this.dividerX + ball.radius;
      ball.vx = Math.abs(ball.vx) * RESTITUTION;
    }
  }

  /** レーン上端まで打ち上がったら、本物の湾曲レールの代わりに一度だけ場内へ蹴り出す。 */
  private resolveLaneExit(): void {
    const ball = this.ball;
    if (!ball.hasExitedLane && ball.x > this.dividerX && ball.y <= this.topEntryY) {
      ball.vx -= this.laneExitKick;
      ball.hasExitedLane = true;
    }
  }

  private resolveFlipperCollisions(): void {
    const ball = this.ball;
    const ballPos: Vec2 = { x: ball.x, y: ball.y };
    for (const flipper of this.flippers) {
      const pivot: Vec2 = { x: flipper.pivotX, y: flipper.pivotY };
      const tip: Vec2 = {
        x: flipper.pivotX + flipper.length * Math.cos(flipper.angle),
        y: flipper.pivotY + flipper.length * Math.sin(flipper.angle),
      };
      const closest = closestPointOnSegment(ballPos, pivot, tip);
      const offset = sub(ballPos, closest);
      const dist = length(offset);
      const minDist = ball.radius + this.flipperThickness;
      if (dist >= minDist || dist <= 0) continue;

      const normal = scale(offset, 1 / dist);
      const overlap = minDist - dist;
      ball.x += normal.x * overlap;
      ball.y += normal.y * overlap;
      ballPos.x = ball.x;
      ballPos.y = ball.y;

      const normalVelocity = ball.vx * normal.x + ball.vy * normal.y;
      if (normalVelocity < 0) {
        ball.vx -= normal.x * normalVelocity * (1 + RESTITUTION);
        ball.vy -= normal.y * normalVelocity * (1 + RESTITUTION);
      }

      // 回転するフリッパー上の接触点が持つ接線速度 (ω × r) をそのままボールへ伝える。
      const r = sub(closest, pivot);
      ball.vx += -r.y * flipper.angularVelocity * FLIPPER_KICK_GAIN;
      ball.vy += r.x * flipper.angularVelocity * FLIPPER_KICK_GAIN;
    }
  }

  private resolveBumperCollisions(): void {
    const ball = this.ball;
    for (const bumper of this.bumpers) {
      const dx = ball.x - bumper.x;
      const dy = ball.y - bumper.y;
      const dist = Math.hypot(dx, dy);
      const minDist = ball.radius + bumper.radius;
      if (dist >= minDist || dist <= 0) continue;

      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;
      ball.x += nx * overlap;
      ball.y += ny * overlap;

      const speed = Math.max(Math.hypot(ball.vx, ball.vy), this.bumperMinKick);
      ball.vx = nx * speed;
      ball.vy = ny * speed;

      bumper.flashTimer = FLASH_DURATION;
      this.multiplier = Math.min(MAX_MULTIPLIER, this.multiplier + 0.5);
      const points = Math.round(BASE_BUMPER_SCORE * this.multiplier);
      this.score += points;
      this.onBumperHit?.({ bumper, points, multiplier: this.multiplier });
    }
  }

  private loseLife(): void {
    this.ballsRemaining -= 1;
    this.multiplier = 1;
    this.onBallLost?.();
    if (this.ballsRemaining <= 0) {
      this.isOver = true;
      this.ball.isInPlay = false;
    } else {
      this.dockBall();
    }
  }
}

import { getEffectiveTimeLimit, levels, type MazeLevel } from "./levels.ts";
import { type BallState, clampToBounds, isWithinCircle, resolveWallCollision } from "./physics.ts";

export type RunStatus = "rolling" | "fell" | "cleared" | "gameover";

export const BALL_RADIUS = 0.35;
export const TILT_ACCEL = 7;
export const FRICTION = 1.1;
export const START_LIVES = 3;
export const FALL_PAUSE_SECONDS = 0.6;
export const CLEAR_PAUSE_SECONDS = 0.8;
export const SCORE_PER_CLEAR = 100;
export const TIME_BONUS_PER_SECOND = 10;

/**
 * トレイを傾けて玉を転がす迷路の進行状態。
 * 物理はこのクラスの中だけで完結し、React/pixi/threeに一切依存しない。
 */
export class PlankMazeWorld {
  levelIndex = 0;
  ball: BallState;
  status: RunStatus = "rolling";
  lives = START_LIVES;
  score = 0;
  elapsedInLevel = 0;
  transitionTimer = 0;
  tiltX = 0;
  tiltY = 0;

  constructor() {
    this.ball = this.spawnBall();
  }

  get level(): MazeLevel {
    return levels[this.levelIndex % levels.length];
  }

  get loopCount(): number {
    return Math.floor(this.levelIndex / levels.length);
  }

  get levelNumber(): number {
    return (this.levelIndex % levels.length) + 1;
  }

  get timeLimitSeconds(): number {
    return getEffectiveTimeLimit(this.level, this.loopCount);
  }

  get timeRemaining(): number {
    return Math.max(0, this.timeLimitSeconds - this.elapsedInLevel);
  }

  get isOver(): boolean {
    return this.status === "gameover";
  }

  private spawnBall(): BallState {
    const { start } = this.level;
    return { x: start.x, y: start.y, vx: 0, vy: 0 };
  }

  /** -1..1 に正規化されたトレイの傾き方向を設定する。 */
  setTilt(x: number, y: number): void {
    const len = Math.hypot(x, y);
    if (len > 1) {
      this.tiltX = x / len;
      this.tiltY = y / len;
    } else {
      this.tiltX = x;
      this.tiltY = y;
    }
  }

  reset(): void {
    this.levelIndex = 0;
    this.lives = START_LIVES;
    this.score = 0;
    this.elapsedInLevel = 0;
    this.transitionTimer = 0;
    this.status = "rolling";
    this.tiltX = 0;
    this.tiltY = 0;
    this.ball = this.spawnBall();
  }

  step(deltaSeconds: number): void {
    if (this.status === "gameover") return;

    if (this.status === "fell" || this.status === "cleared") {
      this.advanceTransition(deltaSeconds);
      return;
    }

    this.stepRolling(deltaSeconds);
  }

  private advanceTransition(deltaSeconds: number): void {
    this.transitionTimer -= deltaSeconds;
    if (this.transitionTimer > 0) return;

    if (this.status === "cleared") {
      this.levelIndex += 1;
      this.elapsedInLevel = 0;
      this.ball = this.spawnBall();
      this.status = "rolling";
      return;
    }

    // "fell" からの復帰
    if (this.lives > 0) {
      this.elapsedInLevel = 0;
      this.ball = this.spawnBall();
      this.status = "rolling";
    } else {
      this.status = "gameover";
    }
  }

  private stepRolling(deltaSeconds: number): void {
    const level = this.level;
    this.elapsedInLevel += deltaSeconds;

    const ax = this.tiltX * TILT_ACCEL;
    const ay = this.tiltY * TILT_ACCEL;
    const damping = Math.exp(-FRICTION * deltaSeconds);
    const vx = (this.ball.vx + ax * deltaSeconds) * damping;
    const vy = (this.ball.vy + ay * deltaSeconds) * damping;
    const x = this.ball.x + vx * deltaSeconds;
    const y = this.ball.y + vy * deltaSeconds;

    let ball: BallState = clampToBounds(
      { x, y, vx, vy },
      BALL_RADIUS,
      level.boundsWidth,
      level.boundsHeight,
    );
    for (const wall of level.walls) {
      ball = resolveWallCollision(ball, BALL_RADIUS, wall);
    }
    this.ball = ball;

    for (const hole of level.holes) {
      if (isWithinCircle(ball.x, ball.y, hole, hole.radius)) {
        this.triggerFall();
        return;
      }
    }

    if (isWithinCircle(ball.x, ball.y, level.goal, level.goal.radius)) {
      this.triggerClear();
      return;
    }

    if (this.elapsedInLevel >= this.timeLimitSeconds) {
      this.triggerFall();
    }
  }

  private triggerFall(): void {
    this.lives -= 1;
    this.status = "fell";
    this.transitionTimer = FALL_PAUSE_SECONDS;
  }

  private triggerClear(): void {
    const bonus = Math.round(this.timeRemaining * TIME_BONUS_PER_SECOND);
    this.score += SCORE_PER_CLEAR + bonus;
    this.status = "cleared";
    this.transitionTimer = CLEAR_PAUSE_SECONDS;
  }
}

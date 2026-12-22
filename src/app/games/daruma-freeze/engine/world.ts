export type Phase = "green" | "turning" | "red";

export interface CaughtEvent {
  livesRemaining: number;
}

export interface RoundClearedEvent {
  round: number;
  score: number;
}

/** 1秒あたりの最大移動速度(進行距離の単位/秒)。 */
const MAX_SPEED = 5;
/** 長押し中(かつ赤信号でない間)の加速度。 */
const ACCELERATION = 9;
/** 手を離した時、あるいは赤信号中にかかる減速度。 */
const FRICTION_DECEL = 10;
/** 赤信号中にこの速さを上回っていると見つかったと判定する。 */
const CATCH_VELOCITY_EPSILON = 0.4;

const BASE_GOAL_DISTANCE = 32;
const GOAL_DISTANCE_INCREMENT = 5;
const MAX_GOAL_DISTANCE = 60;

const GREEN_MIN_BASE = 1;
const GREEN_MAX_BASE = 2.6;
const GREEN_MIN_FLOOR = 0.5;
const GREEN_MAX_FLOOR = 1.2;
const GREEN_SHRINK_PER_ROUND = 0.06;

const TURNING_DURATION_BASE = 0.6;
const TURNING_DURATION_FLOOR = 0.22;
const TURNING_SHRINK_PER_ROUND = 0.03;

const RED_MIN_BASE = 0.8;
const RED_MAX_BASE = 1.6;
const RED_MIN_CAP = 1.4;
const RED_MAX_CAP = 2.4;
const RED_GROWTH_PER_ROUND = 0.05;

export const START_LIVES = 3;
export const SCORE_UNIT_MULTIPLIER = 10;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function randomInRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function goalDistanceForRound(round: number): number {
  return Math.min(MAX_GOAL_DISTANCE, BASE_GOAL_DISTANCE + (round - 1) * GOAL_DISTANCE_INCREMENT);
}

function greenRangeForRound(round: number): { min: number; max: number } {
  const min = Math.max(GREEN_MIN_FLOOR, GREEN_MIN_BASE - (round - 1) * GREEN_SHRINK_PER_ROUND);
  const max = Math.max(
    GREEN_MAX_FLOOR,
    GREEN_MAX_BASE - (round - 1) * GREEN_SHRINK_PER_ROUND * 1.6,
  );
  return { min, max: Math.max(min, max) };
}

function turningDurationForRound(round: number): number {
  return Math.max(
    TURNING_DURATION_FLOOR,
    TURNING_DURATION_BASE - (round - 1) * TURNING_SHRINK_PER_ROUND,
  );
}

function redRangeForRound(round: number): { min: number; max: number } {
  const min = Math.min(RED_MIN_CAP, RED_MIN_BASE + (round - 1) * RED_GROWTH_PER_ROUND);
  const max = Math.min(RED_MAX_CAP, RED_MAX_BASE + (round - 1) * RED_GROWTH_PER_ROUND * 1.3);
  return { min, max: Math.max(min, max) };
}

/**
 * Daruma Freeze のゲームロジック。「だるまさんがころんだ」風に、だるまが背を向けている
 * 間(green)だけ長押しで前進できる。背を向けたまま振り向く前兆(turning)を挟んで正面を向く
 * (red)と、動いたまま(速度が {@link CATCH_VELOCITY_EPSILON} を超えたまま)でいると
 * 見つかってライフを失い、距離は振り出しに戻る。ゴールまで辿り着くとラウンドが進み、
 * 次のラウンドは距離が伸び、信号の周期もより厳しくなる。
 */
export class DarumaFreezeWorld {
  distance = 0;
  velocity = 0;
  isHolding = false;

  phase: Phase = "green";
  phaseRemaining = 0;
  phaseDurationTotal = 0;

  round = 1;
  goalDistance = BASE_GOAL_DISTANCE;
  /** 現在のラウンドで到達した最大距離(高水準点)。見つかって振り出しに戻ってもスコアは減らない。 */
  bestDistanceThisRound = 0;
  /** クリア済みラウンドの距離の合計。 */
  completedDistanceTotal = 0;

  lives = START_LIVES;
  isOver = false;

  onCaught: ((event: CaughtEvent) => void) | null = null;
  onRoundCleared: ((event: RoundClearedEvent) => void) | null = null;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.distance = 0;
    this.velocity = 0;
    this.isHolding = false;

    this.round = 1;
    this.goalDistance = goalDistanceForRound(this.round);
    this.bestDistanceThisRound = 0;
    this.completedDistanceTotal = 0;

    this.lives = START_LIVES;
    this.isOver = false;

    this.enterPhase("green");
  }

  get score(): number {
    return Math.floor(
      (this.completedDistanceTotal + this.bestDistanceThisRound) * SCORE_UNIT_MULTIPLIER,
    );
  }

  get progressRatio(): number {
    return this.goalDistance > 0 ? clamp(this.distance / this.goalDistance, 0, 1) : 0;
  }

  /** 長押しを開始する。実際に前進するのは信号がredでない間だけ。 */
  startRunning(): void {
    if (this.isOver) return;
    this.isHolding = true;
  }

  /** 長押しをやめる。 */
  stopRunning(): void {
    this.isHolding = false;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    this.phaseRemaining -= deltaSeconds;
    if (this.phaseRemaining <= 0) this.advancePhase();

    const canAccelerate = this.isHolding && this.phase !== "red";
    if (canAccelerate) {
      this.velocity = Math.min(MAX_SPEED, this.velocity + ACCELERATION * deltaSeconds);
    } else {
      this.velocity = Math.max(0, this.velocity - FRICTION_DECEL * deltaSeconds);
    }

    if (this.phase === "red" && this.velocity > CATCH_VELOCITY_EPSILON) {
      this.handleCaught();
      return;
    }

    this.distance = clamp(this.distance + this.velocity * deltaSeconds, 0, this.goalDistance);
    this.bestDistanceThisRound = Math.max(this.bestDistanceThisRound, this.distance);

    if (this.distance >= this.goalDistance) {
      this.handleRoundCleared();
    }
  }

  private advancePhase(): void {
    if (this.phase === "green") {
      this.enterPhase("turning");
    } else if (this.phase === "turning") {
      this.enterPhase("red");
    } else {
      this.enterPhase("green");
    }
  }

  private enterPhase(phase: Phase): void {
    this.phase = phase;
    if (phase === "green") {
      const { min, max } = greenRangeForRound(this.round);
      this.phaseRemaining = randomInRange(min, max);
    } else if (phase === "turning") {
      this.phaseRemaining = turningDurationForRound(this.round);
    } else {
      const { min, max } = redRangeForRound(this.round);
      this.phaseRemaining = randomInRange(min, max);
    }
    this.phaseDurationTotal = this.phaseRemaining;
  }

  private handleCaught(): void {
    this.distance = 0;
    this.velocity = 0;
    this.lives -= 1;
    this.enterPhase("green");
    this.onCaught?.({ livesRemaining: this.lives });

    if (this.lives <= 0) {
      this.isOver = true;
    }
  }

  private handleRoundCleared(): void {
    this.completedDistanceTotal += this.goalDistance;
    this.round += 1;
    this.goalDistance = goalDistanceForRound(this.round);
    this.distance = 0;
    this.bestDistanceThisRound = 0;
    this.velocity = 0;
    this.enterPhase("green");
    this.onRoundCleared?.({ round: this.round, score: this.score });
  }
}

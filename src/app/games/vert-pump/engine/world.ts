export type TrickDirection = "up" | "down" | "left" | "right";

export interface TrickAttempt {
  readonly sequence: readonly TrickDirection[];
  progress: number;
  isFailed: boolean;
}

export interface LandedEvent {
  isCompleted: boolean;
  points: number;
  combo: number;
}

export interface BailedEvent {
  livesRemaining: number;
}

const TRICK_DIRECTIONS: readonly TrickDirection[] = ["up", "down", "left", "right"] as const;

/** 復元力の強さ(角振動数の2乗)。ハーフパイプの壁の急さに相当する。 */
const RESTORING_STIFFNESS = 5.3;
/** 1秒あたりの速度減衰率。ポンピングしないと徐々に振れ幅が小さくなる。 */
const DAMPING_PER_SECOND = 0.35;
/** 中央からこの範囲内にいる間だけポンプが有効になる。 */
export const PUMP_WINDOW = 0.25;
const PUMP_COOLDOWN_SECONDS = 0.3;
/** ポンプ成功1回ごとに加算される速度(進行方向への固定インパルス)。 */
const PUMP_IMPULSE = 1.1;
const VELOCITY_EPSILON = 1e-4;

const BASE_AIR_TIME_SECONDS = 0.4;
const AIR_TIME_PER_OVERSHOOT = 1;
const MAX_AIR_TIME_SECONDS = 1.5;
const MAX_OVERSHOOT = 0.6;
const LANDING_AMPLITUDE_RETAIN = 0.85;
const MIN_LANDING_AMPLITUDE = 0.15;
export const MAX_AMPLITUDE = 1;

export const MAX_MISSED_CYCLES = 3;
/** ベイル(落下)後に最低限また漕ぎ出せるように与える初速。 */
const RECOVERY_VELOCITY = 1.3;

const BASE_TRICK_POINTS = 70;
const MAX_COMBO_STEPS = 8;
const COMBO_MULTIPLIER_STEP = 0.2;
const MAX_TRICK_LENGTH = 3;

const LEVEL_UP_SCORE = 250;
const REQUIRED_AMPLITUDE_BASE = 0.76;
const REQUIRED_AMPLITUDE_PER_LEVEL = 0.015;
const REQUIRED_AMPLITUDE_MAX = 0.93;

const START_LIVES = 3;
const START_POSITION = 0.35;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function randomTrickSequence(length: number): TrickDirection[] {
  const sequence: TrickDirection[] = [];
  for (let i = 0; i < length; i++) {
    sequence.push(TRICK_DIRECTIONS[Math.floor(Math.random() * TRICK_DIRECTIONS.length)]);
  }
  return sequence;
}

function trickLengthForLevel(level: number): number {
  return Math.min(MAX_TRICK_LENGTH, 1 + Math.floor((level - 1) / 2));
}

function levelForScore(score: number): number {
  return 1 + Math.floor(score / LEVEL_UP_SCORE);
}

function requiredAmplitudeForLevel(level: number): number {
  return Math.min(
    REQUIRED_AMPLITUDE_MAX,
    REQUIRED_AMPLITUDE_BASE + REQUIRED_AMPLITUDE_PER_LEVEL * (level - 1),
  );
}

/**
 * Vert Pump のゲームロジック。
 *
 * ハーフパイプを単振動(SHM)として単純化してモデル化する。`position` はランプの中央を0、
 * 左右の縁(リップ)を ±1 とした正規化座標で、復元力 `-K * position` と減衰だけで
 * 自然に往復し続ける。プレイヤーは中央付近を通過する瞬間に {@link pump} を呼ぶことで
 * 速度(=振れ幅)を増幅でき、リップを越えると宙に浮いて(`isAirborne`)トリックの
 * 入力を受け付ける。振れ幅が要求値を満たせないまま往復を繰り返すとベイル(落下)し、
 * ライフを失う。
 */
export class VertPumpWorld {
  position = 0;
  velocity = 0;
  private lastDirection: 1 | -1 = 1;
  pumpCooldownRemaining = 0;

  isAirborne = false;
  airSide: 1 | -1 = 1;
  airTimeRemaining = 0;
  airTimeTotal = 0;
  trick: TrickAttempt | null = null;
  /** 空中にいる間、描画側がジャンプの高さを決めるのに使う越えた量。 */
  airOvershoot = 0;

  missedCycleStreak = 0;
  lastPeakAmplitude = 0;
  requiredAmplitude = REQUIRED_AMPLITUDE_BASE;

  score = 0;
  combo = 0;
  maxCombo = 0;
  lives = START_LIVES;
  level = 1;
  isOver = false;

  onLanded: ((event: LandedEvent) => void) | null = null;
  onBailed: ((event: BailedEvent) => void) | null = null;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.position = START_POSITION;
    this.velocity = 0;
    this.lastDirection = 1;
    this.pumpCooldownRemaining = 0;

    this.isAirborne = false;
    this.airSide = 1;
    this.airTimeRemaining = 0;
    this.airTimeTotal = 0;
    this.trick = null;
    this.airOvershoot = 0;

    this.missedCycleStreak = 0;
    this.lastPeakAmplitude = START_POSITION;
    this.level = 1;
    this.requiredAmplitude = requiredAmplitudeForLevel(this.level);

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.lives = START_LIVES;
    this.isOver = false;
  }

  /** 中央付近を通過する瞬間に呼ぶ。有効なタイミングだったら true を返す。 */
  pump(): boolean {
    if (this.isOver || this.isAirborne) return false;
    if (this.pumpCooldownRemaining > 0) return false;
    if (Math.abs(this.position) > PUMP_WINDOW) return false;

    const direction = this.lastDirection;
    this.velocity = direction * (Math.abs(this.velocity) + PUMP_IMPULSE);
    this.pumpCooldownRemaining = PUMP_COOLDOWN_SECONDS;
    return true;
  }

  /** 空中でトリックの方向入力を行う。期待する方向と一致したら true を返す。 */
  trickInput(direction: TrickDirection): boolean {
    if (!this.isAirborne || !this.trick || this.trick.isFailed) return false;
    const expected = this.trick.sequence[this.trick.progress];
    if (expected === direction) {
      this.trick.progress += 1;
      return true;
    }
    this.trick.isFailed = true;
    return false;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    if (this.pumpCooldownRemaining > 0) {
      this.pumpCooldownRemaining = Math.max(0, this.pumpCooldownRemaining - deltaSeconds);
    }

    if (this.isAirborne) {
      this.airTimeRemaining = Math.max(0, this.airTimeRemaining - deltaSeconds);
      if (this.airTimeRemaining <= 0) this.land();
      return;
    }

    const previousVelocity = this.velocity;
    const acceleration = -RESTORING_STIFFNESS * this.position;
    let nextVelocity = previousVelocity + acceleration * deltaSeconds;
    nextVelocity *= Math.max(0, 1 - DAMPING_PER_SECOND * deltaSeconds);

    if (Math.abs(nextVelocity) > VELOCITY_EPSILON) {
      this.lastDirection = nextVelocity > 0 ? 1 : -1;
    }

    if (
      previousVelocity !== 0 &&
      nextVelocity !== 0 &&
      Math.sign(previousVelocity) !== Math.sign(nextVelocity)
    ) {
      this.registerGroundedPeak(Math.abs(this.position));
    }

    this.velocity = nextVelocity;
    this.position += this.velocity * deltaSeconds;

    if (Math.abs(this.position) >= 1) {
      this.enterAirborne();
    }
  }

  private registerGroundedPeak(peak: number): void {
    this.lastPeakAmplitude = peak;
    if (peak < this.requiredAmplitude) {
      this.missedCycleStreak += 1;
      if (this.missedCycleStreak >= MAX_MISSED_CYCLES) {
        this.bail();
      }
    } else {
      this.missedCycleStreak = 0;
    }
  }

  private bail(): void {
    this.lives -= 1;
    this.missedCycleStreak = 0;
    this.combo = 0;
    this.onBailed?.({ livesRemaining: this.lives });

    if (this.lives <= 0) {
      this.isOver = true;
      return;
    }

    this.position = 0;
    this.velocity = RECOVERY_VELOCITY * this.lastDirection;
  }

  private enterAirborne(): void {
    const side: 1 | -1 = this.position > 0 ? 1 : -1;
    const overshoot = clamp(Math.abs(this.position) - 1, 0, MAX_OVERSHOOT);

    this.isAirborne = true;
    this.airSide = side;
    this.airOvershoot = overshoot;
    this.airTimeTotal = clamp(
      BASE_AIR_TIME_SECONDS + overshoot * AIR_TIME_PER_OVERSHOOT,
      BASE_AIR_TIME_SECONDS,
      MAX_AIR_TIME_SECONDS,
    );
    this.airTimeRemaining = this.airTimeTotal;
    this.missedCycleStreak = 0;

    const length = trickLengthForLevel(this.level);
    this.trick = { sequence: randomTrickSequence(length), progress: 0, isFailed: false };
  }

  private land(): void {
    const trick = this.trick;
    const sequenceLength = trick?.sequence.length ?? 0;
    const isCompleted =
      !!trick && !trick.isFailed && sequenceLength > 0 && trick.progress >= sequenceLength;

    let points = 0;
    if (isCompleted) {
      const multiplier = 1 + Math.min(MAX_COMBO_STEPS, this.combo) * COMBO_MULTIPLIER_STEP;
      points = Math.round(BASE_TRICK_POINTS * sequenceLength * multiplier);
      this.score += points;
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
    } else {
      this.combo = 0;
    }

    this.level = levelForScore(this.score);
    this.requiredAmplitude = requiredAmplitudeForLevel(this.level);

    const landingAmplitude = clamp(
      (1 + this.airOvershoot) * LANDING_AMPLITUDE_RETAIN,
      MIN_LANDING_AMPLITUDE,
      MAX_AMPLITUDE,
    );
    this.position = this.airSide * landingAmplitude;
    this.velocity = 0;
    this.isAirborne = false;
    this.airTimeRemaining = 0;
    this.trick = null;

    this.onLanded?.({ isCompleted, points, combo: this.combo });
  }
}

export type ShellPhase = "ready" | "charging" | "flying";

export type ShellFailReason = "offTarget" | "dud";

export interface ShellLaunchedEvent {
  power: number;
}

export interface BurstSuccessEvent {
  points: number;
  precision: number;
  combo: number;
}

export interface ShellFailedEvent {
  reason: ShellFailReason;
  shellsRemaining: number;
}

const GRAVITY_BASE = 1.4;
const GRAVITY_GROWTH_PER_ROUND = 0.05;
const GRAVITY_MAX = 2.4;

const MIN_POWER = 0.6;
const MAX_POWER = 1.8;
const MAX_CHARGE_SECONDS = 1.1;

const BAND_WIDTH_BASE = 0.22;
const BAND_WIDTH_DECAY_PER_ROUND = 0.015;
const BAND_WIDTH_MIN = 0.09;
const BAND_CENTER_MIN = 0.25;
const BAND_CENTER_MAX = 0.55;

const BASE_POINTS = 50;
const COMBO_BONUS_PER_STREAK = 6;
const MAX_COMBO_BONUS = 60;

export const START_SHELLS = 6;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function lerp(from: number, to: number, ratio: number): number {
  return from + (to - from) * ratio;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function gravityForRound(round: number): number {
  return Math.min(GRAVITY_MAX, GRAVITY_BASE + (round - 1) * GRAVITY_GROWTH_PER_ROUND);
}

function bandWidthForRound(round: number): number {
  return Math.max(BAND_WIDTH_MIN, BAND_WIDTH_BASE - (round - 1) * BAND_WIDTH_DECAY_PER_ROUND);
}

/**
 * 打ち上げた花火玉の高さを読み、ターゲット帯(bandMin〜bandMax)の中で起爆させ続ける
 * リアルタイム・タイミングパズルの純粋ロジック層。React / pixi.js には依存しない。
 * 高さは画面サイズに依存しない正規化値(0=発射台、理論上の最大到達高度はおよそ0.8前後)で表す。
 */
export class HanabiBloomWorld {
  phase: ShellPhase = "ready";
  score = 0;
  combo = 0;
  round = 1;
  shellsRemaining = START_SHELLS;
  isOver = false;

  chargeSeconds = 0;
  launchPower = 0;
  elapsedFlightSeconds = 0;
  height = 0;
  velocity = 0;
  gravity = gravityForRound(1);
  bandMin = 0;
  bandMax = 0;

  onShellLaunched: ((event: ShellLaunchedEvent) => void) | null = null;
  onBurstSuccess: ((event: BurstSuccessEvent) => void) | null = null;
  onShellFailed: ((event: ShellFailedEvent) => void) | null = null;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.phase = "ready";
    this.score = 0;
    this.combo = 0;
    this.round = 1;
    this.shellsRemaining = START_SHELLS;
    this.isOver = false;
    this.chargeSeconds = 0;
    this.launchPower = 0;
    this.elapsedFlightSeconds = 0;
    this.height = 0;
    this.velocity = 0;
    this.prepareBand();
  }

  get chargeRatio(): number {
    return clamp(this.chargeSeconds / MAX_CHARGE_SECONDS, 0, 1);
  }

  /** ポインタ押下/Enter押下の開始。発射台で待機中のときだけ、ためを開始する。 */
  startCharging(): void {
    if (this.isOver || this.phase !== "ready") return;
    this.phase = "charging";
    this.chargeSeconds = 0;
  }

  /** ポインタ/Enterを離した瞬間。ためた時間に応じた威力で花火玉を打ち上げる。 */
  releaseCharge(): void {
    if (this.isOver || this.phase !== "charging") return;
    this.launchPower = lerp(MIN_POWER, MAX_POWER, this.chargeRatio);
    this.phase = "flying";
    this.elapsedFlightSeconds = 0;
    this.height = 0;
    this.velocity = this.launchPower;
    this.onShellLaunched?.({ power: this.launchPower });
  }

  /** 飛行中の花火玉を起爆させる。ターゲット帯に入っていれば成功、外れていれば失敗。 */
  attemptDetonate(): void {
    if (this.isOver || this.phase !== "flying") return;
    const isHit = this.height >= this.bandMin && this.height <= this.bandMax;
    if (isHit) {
      this.resolveSuccess();
    } else {
      this.resolveFailure("offTarget");
    }
  }

  step(deltaSeconds: number): void {
    if (this.isOver || deltaSeconds <= 0) return;

    if (this.phase === "charging") {
      this.chargeSeconds = Math.min(MAX_CHARGE_SECONDS, this.chargeSeconds + deltaSeconds);
      return;
    }

    if (this.phase === "flying") {
      this.elapsedFlightSeconds += deltaSeconds;
      const rawHeight =
        this.launchPower * this.elapsedFlightSeconds -
        0.5 * this.gravity * this.elapsedFlightSeconds ** 2;
      this.height = Math.max(0, rawHeight);
      this.velocity = this.launchPower - this.gravity * this.elapsedFlightSeconds;

      // 起爆されずに落下しきった(不発弾)。
      if (rawHeight <= 0 && this.velocity < 0) {
        this.resolveFailure("dud");
      }
    }
  }

  private prepareBand(): void {
    this.gravity = gravityForRound(this.round);
    const width = bandWidthForRound(this.round);
    const center = randRange(BAND_CENTER_MIN, BAND_CENTER_MAX);
    this.bandMin = Math.max(0, center - width / 2);
    this.bandMax = this.bandMin + width;
  }

  private resolveSuccess(): void {
    const bandWidth = this.bandMax - this.bandMin;
    const center = this.bandMin + bandWidth / 2;
    const precision = bandWidth > 0 ? 1 - Math.abs(this.height - center) / (bandWidth / 2) : 1;

    this.combo += 1;
    const comboBonus = Math.min(MAX_COMBO_BONUS, this.combo * COMBO_BONUS_PER_STREAK);
    const points = Math.round(BASE_POINTS + BASE_POINTS * precision + comboBonus);
    this.score += points;
    this.round += 1;

    this.onBurstSuccess?.({ points, precision, combo: this.combo });
    this.finishShell();
  }

  private resolveFailure(reason: ShellFailReason): void {
    this.combo = 0;
    this.shellsRemaining = Math.max(0, this.shellsRemaining - 1);
    this.onShellFailed?.({ reason, shellsRemaining: this.shellsRemaining });

    if (this.shellsRemaining <= 0) {
      this.isOver = true;
      return;
    }
    this.finishShell();
  }

  private finishShell(): void {
    this.phase = "ready";
    this.chargeSeconds = 0;
    this.elapsedFlightSeconds = 0;
    this.height = 0;
    this.velocity = 0;
    this.prepareBand();
  }
}

export const ZONES = ["men", "kote", "do"] as const;
export type Zone = (typeof ZONES)[number];

export interface Cue {
  zone: Zone;
  isFeint: boolean;
  /** 残り秒。0になると判定が確定する(本物は見逃し、フェイントは見切り成功)。 */
  timer: number;
  /** 構えが現れた瞬間の残り秒。リング表示の経過率に使う。 */
  duration: number;
}

export type Phase = "cue" | "recovery";

export type ParryResult = "parried" | "baited" | "wrongZone" | "invalid";
export type HitReason = "baited" | "wrongZone" | "timeout";

export interface ParrySuccessEvent {
  zone: Zone;
  points: number;
  combo: number;
}

export interface FeintEvadedEvent {
  points: number;
  combo: number;
}

export interface PlayerHitEvent {
  reason: HitReason;
  cueZone: Zone;
  livesRemaining: number;
}

export const START_LIVES = 3;
export const LEVEL_UP_EVERY = 5;
export const FEINT_UNLOCK_AFTER_SUCCESSES = 3;

const BASE_CUE_SECONDS = 1.4;
const MIN_CUE_SECONDS = 0.55;
const CUE_SECONDS_DECAY_PER_SUCCESS = 0.035;
const INITIAL_RECOVERY_SECONDS = 0.35;
const RECOVERY_SECONDS = 0.4;
const FEINT_CHANCE_GROWTH_PER_SUCCESS = 0.02;
const MAX_FEINT_CHANCE = 0.4;
const BASE_POINTS = 100;
const FEINT_EVADE_POINTS = 50;
const COMBO_BONUS_PER_STREAK = 10;
const MAX_COMBO_BONUS = 80;

function randomZone(): Zone {
  return ZONES[Math.floor(Math.random() * ZONES.length)] ?? ZONES[0];
}

function cueSecondsForSuccessCount(successCount: number): number {
  return Math.max(MIN_CUE_SECONDS, BASE_CUE_SECONDS - successCount * CUE_SECONDS_DECAY_PER_SUCCESS);
}

function feintChanceForSuccessCount(successCount: number): number {
  if (successCount < FEINT_UNLOCK_AFTER_SUCCESSES) return 0;
  return Math.min(
    MAX_FEINT_CHANCE,
    (successCount - FEINT_UNLOCK_AFTER_SUCCESSES) * FEINT_CHANCE_GROWTH_PER_SUCCESS,
  );
}

/**
 * 竹刀を構えた相手の一撃を「面・小手・胴」の3方向で受け止めるリアルタイム剣道パリィの
 * 純粋ロジック層。React / pixi.js には一切依存しない。
 *
 * 構え(Cue)には本物とフェイントがあり、本物は狙われた方向で受け(attemptParry)なければ
 * 一撃を受けてライフが減る。フェイントは逆に、構えている間に手を出すと「釣られた」ことに
 * なりライフが減り、何もせずやり過ごせば見切り成功として得点が入る。
 */
export class ShinaiClashWorld {
  score = 0;
  lives = START_LIVES;
  combo = 0;
  successCount = 0;
  isOver = false;
  phase: Phase = "recovery";
  cue: Cue | null = null;

  private recoveryTimer = 0;

  onParrySuccess: ((event: ParrySuccessEvent) => void) | null = null;
  onFeintEvaded: ((event: FeintEvadedEvent) => void) | null = null;
  onPlayerHit: ((event: PlayerHitEvent) => void) | null = null;

  constructor() {
    this.reset();
  }

  get level(): number {
    return 1 + Math.floor(this.successCount / LEVEL_UP_EVERY);
  }

  reset(): void {
    this.score = 0;
    this.lives = START_LIVES;
    this.combo = 0;
    this.successCount = 0;
    this.isOver = false;
    this.phase = "recovery";
    this.cue = null;
    this.recoveryTimer = INITIAL_RECOVERY_SECONDS;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    if (this.phase === "recovery") {
      this.recoveryTimer -= deltaSeconds;
      if (this.recoveryTimer <= 0) this.spawnCue();
      return;
    }

    const cue = this.cue;
    if (!cue) return;
    cue.timer -= deltaSeconds;
    if (cue.timer <= 0) this.resolveTimeout(cue);
  }

  /** プレイヤーが men/kote/do のいずれかで受けようとした瞬間に呼ぶ。 */
  attemptParry(zone: Zone): ParryResult {
    if (this.isOver || this.phase !== "cue" || !this.cue) return "invalid";
    const cue = this.cue;

    if (cue.isFeint) {
      this.registerHit("baited", cue.zone);
      return "baited";
    }

    if (zone === cue.zone) {
      this.combo += 1;
      this.successCount += 1;
      const points = BASE_POINTS + this.comboBonus();
      this.score += points;
      this.onParrySuccess?.({ zone, points, combo: this.combo });
      this.enterRecovery();
      return "parried";
    }

    this.registerHit("wrongZone", cue.zone);
    return "wrongZone";
  }

  private comboBonus(): number {
    return Math.min(MAX_COMBO_BONUS, (this.combo - 1) * COMBO_BONUS_PER_STREAK);
  }

  private resolveTimeout(cue: Cue): void {
    if (cue.isFeint) {
      this.combo += 1;
      this.successCount += 1;
      const points = FEINT_EVADE_POINTS + this.comboBonus();
      this.score += points;
      this.onFeintEvaded?.({ points, combo: this.combo });
      this.enterRecovery();
      return;
    }
    this.registerHit("timeout", cue.zone);
  }

  private registerHit(reason: HitReason, cueZone: Zone): void {
    this.combo = 0;
    this.lives = Math.max(0, this.lives - 1);
    this.onPlayerHit?.({ reason, cueZone, livesRemaining: this.lives });
    if (this.lives <= 0) {
      this.isOver = true;
      this.phase = "recovery";
      this.cue = null;
      return;
    }
    this.enterRecovery();
  }

  private enterRecovery(): void {
    this.cue = null;
    this.phase = "recovery";
    this.recoveryTimer = RECOVERY_SECONDS;
  }

  private spawnCue(): void {
    const duration = cueSecondsForSuccessCount(this.successCount);
    const isFeint = Math.random() < feintChanceForSuccessCount(this.successCount);
    this.cue = { zone: randomZone(), isFeint, timer: duration, duration };
    this.phase = "cue";
  }
}

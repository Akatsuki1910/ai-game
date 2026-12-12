import {
  classifyRune,
  RUNE_MATCH_THRESHOLD,
  RUNE_TYPES,
  type RunePoint,
  type RuneType,
} from "./runeShapes.ts";

export type { RuneType } from "./runeShapes.ts";

export interface Spirit {
  readonly id: number;
  readonly runeType: RuneType;
  /** クリスタルを中心とした角度(ラジアン)。 */
  angle: number;
  /** クリスタルからの距離。1=外周、0=クリスタルに到達。 */
  radial: number;
  readonly baseSpeed: number;
}

export interface SpiritBanishedEvent {
  readonly spirit: Spirit;
  readonly combo: number;
  readonly points: number;
}

export interface CrystalBreachEvent {
  readonly spirit: Spirit;
}

export const CRYSTAL_HP_MAX = 100;
const CRYSTAL_DAMAGE_PER_BREACH = 14;

const SPAWN_INTERVAL_START_SECONDS = 2.2;
const SPAWN_INTERVAL_MIN_SECONDS = 0.85;
const SPAWN_INTERVAL_RAMP_PER_SECOND = 0.012;

const SPIRIT_BASE_SPEED = 0.085;
const SPIRIT_SPEED_VARIANCE = 0.02;
const SPEED_RAMP_PER_SECOND = 0.0018;

const SCORE_BASE = 15;
const SCORE_COMBO_BONUS = 5;

const FIRST_SPAWN_DELAY_SECONDS = 1.1;

let nextSpiritId = 1;

function randomAngle(): number {
  return Math.random() * Math.PI * 2;
}

function pickRuneType(): RuneType {
  const index = Math.floor(Math.random() * RUNE_TYPES.length);
  return RUNE_TYPES[index];
}

/**
 * スピリット(精霊)が外周からクリスタルへ迫るリアルタイム防衛ワールド。
 * 各スピリットは line / zigzag / loop のいずれかのルーンを要求しており、
 * プレイヤーはジェスチャー(またはキー入力)で同じルーンを詠唱してクリスタルに
 * 到達する前に祓う。到達を許すとクリスタルの耐久が減り、尽きると終了する。
 */
export class RuneCastWorld {
  crystalHp = CRYSTAL_HP_MAX;
  score = 0;
  combo = 0;
  bestCombo = 0;
  elapsed = 0;
  isOver = false;

  spirits: Spirit[] = [];

  private spawnTimer = 0;

  onSpiritBanished: ((event: SpiritBanishedEvent) => void) | null = null;
  onCrystalBreach: ((event: CrystalBreachEvent) => void) | null = null;
  onMiscast: (() => void) | null = null;
  onDefeat: (() => void) | null = null;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.crystalHp = CRYSTAL_HP_MAX;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.elapsed = 0;
    this.isOver = false;
    this.spirits = [];
    this.spawnTimer = FIRST_SPAWN_DELAY_SECONDS;
  }

  private currentSpawnInterval(): number {
    return Math.max(
      SPAWN_INTERVAL_MIN_SECONDS,
      SPAWN_INTERVAL_START_SECONDS - this.elapsed * SPAWN_INTERVAL_RAMP_PER_SECOND,
    );
  }

  private currentSpeedMultiplier(): number {
    return 1 + this.elapsed * SPEED_RAMP_PER_SECOND;
  }

  private spawnSpirit(): void {
    this.spirits.push({
      id: nextSpiritId++,
      runeType: pickRuneType(),
      angle: randomAngle(),
      radial: 1,
      baseSpeed: SPIRIT_BASE_SPEED + (Math.random() * 2 - 1) * SPIRIT_SPEED_VARIANCE,
    });
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    this.elapsed += deltaSeconds;

    this.spawnTimer -= deltaSeconds;
    if (this.spawnTimer <= 0) {
      this.spawnSpirit();
      this.spawnTimer += this.currentSpawnInterval();
    }

    const speedMultiplier = this.currentSpeedMultiplier();
    for (const spirit of this.spirits) {
      spirit.radial -= spirit.baseSpeed * speedMultiplier * deltaSeconds;
    }

    const breached = this.spirits.filter((spirit) => spirit.radial <= 0);
    if (breached.length > 0) {
      this.spirits = this.spirits.filter((spirit) => spirit.radial > 0);
      for (const spirit of breached) {
        this.crystalHp = Math.max(0, this.crystalHp - CRYSTAL_DAMAGE_PER_BREACH);
        this.combo = 0;
        this.onCrystalBreach?.({ spirit });
      }
    }

    if (this.crystalHp <= 0 && !this.isOver) {
      this.isOver = true;
      this.onDefeat?.();
    }
  }

  /** 指定したルーンに合致する、最もクリスタルに近いスピリットを祓う。 */
  castRune(runeType: RuneType): boolean {
    if (this.isOver) return false;

    let target: Spirit | null = null;
    for (const spirit of this.spirits) {
      if (spirit.runeType !== runeType) continue;
      if (!target || spirit.radial < target.radial) target = spirit;
    }

    if (!target) {
      this.combo = 0;
      this.onMiscast?.();
      return false;
    }

    const banishedSpirit = target;
    this.spirits = this.spirits.filter((spirit) => spirit.id !== banishedSpirit.id);
    this.combo += 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    const points = SCORE_BASE + (this.combo - 1) * SCORE_COMBO_BONUS;
    this.score += points;
    this.onSpiritBanished?.({ spirit: banishedSpirit, combo: this.combo, points });
    return true;
  }

  /** 描かれたジェスチャー(ステージ座標の点列)を判定し、該当するルーンを詠唱する。 */
  castFromGesture(points: readonly RunePoint[]): boolean {
    if (this.isOver) return false;

    const classification = classifyRune(points);
    if (!classification || classification.score < RUNE_MATCH_THRESHOLD) {
      this.combo = 0;
      this.onMiscast?.();
      return false;
    }
    return this.castRune(classification.type);
  }
}

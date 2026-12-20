export const START_LIVES = 3;
/** 支柱の中心から左右に動かせる最大幅(ステージ幅に対する比率)。 */
export const MAX_OFFSET_FRACTION = 0.3;
/** この一致度(%)以上で「仕上げる」と成功になる。 */
export const MATCH_THRESHOLD_PERCENT = 70;
/** 根本(トランク)のy位置(ステージ高さに対する比率)。 */
export const BASE_FY = 0.86;
/** 一番上(先端)の点のy位置(ステージ高さに対する比率)。 */
export const TOP_FY = 0.2;

const BASE_SCORE_PER_ROUND = 90;
const SCORE_PER_MATCH_PERCENT = 1.4;
const SCORE_GROWTH_PER_ROUND = 18;

/** ラウンド1は常に2点固定で、桁要求が分かりやすい導入にする。 */
const FIXED_ROUND1_TARGET_OFFSETS = [0.2, -0.2, 0.24, -0.16, 0.12] as const;

export type RoundOutcome = "success" | "fail" | "timeout";

export interface RoundSettledEvent {
  /** 次のラウンドではなく、たった今決着したラウンドの番号。 */
  round: number;
  outcome: RoundOutcome;
  matchPercent: number;
  scoreGained: number;
}

export interface FinalizeOutcome {
  accepted: boolean;
  outcome?: RoundOutcome;
  matchPercent?: number;
}

export interface BranchPoint {
  readonly x: number;
  readonly y: number;
}

/** ラウンドが進むほど要求される制御点数が増える(上限5点)。 */
export function pointCountForRound(round: number): number {
  if (round <= 2) return 2;
  if (round <= 4) return 3;
  if (round <= 6) return 4;
  return 5;
}

/** ラウンドが進むほど判定が厳しくなる(下限あり)。 */
export function toleranceForRound(round: number): number {
  return Math.max(0.05, 0.17 - (round - 1) * 0.012);
}

/** ラウンドが進むほど制限時間が短くなる(下限あり)。 */
export function timeLimitForRound(round: number): number {
  return Math.max(6, 13 - (round - 1) * 0.5);
}

/**
 * ラウンド1は固定、以降は(ラウンド, 点index)から決定的に導かれる
 * 疑似乱数的な目標オフセットを返す。Math.random を使わないため
 * テストやデバッグで再現しやすい。
 */
export function targetOffsetFraction(round: number, index: number): number {
  if (round === 1) return FIXED_ROUND1_TARGET_OFFSETS[index] ?? 0;
  const raw = Math.sin(round * 12.9898 + index * 78.233) * 43758.5453;
  const fraction = raw - Math.floor(raw);
  return (fraction * 2 - 1) * MAX_OFFSET_FRACTION;
}

/** 各点のオフセットの近さから、0〜100の一致度を計算する。 */
export function computeMatchPercent(
  currentOffsets: readonly number[],
  targetOffsets: readonly number[],
  tolerance: number,
): number {
  if (currentOffsets.length === 0) return 100;
  const total = currentOffsets.reduce((sum, current, index) => {
    const target = targetOffsets[index] ?? 0;
    const similarity = Math.max(0, 1 - Math.abs(current - target) / tolerance);
    return sum + similarity;
  }, 0);
  return (total / currentOffsets.length) * 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * 盆栽の枝をワイヤーで曲げ、目標のシルエットへ一致させ続けるリアルタイム
 * 曲線あわせパズルの純粋ロジック層。React / pixi.js には依存しない。
 *
 * 座標はすべて「ステージ幅/高さに対する比率」で保持するため、resize は
 * width/height の差し替えだけでよく、ピクセル単位の再計算は不要。
 */
export class BonsaiWireWorld {
  width = 0;
  height = 0;
  round = 1;
  lives = START_LIVES;
  score = 0;
  isOver = false;
  offsets: number[] = [];
  targets: number[] = [];
  selectedIndex = 0;
  timeLimit = 0;
  timeRemaining = 0;

  onRoundSettled: ((event: RoundSettledEvent) => void) | null = null;

  constructor(width: number, height: number) {
    this.resize(width, height);
    this.reset();
  }

  get pointCount(): number {
    return this.offsets.length;
  }

  get matchPercent(): number {
    return computeMatchPercent(this.offsets, this.targets, toleranceForRound(this.round));
  }

  get basePosition(): BranchPoint {
    return { x: this.width * 0.5, y: this.height * BASE_FY };
  }

  get currentPoints(): readonly BranchPoint[] {
    return this.offsets.map((offset, index) => ({
      x: this.width * 0.5 + offset * this.width,
      y: this.pointY(index, this.offsets.length),
    }));
  }

  get targetPoints(): readonly BranchPoint[] {
    return this.targets.map((target, index) => ({
      x: this.width * 0.5 + target * this.width,
      y: this.pointY(index, this.targets.length),
    }));
  }

  reset(): void {
    this.round = 1;
    this.lives = START_LIVES;
    this.score = 0;
    this.isOver = false;
    this.setupRound();
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
  }

  /** index を選択中の点にする(範囲外は近い端にクランプ)。 */
  selectPoint(index: number): void {
    if (this.pointCount === 0) return;
    this.selectedIndex = clamp(index, 0, this.pointCount - 1);
  }

  /** y座標から最も近い点の行を選択する。枝の範囲外なら何もしない。 */
  selectPointAtY(y: number): boolean {
    const index = this.findPointIndexAtY(y);
    if (index === -1) return false;
    this.selectedIndex = index;
    return true;
  }

  /** ポインターのx座標から、選択中の点のオフセットを直接設定する。 */
  setSelectedOffsetFromPointerX(pointerX: number): void {
    if (this.isOver || this.pointCount === 0) return;
    const fraction = (pointerX - this.width * 0.5) / this.width;
    this.offsets[this.selectedIndex] = clamp(fraction, -MAX_OFFSET_FRACTION, MAX_OFFSET_FRACTION);
  }

  /** キーボード操作用に、選択中の点のオフセットを相対量だけ動かす。 */
  nudgeSelected(deltaFraction: number): void {
    if (this.isOver || this.pointCount === 0) return;
    const next = this.offsets[this.selectedIndex] + deltaFraction;
    this.offsets[this.selectedIndex] = clamp(next, -MAX_OFFSET_FRACTION, MAX_OFFSET_FRACTION);
  }

  /** 今の形で仕上げを試みる。一致度が閾値以上なら成功、未満なら失敗になる。 */
  finalize(): FinalizeOutcome {
    if (this.isOver) return { accepted: false };
    const matchPercent = this.matchPercent;
    const outcome: RoundOutcome = matchPercent >= MATCH_THRESHOLD_PERCENT ? "success" : "fail";
    this.settle(outcome, matchPercent);
    return { accepted: true, outcome, matchPercent };
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;
    this.timeRemaining = Math.max(0, this.timeRemaining - deltaSeconds);
    if (this.timeRemaining <= 0) {
      this.settle("timeout", this.matchPercent);
    }
  }

  private settle(outcome: RoundOutcome, matchPercent: number): void {
    const completedRound = this.round;
    let scoreGained = 0;

    if (outcome === "success") {
      scoreGained = Math.round(
        BASE_SCORE_PER_ROUND +
          matchPercent * SCORE_PER_MATCH_PERCENT +
          (this.round - 1) * SCORE_GROWTH_PER_ROUND,
      );
      this.score += scoreGained;
      this.round += 1;
    } else {
      this.lives -= 1;
      if (this.lives <= 0) this.isOver = true;
    }

    if (!this.isOver) this.setupRound();
    this.onRoundSettled?.({ round: completedRound, outcome, matchPercent, scoreGained });
  }

  private setupRound(): void {
    const count = pointCountForRound(this.round);
    this.offsets = new Array(count).fill(0);
    this.targets = Array.from({ length: count }, (_, index) =>
      targetOffsetFraction(this.round, index),
    );
    this.selectedIndex = 0;
    this.timeLimit = timeLimitForRound(this.round);
    this.timeRemaining = this.timeLimit;
  }

  /** index=0 が根本側、index=count-1 が先端になるように等間隔に並べる。 */
  private pointY(index: number, count: number): number {
    const t = (index + 1) / count;
    return this.height * (BASE_FY - (BASE_FY - TOP_FY) * t);
  }

  private findPointIndexAtY(y: number): number {
    const count = this.offsets.length;
    if (count === 0) return -1;
    const topY = this.height * TOP_FY;
    const baseY = this.height * BASE_FY;
    const margin = (baseY - topY) / count / 2;
    if (y < topY - margin || y > baseY + margin) return -1;

    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < count; i++) {
      const distance = Math.abs(this.pointY(i, count) - y);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = i;
      }
    }
    return bestIndex;
  }
}

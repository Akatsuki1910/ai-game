export const PART_IDS = ["leftBrow", "rightBrow", "leftEye", "rightEye", "nose", "mouth"] as const;

export type PartId = (typeof PART_IDS)[number];

export type Phase = "preview" | "blind" | "reveal" | "over";

export interface Point {
  x: number;
  y: number;
}

export interface Part extends Point {
  id: PartId;
}

export interface PartScore {
  id: PartId;
  distance: number;
  score: number;
}

export interface RoundResult {
  round: number;
  perPart: PartScore[];
  averageScore: number;
  passed: boolean;
  pointsAwarded: number;
  combo: number;
}

export interface FaceGeometry {
  cx: number;
  cy: number;
  radius: number;
}

/** 顔の中心と半径。トレイ分の余白を下に残すため、中心はやや上寄り。 */
export function faceGeometry(width: number, height: number): FaceGeometry {
  return {
    cx: width * 0.5,
    cy: height * 0.38,
    radius: Math.max(40, Math.min(width, height) * 0.26),
  };
}

/** パーツごとの「普通の顔」での基準位置（顔半径を1とした相対座標）。 */
const CANONICAL_OFFSET: Record<PartId, Point> = {
  leftBrow: { x: -0.46, y: -0.42 },
  rightBrow: { x: 0.46, y: -0.42 },
  leftEye: { x: -0.4, y: -0.12 },
  rightEye: { x: 0.4, y: -0.12 },
  nose: { x: 0, y: 0.12 },
  mouth: { x: 0, y: 0.48 },
};

export const LIVES_START = 3;
export const PASS_THRESHOLD_SCORE = 50;
const REVEAL_SECONDS = 2.4;

const BASE_PREVIEW_SECONDS = 3;
const PREVIEW_STEP_SECONDS = 0.25;
const MIN_PREVIEW_SECONDS = 1.2;

const BASE_BLIND_SECONDS = 9;
const BLIND_STEP_SECONDS = 0.4;
const MIN_BLIND_SECONDS = 5;

const BASE_TOLERANCE_FRACTION = 0.55;
const TOLERANCE_STEP = 0.035;
const MIN_TOLERANCE_FRACTION = 0.22;

const BASE_JITTER_FRACTION = 0.12;
const JITTER_STEP = 0.025;
const MAX_JITTER_FRACTION = 0.34;

const BASE_POINTS_MULTIPLIER = 10;
const COMBO_BONUS_PER_STREAK = 25;

export function previewSeconds(round: number): number {
  return Math.max(MIN_PREVIEW_SECONDS, BASE_PREVIEW_SECONDS - (round - 1) * PREVIEW_STEP_SECONDS);
}

export function blindSeconds(round: number): number {
  return Math.max(MIN_BLIND_SECONDS, BASE_BLIND_SECONDS - (round - 1) * BLIND_STEP_SECONDS);
}

export function toleranceFraction(round: number): number {
  return Math.max(MIN_TOLERANCE_FRACTION, BASE_TOLERANCE_FRACTION - (round - 1) * TOLERANCE_STEP);
}

export function jitterFraction(round: number): number {
  return Math.min(MAX_JITTER_FRACTION, BASE_JITTER_FRACTION + (round - 1) * JITTER_STEP);
}

/** シード値から決定的に [-1, 1] の値を作る（Math.random を使わずテストを再現可能にする）。 */
function pseudoRandomUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export function scoreFromDistance(distance: number, tolerancePx: number): number {
  if (tolerancePx <= 0) return distance <= 0 ? 100 : 0;
  const ratio = 1 - distance / tolerancePx;
  return Math.max(0, Math.min(100, ratio * 100));
}

/** そのラウンド・画面サイズにおける各パーツの正解位置（お題）。純粋関数。 */
export function computeTargets(
  round: number,
  width: number,
  height: number,
): Record<PartId, Point> {
  const geometry = faceGeometry(width, height);
  const jitter = jitterFraction(round);
  const result = {} as Record<PartId, Point>;
  PART_IDS.forEach((id, index) => {
    const canonical = CANONICAL_OFFSET[id];
    const seed = round * 31 + index * 7;
    const jitterX = pseudoRandomUnit(seed) * jitter;
    const jitterY = pseudoRandomUnit(seed + 1) * jitter;
    result[id] = {
      x: geometry.cx + (canonical.x + jitterX) * geometry.radius,
      y: geometry.cy + (canonical.y + jitterY) * geometry.radius,
    };
  });
  return result;
}

/** blindフェーズでパーツが散らばるトレイ上の位置（画面下部に等間隔）。純粋関数。 */
export function trayPosition(index: number, width: number, height: number): Point {
  const count = PART_IDS.length;
  const margin = 0.1;
  const span = 1 - margin * 2;
  const fx = count > 1 ? margin + (span * index) / (count - 1) : 0.5;
  return { x: fx * width, y: 0.86 * height };
}

/**
 * 福笑いの各パーツの位置・ラウンド進行・得点を管理するコアロジック。
 * React / pixi.js に一切依存しない。
 */
export class FaceWorld {
  width = 0;
  height = 0;
  phase: Phase = "preview";
  round = 1;
  lives = LIVES_START;
  score = 0;
  combo = 0;
  timeRemaining = previewSeconds(1);
  parts: Part[] = [];
  targets: Record<PartId, Point> = computeTargets(1, 0, 0);
  lastResult: RoundResult | null = null;

  onRoundScored: ((result: RoundResult) => void) | null = null;

  constructor(width: number, height: number) {
    this.resize(width, height);
    this.reset();
  }

  get isOver(): boolean {
    return this.phase === "over";
  }

  reset(): void {
    this.phase = "preview";
    this.round = 1;
    this.lives = LIVES_START;
    this.score = 0;
    this.combo = 0;
    this.lastResult = null;
    this.startRound();
  }

  /**
   * 顔の半径は min(width, height) 基準（等方）なので、SilhouetteBoardWorld のような
   * x/y 別倍率での単純な比例リサイズはアスペクト比が変わると歪む。
   * そのためリサイズ時は現在のラウンド・フェーズに基づいて位置を素直に再計算する。
   */
  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this.targets = computeTargets(this.round, width, height);

    if (this.phase === "preview") {
      this.parts = PART_IDS.map((id) => ({ id, x: this.targets[id].x, y: this.targets[id].y }));
    } else if (this.phase === "blind") {
      this.parts = PART_IDS.map((id, index) => {
        const anchor = trayPosition(index, width, height);
        return { id, x: anchor.x, y: anchor.y };
      });
    } else {
      for (const part of this.parts) {
        part.x = Math.min(Math.max(part.x, 0), width);
        part.y = Math.min(Math.max(part.y, 0), height);
      }
    }
  }

  /** blind フェーズのみ、パーツを掴める（プレビュー中・結果表示中は動かせない）。 */
  findPartAt(x: number, y: number, hitRadius: number): Part | undefined {
    if (this.phase !== "blind") return undefined;
    return this.parts.find((p) => Math.hypot(p.x - x, p.y - y) <= hitRadius);
  }

  setPartPosition(id: PartId, x: number, y: number): void {
    if (this.phase !== "blind") return;
    const part = this.parts.find((p) => p.id === id);
    if (!part) return;
    part.x = Math.min(Math.max(x, 0), Math.max(0, this.width));
    part.y = Math.min(Math.max(y, 0), Math.max(0, this.height));
  }

  nudgePartPosition(id: PartId, dx: number, dy: number): void {
    const part = this.parts.find((p) => p.id === id);
    if (!part) return;
    this.setPartPosition(id, part.x + dx, part.y + dy);
  }

  /** 覚えた位置を自分の判断で提出する（タイムアップを待たず早めに決定できる）。 */
  decide(): boolean {
    if (this.phase !== "blind") return false;
    this.finishPlacement();
    return true;
  }

  /** 結果表示を自分の判断で早送りする。 */
  advance(): boolean {
    if (this.phase !== "reveal") return false;
    this.goToNextPhaseAfterReveal();
    return true;
  }

  step(deltaSeconds: number): void {
    if (this.phase === "over") return;
    this.timeRemaining = Math.max(0, this.timeRemaining - deltaSeconds);
    if (this.timeRemaining > 0) return;

    if (this.phase === "preview") this.startBlindPhase();
    else if (this.phase === "blind") this.finishPlacement();
    else if (this.phase === "reveal") this.goToNextPhaseAfterReveal();
  }

  private startRound(): void {
    this.targets = computeTargets(this.round, this.width, this.height);
    this.phase = "preview";
    this.timeRemaining = previewSeconds(this.round);
    this.parts = PART_IDS.map((id) => ({ id, x: this.targets[id].x, y: this.targets[id].y }));
  }

  private startBlindPhase(): void {
    this.phase = "blind";
    this.timeRemaining = blindSeconds(this.round);
    this.parts = PART_IDS.map((id, index) => {
      const anchor = trayPosition(index, this.width, this.height);
      return { id, x: anchor.x, y: anchor.y };
    });
  }

  private finishPlacement(): void {
    const perPart: PartScore[] = PART_IDS.map((id) => {
      const part = this.parts.find((p) => p.id === id);
      const target = this.targets[id];
      const distance = part
        ? Math.hypot(part.x - target.x, part.y - target.y)
        : Number.POSITIVE_INFINITY;
      const tolerancePx =
        toleranceFraction(this.round) * faceGeometry(this.width, this.height).radius;
      return { id, distance, score: scoreFromDistance(distance, tolerancePx) };
    });

    const averageScore = perPart.reduce((sum, p) => sum + p.score, 0) / perPart.length;
    const passed = averageScore >= PASS_THRESHOLD_SCORE;

    if (passed) {
      this.combo += 1;
    } else {
      this.combo = 0;
      this.lives -= 1;
    }
    const pointsAwarded =
      Math.round(averageScore * BASE_POINTS_MULTIPLIER) +
      (passed ? (this.combo - 1) * COMBO_BONUS_PER_STREAK : 0);
    this.score += pointsAwarded;

    const result: RoundResult = {
      round: this.round,
      perPart,
      averageScore,
      passed,
      pointsAwarded,
      combo: this.combo,
    };
    this.lastResult = result;
    this.phase = "reveal";
    this.timeRemaining = REVEAL_SECONDS;
    this.onRoundScored?.(result);
  }

  private goToNextPhaseAfterReveal(): void {
    if (this.lives <= 0) {
      this.phase = "over";
      return;
    }
    this.round += 1;
    this.startRound();
  }
}

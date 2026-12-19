import {
  isPointInPolygon,
  type Polygon,
  polygonArea,
  splitConvexPolygon,
  type Vec2,
} from "./geometry.ts";

export interface Piece {
  readonly id: number;
  readonly polygon: Polygon;
}

export type RoundOutcome = "success" | "timeout";

export interface RoundSettledEvent {
  /** 次のラウンドではなく、たった今決着したラウンドの番号。 */
  round: number;
  outcome: RoundOutcome;
  scoreGained: number;
}

export type CutRejectionReason = "pieceNotFound" | "lineDoesNotCross" | "tooSmall" | "gameOver";

export interface CutOutcome {
  accepted: boolean;
  reason?: CutRejectionReason;
}

export const START_LIVES = 3;

const BASE_POINTS = 120;
const SCORE_GROWTH_PER_ROUND = 0.1;
const MIN_PIECE_AREA_RATIO = 0.04; // バー全体に対する最小ピース比率。極小の破片でのカット連打を防ぐ。
const BAR_WIDTH_RATIO = 0.62;
const BAR_HEIGHT_RATIO = 0.3;
const MAX_TARGET_PIECE_COUNT = 6;
const BASE_TIME_LIMIT_SECONDS = 8;
const TIME_LIMIT_DECAY_PER_ROUND = 0.6;
const MIN_TIME_LIMIT_SECONDS = 4;

let nextPieceId = 1;

export function targetPieceCountForRound(round: number): number {
  return Math.min(2 + (round - 1), MAX_TARGET_PIECE_COUNT);
}

export function timeLimitForRound(round: number): number {
  return Math.max(
    MIN_TIME_LIMIT_SECONDS,
    BASE_TIME_LIMIT_SECONDS - (round - 1) * TIME_LIMIT_DECAY_PER_ROUND,
  );
}

/**
 * ピースの面積のばらつきから得点倍率を出す。均等に切るほど高倍率(最大1.5)、
 * ばらつくほど低倍率(最低0.5)になる。
 */
export function computeUniformityBonus(areas: readonly number[]): number {
  if (areas.length === 0) return 1;
  const mean = areas.reduce((sum, a) => sum + a, 0) / areas.length;
  if (mean <= 0) return 1;
  const variance = areas.reduce((sum, a) => sum + (a - mean) ** 2, 0) / areas.length;
  const relativeDeviation = Math.sqrt(variance) / mean;
  return Math.max(0.5, Math.min(1.5, 1.5 - relativeDeviation * 2));
}

/**
 * 石鹸を一直線に切って目標の枚数へ分け続けるリアルタイム・スライスパズルの純粋ロジック層。
 * 1回のカットは必ずピースを1枚増やすだけなので、枚数はちょうど目標枚数を通過する
 * （飛び越えることはない）。失敗はもっぱら時間切れで起きる。React / pixi.js には依存しない。
 */
export class SoapSliceWorld {
  width = 0;
  height = 0;
  pieces: Piece[] = [];
  round = 1;
  lives = START_LIVES;
  score = 0;
  isOver = false;
  timeLimit = 0;
  timeRemaining = 0;
  private barArea = 0;

  onRoundSettled: ((event: RoundSettledEvent) => void) | null = null;

  constructor(width: number, height: number) {
    this.resize(width, height);
    this.reset();
  }

  get targetPieceCount(): number {
    return targetPieceCountForRound(this.round);
  }

  reset(): void {
    this.round = 1;
    this.lives = START_LIVES;
    this.score = 0;
    this.isOver = false;
    this.spawnBar();
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    if (this.width > 0 && this.height > 0 && this.pieces.length > 0) {
      const scaleX = width / this.width;
      const scaleY = height / this.height;
      this.pieces = this.pieces.map((piece) => ({
        id: piece.id,
        polygon: piece.polygon.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY })),
      }));
      this.barArea *= scaleX * scaleY;
    }
    this.width = width;
    this.height = height;
  }

  findPieceAt(x: number, y: number): Piece | undefined {
    return this.pieces.find((piece) => isPointInPolygon({ x, y }, piece.polygon));
  }

  /** ある1枚のピースを直線 lineFrom→lineTo で切る。成功すればそのピースが2枚に置き換わる。 */
  cutPiece(pieceId: number, lineFrom: Vec2, lineTo: Vec2): CutOutcome {
    if (this.isOver) return { accepted: false, reason: "gameOver" };

    const index = this.pieces.findIndex((p) => p.id === pieceId);
    if (index === -1) return { accepted: false, reason: "pieceNotFound" };

    const split = splitConvexPolygon(this.pieces[index].polygon, lineFrom, lineTo);
    if (!split) return { accepted: false, reason: "lineDoesNotCross" };

    const [a, b] = split;
    const areaA = polygonArea(a);
    const areaB = polygonArea(b);
    const minArea = this.barArea * MIN_PIECE_AREA_RATIO;
    if (areaA < minArea || areaB < minArea) {
      return { accepted: false, reason: "tooSmall" };
    }

    const nextPieces = [...this.pieces];
    nextPieces.splice(
      index,
      1,
      { id: nextPieceId++, polygon: a },
      { id: nextPieceId++, polygon: b },
    );
    this.pieces = nextPieces;

    if (this.pieces.length === this.targetPieceCount) {
      this.settleRound("success");
    }

    return { accepted: true };
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;
    this.timeRemaining = Math.max(0, this.timeRemaining - deltaSeconds);
    if (this.timeRemaining <= 0) {
      this.settleRound("timeout");
    }
  }

  private spawnBar(): void {
    const barWidth = this.width * BAR_WIDTH_RATIO;
    const barHeight = this.height * BAR_HEIGHT_RATIO;
    const left = (this.width - barWidth) / 2;
    const top = (this.height - barHeight) / 2;
    const polygon: Polygon = [
      { x: left, y: top },
      { x: left + barWidth, y: top },
      { x: left + barWidth, y: top + barHeight },
      { x: left, y: top + barHeight },
    ];
    this.pieces = [{ id: nextPieceId++, polygon }];
    this.barArea = polygonArea(polygon);
    this.timeLimit = timeLimitForRound(this.round);
    this.timeRemaining = this.timeLimit;
  }

  private settleRound(outcome: RoundOutcome): void {
    const completedRound = this.round;
    let scoreGained = 0;

    if (outcome === "success") {
      const areas = this.pieces.map((p) => polygonArea(p.polygon));
      const uniformityBonus = computeUniformityBonus(areas);
      const roundMultiplier = 1 + (this.round - 1) * SCORE_GROWTH_PER_ROUND;
      scoreGained = Math.round(BASE_POINTS * roundMultiplier * uniformityBonus);
      this.score += scoreGained;
      this.round += 1;
    } else {
      this.lives -= 1;
      if (this.lives <= 0) this.isOver = true;
    }

    if (!this.isOver) this.spawnBar();
    this.onRoundSettled?.({ round: completedRound, outcome, scoreGained });
  }
}

export interface RoundClearedEvent {
  round: number;
  score: number;
}

export interface RoundFailedEvent {
  round: number;
  livesRemaining: number;
}

/** 駆動歯車の歯数(固定)。出力歯車の歯数との比で出力速度が決まる。 */
export const DRIVE_TEETH = 12;
/** 候補として出てくる歯車の歯数のプール。 */
export const TOOTH_POOL = [6, 8, 9, 10, 12, 14, 16, 18, 20, 24] as const;

const BASE_DRIVE_SPEED = 0.45;
const DRIVE_SPEED_GROWTH_PER_ROUND = 0.025;
const MAX_DRIVE_SPEED = 0.85;

const BASE_TOLERANCE = 0.22;
const TOLERANCE_SHRINK_PER_ROUND = 0.012;
const MIN_TOLERANCE = 0.09;

const BASE_ROUND_TIME = 15;
const ROUND_TIME_SHRINK_PER_ROUND = 0.4;
const MIN_ROUND_TIME = 8;

const BASE_HOLD_SECONDS = 1.5;
const HOLD_SHRINK_PER_ROUND = 0.02;
const MIN_HOLD_SECONDS = 1;

const BASE_CANDIDATE_COUNT = 3;
const CANDIDATE_GROWTH_EVERY_ROUNDS = 2;
const MAX_CANDIDATE_COUNT = 6;

/** 誤差判定の余白。目標帯のすぐ外側の歯数が「紛らわしい正解」になるのを防ぐ。 */
const DECOY_MARGIN = 0.01;

export const START_LIVES = 3;
const ROUND_CLEAR_BASE_SCORE = 120;
const ROUND_CLEAR_SCORE_PER_ROUND = 15;
const TIME_BONUS_MULTIPLIER = 8;

function driveSpeedForRound(round: number): number {
  return Math.min(MAX_DRIVE_SPEED, BASE_DRIVE_SPEED + (round - 1) * DRIVE_SPEED_GROWTH_PER_ROUND);
}

function toleranceForRound(round: number): number {
  return Math.max(MIN_TOLERANCE, BASE_TOLERANCE - (round - 1) * TOLERANCE_SHRINK_PER_ROUND);
}

function roundTimeForRound(round: number): number {
  return Math.max(MIN_ROUND_TIME, BASE_ROUND_TIME - (round - 1) * ROUND_TIME_SHRINK_PER_ROUND);
}

function holdSecondsForRound(round: number): number {
  return Math.max(MIN_HOLD_SECONDS, BASE_HOLD_SECONDS - (round - 1) * HOLD_SHRINK_PER_ROUND);
}

function candidateCountForRound(round: number): number {
  const extra = Math.floor((round - 1) / CANDIDATE_GROWTH_EVERY_ROUNDS);
  return Math.min(MAX_CANDIDATE_COUNT, BASE_CANDIDATE_COUNT + extra);
}

function pickRandom<T>(items: readonly T[]): T {
  const index = Math.floor(Math.random() * items.length);
  return items[index] as T;
}

function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = copy[i] as T;
    copy[i] = copy[j] as T;
    copy[j] = temp;
  }
  return copy;
}

/** 歯数teethの歯車を、速度driveSpeedの駆動歯車に直結したときの出力回転速度(回転/秒)。 */
export function computeOutputSpeed(driveSpeed: number, teeth: number): number {
  return (driveSpeed * DRIVE_TEETH) / teeth;
}

function generateCandidates(
  driveSpeed: number,
  tolerance: number,
  count: number,
): { candidates: number[]; correctTeeth: number } {
  const correctTeeth = pickRandom(TOOTH_POOL);
  const targetSpeed = computeOutputSpeed(driveSpeed, correctTeeth);

  const others = TOOTH_POOL.filter((teeth) => teeth !== correctTeeth);
  let decoyPool = others.filter((teeth) => {
    const speed = computeOutputSpeed(driveSpeed, teeth);
    return Math.abs(speed - targetSpeed) > tolerance + DECOY_MARGIN;
  });
  if (decoyPool.length === 0) {
    // 全候補が目標帯に紛れ込んでしまう場合の保険として、最もズレの大きい歯数を1つ確保する。
    decoyPool = [...others].sort(
      (a, b) =>
        Math.abs(computeOutputSpeed(driveSpeed, b) - targetSpeed) -
        Math.abs(computeOutputSpeed(driveSpeed, a) - targetSpeed),
    );
  }

  const decoys = shuffled(decoyPool).slice(0, Math.max(0, count - 1));
  const candidates = shuffled([correctTeeth, ...decoys]);
  return { candidates, correctTeeth };
}

/**
 * Cog Fit のゲームロジック。常に一定速度で回り続ける駆動歯車に、手持ちの候補歯車から
 * 1枚を選んで軸に直結する。出力速度は computeOutputSpeed(driveSpeed, teeth) で決まるため、
 * 歯数が少ないほど速く、多いほど遅く回る。目標帯(targetMin〜targetMax)に出力速度を収め、
 * holdSecondsRequired 秒のあいだ保持し続けられればラウンドクリア。制限時間
 * (roundTimeLimit) 内に保持しきれないとライフが1減り、同じラウンド数のまま新しい
 * 目標が出題される。ライフが尽きるとゲームオーバー。
 */
export class CogFitWorld {
  round = 1;
  lives = START_LIVES;
  score = 0;
  isOver = false;

  driveSpeed = BASE_DRIVE_SPEED;
  targetMin = 0;
  targetMax = 0;
  candidates: number[] = [];
  installedTeeth: number | null = null;

  roundTimeLimit = BASE_ROUND_TIME;
  timeRemaining = BASE_ROUND_TIME;
  holdSecondsRequired = BASE_HOLD_SECONDS;
  holdProgress = 0;
  isWithinTarget = false;

  onRoundCleared: ((event: RoundClearedEvent) => void) | null = null;
  onRoundFailed: ((event: RoundFailedEvent) => void) | null = null;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.round = 1;
    this.lives = START_LIVES;
    this.score = 0;
    this.isOver = false;
    this.regenerateRound();
  }

  get currentSpeed(): number {
    return this.installedTeeth === null
      ? 0
      : computeOutputSpeed(this.driveSpeed, this.installedTeeth);
  }

  /** 候補の中から歯数teethの歯車を軸にはめ込む。候補に無い歯数は無視する。 */
  install(teeth: number): void {
    if (this.isOver) return;
    if (!this.candidates.includes(teeth)) return;
    this.installedTeeth = teeth;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    this.timeRemaining = Math.max(0, this.timeRemaining - deltaSeconds);

    const speed = this.currentSpeed;
    this.isWithinTarget =
      this.installedTeeth !== null && speed >= this.targetMin && speed <= this.targetMax;

    this.holdProgress = this.isWithinTarget ? this.holdProgress + deltaSeconds : 0;

    if (this.holdProgress >= this.holdSecondsRequired) {
      this.handleRoundCleared();
      return;
    }

    if (this.timeRemaining <= 0) {
      this.handleRoundFailed();
    }
  }

  private handleRoundCleared(): void {
    const clearedRound = this.round;
    const timeBonus = Math.round(this.timeRemaining * TIME_BONUS_MULTIPLIER);
    this.score += ROUND_CLEAR_BASE_SCORE + clearedRound * ROUND_CLEAR_SCORE_PER_ROUND + timeBonus;
    this.round += 1;
    this.regenerateRound();
    this.onRoundCleared?.({ round: clearedRound, score: this.score });
  }

  private handleRoundFailed(): void {
    this.lives -= 1;
    const failedRound = this.round;
    if (this.lives <= 0) {
      this.isOver = true;
    } else {
      this.regenerateRound();
    }
    this.onRoundFailed?.({ round: failedRound, livesRemaining: this.lives });
  }

  private regenerateRound(): void {
    this.driveSpeed = driveSpeedForRound(this.round);
    const tolerance = toleranceForRound(this.round);
    const count = candidateCountForRound(this.round);
    const { candidates, correctTeeth } = generateCandidates(this.driveSpeed, tolerance, count);
    const targetCenter = computeOutputSpeed(this.driveSpeed, correctTeeth);

    this.candidates = candidates;
    this.targetMin = Math.max(0, targetCenter - tolerance);
    this.targetMax = targetCenter + tolerance;
    this.installedTeeth = null;
    this.holdProgress = 0;
    this.holdSecondsRequired = holdSecondsForRound(this.round);
    this.roundTimeLimit = roundTimeForRound(this.round);
    this.timeRemaining = this.roundTimeLimit;
  }
}

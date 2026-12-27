import { charAt } from "./flickTable.ts";
import { WORD_BANK } from "./wordBank.ts";

const MIN_WORD_LENGTH = 2;
const MAX_WORD_LENGTH = 5;
const WORD_LENGTH_LEVEL_STEP = 2;

const START_PER_CHAR_SECONDS = 2.6;
const MIN_PER_CHAR_SECONDS = 1.1;
const PER_CHAR_DECAY_PER_LEVEL = 0.12;

const MISS_TIME_PENALTY_SECONDS = 1.4;

const START_LIVES = 3;

const BASE_CLEAR_POINTS = 40;
const POINTS_PER_CHAR = 15;
const POINTS_PER_REMAINING_SECOND = 3;

export type RoundFailedReason = "timeout";
export type InputOutcome = "correct" | "wrong" | "ignored";

export interface RoundClearedEvent {
  readonly level: number;
  readonly points: number;
}

export interface RoundFailedEvent {
  readonly level: number;
  readonly reason: RoundFailedReason;
  readonly livesRemaining: number;
}

export function wordLengthForLevel(level: number): number {
  return Math.min(
    MIN_WORD_LENGTH + Math.floor((level - 1) / WORD_LENGTH_LEVEL_STEP),
    MAX_WORD_LENGTH,
  );
}

export function perCharSecondsForLevel(level: number): number {
  return Math.max(
    MIN_PER_CHAR_SECONDS,
    START_PER_CHAR_SECONDS - PER_CHAR_DECAY_PER_LEVEL * (level - 1),
  );
}

export function wordsOfLength(length: number): readonly string[] {
  return WORD_BANK.filter((word) => word.length === length);
}

function pickWord(level: number): string {
  const targetLength = wordLengthForLevel(level);
  const candidates = wordsOfLength(targetLength);
  const pool = candidates.length > 0 ? candidates : WORD_BANK;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * フリック入力(スマホのテンキー風かな入力)でお題の単語を打ち切るリアルタイム・タイピングサバイバル。
 * 行ボタンのタップ/フリックで文字を1つずつ確定し、残り時間(roundTimeRemaining)が
 * 尽きる前に単語全体を打ち切れるかを競う。打ち間違えるたびに残り時間が削られるため、
 * 誤入力の連打はそのまま時間切れに直結する。
 */
export class FlickRushWorld {
  level = 1;
  score = 0;
  lives = START_LIVES;
  isOver = false;

  /** ラウンドが切り替わるたび(クリア/失敗/リセット)に1増える識別子。 */
  roundId = 0;

  word = "";
  cursorIndex = 0;
  roundTimeRemaining = 0;
  roundTimeTotal = 0;
  missCount = 0;

  onRoundCleared: ((event: RoundClearedEvent) => void) | null = null;
  onRoundFailed: ((event: RoundFailedEvent) => void) | null = null;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.level = 1;
    this.score = 0;
    this.lives = START_LIVES;
    this.isOver = false;
    this.generateRound(this.level);
  }

  get nextChar(): string | null {
    return this.word[this.cursorIndex] ?? null;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;
    this.roundTimeRemaining = Math.max(0, this.roundTimeRemaining - deltaSeconds);
    if (this.roundTimeRemaining <= 0) {
      this.failRound();
    }
  }

  /** 行(gyouIndex)ボタンをタップ/フリック(danIndex)した結果を単語の次の文字と照合する。 */
  inputFlick(gyouIndex: number, danIndex: number): InputOutcome {
    if (this.isOver) return "ignored";
    const expected = this.nextChar;
    if (expected === null) return "ignored";

    const inputChar = charAt(gyouIndex, danIndex);
    if (inputChar !== null && inputChar === expected) {
      this.cursorIndex += 1;
      if (this.cursorIndex >= this.word.length) {
        this.clearRound();
      }
      return "correct";
    }

    this.missCount += 1;
    this.roundTimeRemaining = Math.max(0, this.roundTimeRemaining - MISS_TIME_PENALTY_SECONDS);
    if (this.roundTimeRemaining <= 0) {
      this.failRound();
    }
    return "wrong";
  }

  private clearRound(): void {
    const points =
      BASE_CLEAR_POINTS +
      this.word.length * POINTS_PER_CHAR +
      Math.floor(this.roundTimeRemaining) * POINTS_PER_REMAINING_SECOND;
    this.score += points;
    this.onRoundCleared?.({ level: this.level, points });
    this.level += 1;
    this.generateRound(this.level);
  }

  private failRound(): void {
    this.lives -= 1;
    this.onRoundFailed?.({
      level: this.level,
      reason: "timeout",
      livesRemaining: this.lives,
    });
    if (this.lives <= 0) {
      this.isOver = true;
      return;
    }
    this.generateRound(this.level);
  }

  private generateRound(level: number): void {
    this.roundId += 1;
    this.word = pickWord(level);
    this.cursorIndex = 0;
    this.missCount = 0;
    this.roundTimeTotal = perCharSecondsForLevel(level) * this.word.length;
    this.roundTimeRemaining = this.roundTimeTotal;
  }
}

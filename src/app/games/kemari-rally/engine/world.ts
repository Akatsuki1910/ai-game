export type ZoneIndex = 0 | 1 | 2;

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface KickSucceededEvent {
  zone: ZoneIndex;
  combo: number;
  score: number;
}

export interface MissedEvent {
  reason: "wrong-zone" | "timing";
  livesRemaining: number;
}

export interface GameOverEvent {
  score: number;
  bestCombo: number;
}

/** ボールの左右位置(0〜1)から外周の3ゾーン(左/中央/右)のどれに属するかを返す。 */
export function zoneForX(x: number): ZoneIndex {
  if (x < 1 / 3) return 0;
  if (x < 2 / 3) return 1;
  return 2;
}

const DIFFICULTY_CAP_COMBO = 40;

// 序盤(combo=0)の判定窓は意図的に広く作り、実時間で数百ms(操作可能な余裕)を確保する。
// 狭すぎる判定窓は人間の反応速度でもギリギリになり、プロトタイプとして遊びづらくなるため。
const GRAVITY_BASE = 1.0;
const GRAVITY_GROWTH_PER_COMBO = 0.03;
const GRAVITY_MAX = 2.2;

const WINDOW_BASE_HEIGHT = 0.55;
const WINDOW_SHRINK_PER_COMBO = 0.00825;
const WINDOW_MIN_HEIGHT = 0.22;

const KICK_POWER_BASE = 0.95;
const KICK_POWER_GROWTH_PER_COMBO = 0.01;
const KICK_POWER_MAX = 1.3;

const DRIFT_BASE = 0.12;
const DRIFT_GROWTH_PER_COMBO = 0.01;
const DRIFT_MAX = 0.4;

function cappedCombo(combo: number): number {
  return Math.min(combo, DIFFICULTY_CAP_COMBO);
}

/** コンボが伸びるほど重力が強くなり、ボールの滞空時間が短くなる。 */
export function gravityForCombo(combo: number): number {
  return Math.min(GRAVITY_MAX, GRAVITY_BASE + cappedCombo(combo) * GRAVITY_GROWTH_PER_COMBO);
}

/** コンボが伸びるほど、蹴れる判定窓(床からの高さ)が狭くなる。 */
export function kickWindowHeightForCombo(combo: number): number {
  return Math.max(
    WINDOW_MIN_HEIGHT,
    WINDOW_BASE_HEIGHT - cappedCombo(combo) * WINDOW_SHRINK_PER_COMBO,
  );
}

/** コンボが伸びるほど、蹴り上げる力がわずかに強くなる(重力増加を相殺し遊びやすさを保つ)。 */
export function kickPowerForCombo(combo: number): number {
  return Math.min(
    KICK_POWER_MAX,
    KICK_POWER_BASE + cappedCombo(combo) * KICK_POWER_GROWTH_PER_COMBO,
  );
}

/** コンボが伸びるほど、蹴ったあとの左右へのブレ(次に移動すべき幅)が大きくなる。 */
export function driftMagnitudeForCombo(combo: number): number {
  return Math.min(DRIFT_MAX, DRIFT_BASE + cappedCombo(combo) * DRIFT_GROWTH_PER_COMBO);
}

export const FLOOR_Y = 0.92;
export const BALL_MARGIN_X = 0.06;
export const START_LIVES = 3;

const RESPAWN_X = 0.5;
const RESPAWN_Y = 0.18;
const RESPAWN_VY = 0.25;

export interface KemariRallyWorldOptions {
  /** テストで決定的な挙動を作るための注入可能な乱数源。既定は Math.random。 */
  rng?: () => number;
}

/**
 * 蹴鞠(けまり)のリフティングを模した、落ちてくる鞠を3つのゾーン(左/中央/右)
 * から蹴り上げ続けるリアルタイム・リフレックスパズルの純粋ロジック層。
 * React / pixi.js には依存しない。すべての座標は正規化値(0〜1、y=0が上端、
 * y=FLOOR_Yが床)で表し、画面サイズへの写像は描画側(Game.tsx)の責務とする。
 */
export class KemariRallyWorld {
  ball: Ball = { x: RESPAWN_X, y: RESPAWN_Y, vx: 0, vy: RESPAWN_VY };
  lives = START_LIVES;
  score = 0;
  combo = 0;
  bestCombo = 0;
  elapsedSeconds = 0;
  isOver = false;

  private readonly rng: () => number;

  onKickSucceeded: ((event: KickSucceededEvent) => void) | null = null;
  onMissed: ((event: MissedEvent) => void) | null = null;
  onGameOver: ((event: GameOverEvent) => void) | null = null;

  constructor(options: KemariRallyWorldOptions = {}) {
    this.rng = options.rng ?? Math.random;
  }

  reset(): void {
    this.ball = { x: RESPAWN_X, y: RESPAWN_Y, vx: 0, vy: RESPAWN_VY };
    this.lives = START_LIVES;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.elapsedSeconds = 0;
    this.isOver = false;
  }

  /** 現在、蹴って成否判定が成立する高さにボールがあるか(落下中かつ判定窓の中)。 */
  get canKick(): boolean {
    if (this.isOver) return false;
    return this.ball.vy > 0 && this.ball.y >= this.kickWindowTop() && this.ball.y < FLOOR_Y;
  }

  /** 判定窓の上端のy座標。描画側がハイライト表示に使う。 */
  kickWindowTop(): number {
    return FLOOR_Y - kickWindowHeightForCombo(this.combo);
  }

  get currentZone(): ZoneIndex {
    return zoneForX(this.ball.x);
  }

  /**
   * 指定ゾーンを蹴る。判定窓の外でのタップは無視(ペナルティなし)、
   * 判定窓の中でゾーンを外すとミス、合っていれば成功として蹴り上げる。
   */
  attemptKick(zone: ZoneIndex): boolean {
    if (!this.canKick) return false;

    if (zoneForX(this.ball.x) !== zone) {
      this.registerMiss("wrong-zone");
      return false;
    }

    this.combo += 1;
    this.score += 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);

    this.ball.vy = -kickPowerForCombo(this.combo);
    const drift = driftMagnitudeForCombo(this.combo);
    this.ball.vx = (this.rng() * 2 - 1) * drift;

    this.onKickSucceeded?.({ zone, combo: this.combo, score: this.score });
    return true;
  }

  step(deltaSeconds: number): void {
    if (this.isOver || deltaSeconds <= 0) return;

    this.elapsedSeconds += deltaSeconds;

    const gravity = gravityForCombo(this.combo);
    this.ball.vy += gravity * deltaSeconds;
    this.ball.x += this.ball.vx * deltaSeconds;
    this.ball.y += this.ball.vy * deltaSeconds;

    if (this.ball.x < BALL_MARGIN_X) {
      this.ball.x = BALL_MARGIN_X;
      this.ball.vx = Math.abs(this.ball.vx);
    } else if (this.ball.x > 1 - BALL_MARGIN_X) {
      this.ball.x = 1 - BALL_MARGIN_X;
      this.ball.vx = -Math.abs(this.ball.vx);
    }

    if (this.ball.y >= FLOOR_Y) {
      this.ball.y = FLOOR_Y;
      this.registerMiss("timing");
    }
  }

  private registerMiss(reason: MissedEvent["reason"]): void {
    this.combo = 0;
    this.lives -= 1;
    this.onMissed?.({ reason, livesRemaining: this.lives });
    this.ball = { x: RESPAWN_X, y: RESPAWN_Y, vx: 0, vy: RESPAWN_VY };

    if (this.lives <= 0) {
      this.isOver = true;
      this.ball.vy = 0;
      this.onGameOver?.({ score: this.score, bestCombo: this.bestCombo });
    }
  }
}

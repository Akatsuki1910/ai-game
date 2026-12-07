export const MODE_RANGE_MIN = 3;
export const MODE_RANGE_MAX = 7;
export const INITIAL_LIVES = 3;
export const REQUIRED_HOLD_SECONDS = 1;
export const NEUTRAL_MODE = 1;
export const TUNE_CATCHUP_RATE = 10;
export const RELAX_RATE = 1.5;

export interface ResonanceRound {
  readonly roundNumber: number;
  readonly targetNx: number;
  readonly targetNy: number;
  readonly toleranceNx: number;
  readonly toleranceNy: number;
  readonly timeLimitSeconds: number;
  readonly maxMode: number;
}

export interface ResonanceState {
  readonly phase: "playing" | "gameOver";
  readonly round: ResonanceRound;
  readonly nx: number;
  readonly ny: number;
  readonly holdSeconds: number;
  readonly roundTimeRemaining: number;
  readonly lives: number;
  readonly score: number;
}

export interface TuneInput {
  readonly isActive: boolean;
  readonly targetNx: number;
  readonly targetNy: number;
}

export interface ParticleState {
  xNorm: number;
  yNorm: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function lerp(current: number, target: number, rate: number, deltaSeconds: number): number {
  const t = clamp(rate * deltaSeconds, 0, 1);
  return current + (target - current) * t;
}

export function maxModeForRound(roundNumber: number): number {
  return clamp(MODE_RANGE_MIN + Math.floor((roundNumber - 1) / 4), MODE_RANGE_MIN, MODE_RANGE_MAX);
}

export function toleranceForRound(roundNumber: number): number {
  return Math.max(0.22, 0.6 - roundNumber * 0.025);
}

export function timeLimitForRound(roundNumber: number): number {
  return Math.max(4, 9 - roundNumber * 0.3);
}

/** 乱数で次の目標モード(nx, ny)を決めてラウンド定義を作る。 */
export function createRound(roundNumber: number): ResonanceRound {
  const maxMode = maxModeForRound(roundNumber);
  const targetNx = 1 + Math.floor(Math.random() * maxMode);
  const targetNy = 1 + Math.floor(Math.random() * maxMode);
  return {
    roundNumber,
    targetNx,
    targetNy,
    toleranceNx: toleranceForRound(roundNumber),
    toleranceNy: toleranceForRound(roundNumber),
    timeLimitSeconds: timeLimitForRound(roundNumber),
    maxMode,
  };
}

export function createInitialState(): ResonanceState {
  const round = createRound(1);
  return {
    phase: "playing",
    round,
    nx: NEUTRAL_MODE,
    ny: NEUTRAL_MODE,
    holdSeconds: 0,
    roundTimeRemaining: round.timeLimitSeconds,
    lives: INITIAL_LIVES,
    score: 0,
  };
}

function isWithinTolerance(state: ResonanceState): boolean {
  return (
    Math.abs(state.nx - state.round.targetNx) <= state.round.toleranceNx &&
    Math.abs(state.ny - state.round.targetNy) <= state.round.toleranceNy
  );
}

/**
 * 1フレームぶん状態を進める。
 * 指/マウス/キーボードで狙った周波数(nx, ny)へ徐々に追従させ、ターゲット帯に
 * 一定時間収まればラウンド成功、時間切れならライフを失う。入力が無ければ
 * ニュートラル(1, 1)へゆっくり戻る。
 */
export function updateResonanceState(
  state: ResonanceState,
  deltaSeconds: number,
  input: TuneInput,
): ResonanceState {
  if (state.phase === "gameOver") return state;

  const maxMode = state.round.maxMode;
  const chaseNx = input.isActive ? clamp(input.targetNx, 1, maxMode) : NEUTRAL_MODE;
  const chaseNy = input.isActive ? clamp(input.targetNy, 1, maxMode) : NEUTRAL_MODE;
  const rate = input.isActive ? TUNE_CATCHUP_RATE : RELAX_RATE;
  const nx = lerp(state.nx, chaseNx, rate, deltaSeconds);
  const ny = lerp(state.ny, chaseNy, rate, deltaSeconds);

  const tuned: ResonanceState = { ...state, nx, ny };
  const withinTolerance = isWithinTolerance(tuned);
  const holdSeconds = withinTolerance
    ? Math.min(REQUIRED_HOLD_SECONDS, tuned.holdSeconds + deltaSeconds)
    : Math.max(0, tuned.holdSeconds - deltaSeconds * 2);

  if (holdSeconds >= REQUIRED_HOLD_SECONDS) {
    const nextRound = createRound(state.round.roundNumber + 1);
    return {
      phase: "playing",
      round: nextRound,
      nx,
      ny,
      holdSeconds: 0,
      roundTimeRemaining: nextRound.timeLimitSeconds,
      lives: state.lives,
      score: state.score + 100 + state.round.roundNumber * 10,
    };
  }

  const roundTimeRemaining = tuned.roundTimeRemaining - deltaSeconds;
  if (roundTimeRemaining <= 0) {
    const lives = state.lives - 1;
    if (lives <= 0) {
      return { ...tuned, holdSeconds, roundTimeRemaining: 0, lives: 0, phase: "gameOver" };
    }
    const retryRound = createRound(state.round.roundNumber);
    return {
      phase: "playing",
      round: retryRound,
      nx,
      ny,
      holdSeconds: 0,
      roundTimeRemaining: retryRound.timeLimitSeconds,
      lives,
      score: state.score,
    };
  }

  return { ...tuned, holdSeconds, roundTimeRemaining };
}

/**
 * 正方形プレート上の定在波振幅。0になる節線(ノード)に砂が集まる。
 * x, y は 0..1 に正規化した座標。
 */
export function chladniValue(xNorm: number, yNorm: number, nx: number, ny: number): number {
  return (
    Math.sin(Math.PI * ny * xNorm) * Math.sin(Math.PI * nx * yNorm) +
    Math.sin(Math.PI * nx * xNorm) * Math.sin(Math.PI * ny * yNorm)
  );
}

export function createParticles(count: number): ParticleState[] {
  const particles: ParticleState[] = [];
  for (let i = 0; i < count; i++) {
    particles.push({ xNorm: Math.random(), yNorm: Math.random() });
  }
  return particles;
}

/**
 * 各粒子を振幅の絶対値が小さくなる方向(=節線)へ動かす。
 * jitterAmount が大きいほど定まらずランダムに揺れ、0に近いほど綺麗に収束する。
 */
export function stepParticlesTowardNodes(
  particles: readonly ParticleState[],
  nx: number,
  ny: number,
  deltaSeconds: number,
  jitterAmount: number,
  randomFn: () => number = Math.random,
): void {
  const speed = 0.35;
  const eps = 0.01;
  for (const particle of particles) {
    const v0 = chladniValue(particle.xNorm, particle.yNorm, nx, ny);
    const vx = chladniValue(particle.xNorm + eps, particle.yNorm, nx, ny);
    const vy = chladniValue(particle.xNorm, particle.yNorm + eps, nx, ny);
    const gradX = (vx - v0) / eps;
    const gradY = (vy - v0) / eps;
    const gradLength = Math.hypot(gradX, gradY) || 1;
    const direction = v0 >= 0 ? -1 : 1;

    particle.xNorm = clamp(
      particle.xNorm +
        ((direction * gradX) / gradLength) * speed * deltaSeconds +
        (randomFn() - 0.5) * jitterAmount * deltaSeconds,
      0,
      1,
    );
    particle.yNorm = clamp(
      particle.yNorm +
        ((direction * gradY) / gradLength) * speed * deltaSeconds +
        (randomFn() - 0.5) * jitterAmount * deltaSeconds,
      0,
      1,
    );
  }
}

export interface Coord3 {
  x: number;
  y: number;
  z: number;
}

export interface RoundStartedEvent {
  round: number;
  width: number;
  depth: number;
  height: number;
  timeLimit: number;
}

export interface RoundResult {
  round: number;
  matchRatio: number;
  passed: boolean;
  points: number;
}

export interface GameOverEvent {
  round: number;
  score: number;
}

const INITIAL_LIVES = 3;

const BASE_WIDTH = 3;
const BASE_HEIGHT = 4;
const MAX_WIDTH = 6;
const MAX_HEIGHT = 7;
/** この数ラウンドごとに氷塊のサイズが一回り大きくなる。 */
const GRID_GROWTH_EVERY_ROUNDS = 2;

const TIME_START_SECONDS = 32;
const TIME_MIN_SECONDS = 16;
const TIME_DECAY_PER_ROUND = 1.6;

/** 目標の彫刻が占めるボクセル数の割合。0.72(PASS_THRESHOLD)より必ず低く保つことで、
 * 何も彫らずに仕上げると必ず失敗する(=放置していれば必ずゲームオーバーに向かう)ようにしている。 */
export const FILL_RATIO_MIN = 0.35;
export const FILL_RATIO_MAX = 0.5;

export const PASS_THRESHOLD = 0.72;

const SCORE_BASE = 100;
const SCORE_GROWTH_PER_ROUND = 8;

export function coordToIndex(coord: Coord3, width: number, depth: number): number {
  return (coord.y * depth + coord.z) * width + coord.x;
}

export function indexToCoord(index: number, width: number, depth: number): Coord3 {
  const x = index % width;
  const z = Math.floor(index / width) % depth;
  const y = Math.floor(index / (width * depth));
  return { x, y, z };
}

const NEIGHBOR_DELTAS: readonly Coord3[] = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
];

function neighborIndices(coord: Coord3, width: number, depth: number, height: number): number[] {
  const result: number[] = [];
  for (const delta of NEIGHBOR_DELTAS) {
    const nx = coord.x + delta.x;
    const ny = coord.y + delta.y;
    const nz = coord.z + delta.z;
    if (nx < 0 || nx >= width || ny < 0 || ny >= height || nz < 0 || nz >= depth) continue;
    result.push(coordToIndex({ x: nx, y: ny, z: nz }, width, depth));
  }
  return result;
}

/** -π〜π に正規化する。長時間ドラッグし続けても値が発散しないようにするため。 */
function wrapAngle(angle: number): number {
  let wrapped = angle % (Math.PI * 2);
  if (wrapped > Math.PI) wrapped -= Math.PI * 2;
  if (wrapped < -Math.PI) wrapped += Math.PI * 2;
  return wrapped;
}

/** ピッチ(X軸回転)の可動範囲。90度に近づくと氷塊がほぼ真上から見た線状になり彫りにくくなるため制限する。 */
export const PITCH_LIMIT_RADIANS = Math.PI / 2.4;

/**
 * 氷塊からガイド(目標のボクセル配置)以外を彫り落とすリアルタイム3D彫刻パズルの
 * 純粋ロジック層。React / three.js には一切依存しない。
 */
export class YukiCarveWorld {
  round = 1;
  score = 0;
  lives = INITIAL_LIVES;
  isOver = false;
  yaw = 0;
  pitch = 0;

  width = BASE_WIDTH;
  depth = BASE_WIDTH;
  height = BASE_HEIGHT;
  timeRemaining = TIME_START_SECONDS;
  voxels: boolean[] = [];
  targetMask: boolean[] = [];
  lastResult: RoundResult | null = null;

  onRoundStarted: ((event: RoundStartedEvent) => void) | null = null;
  onRoundFinished: ((event: RoundResult) => void) | null = null;
  onGameOver: ((event: GameOverEvent) => void) | null = null;

  private readonly randomFn: () => number;

  constructor(randomFn: () => number = Math.random) {
    this.randomFn = randomFn;
    this.reset();
  }

  reset(): void {
    this.score = 0;
    this.lives = INITIAL_LIVES;
    this.isOver = false;
    this.yaw = 0;
    this.pitch = 0;
    this.lastResult = null;
    this.startRound(1);
  }

  /** ドラッグ量/キー入力量からの連続的な回転入力。 */
  rotateBy(deltaYaw: number, deltaPitch: number): void {
    if (this.isOver) return;
    this.yaw = wrapAngle(this.yaw + deltaYaw);
    this.pitch = Math.min(
      PITCH_LIMIT_RADIANS,
      Math.max(-PITCH_LIMIT_RADIANS, this.pitch + deltaPitch),
    );
  }

  indexAt(x: number, y: number, z: number): number {
    return coordToIndex({ x, y, z }, this.width, this.depth);
  }

  /** 指定したボクセルを彫り落とす(すでに無ければ何もしない)。 */
  removeVoxelAt(index: number): void {
    if (this.isOver) return;
    if (index < 0 || index >= this.voxels.length) return;
    this.voxels[index] = false;
  }

  /** 現在の氷塊が目標とどれだけ一致しているか(0〜1)。 */
  computeMatchRatio(): number {
    if (this.voxels.length === 0) return 0;
    let correct = 0;
    for (let i = 0; i < this.voxels.length; i++) {
      if (this.voxels[i] === this.targetMask[i]) correct++;
    }
    return correct / this.voxels.length;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;
    this.timeRemaining = Math.max(0, this.timeRemaining - deltaSeconds);
    if (this.timeRemaining <= 0) {
      this.finishAttempt();
    }
  }

  /** 今の氷塊を完成として仕上げる。制限時間切れでも明示的な「仕上げる」操作でも呼ばれる。 */
  finishAttempt(): RoundResult {
    if (this.isOver) {
      return this.lastResult ?? { round: this.round, matchRatio: 0, passed: false, points: 0 };
    }

    const matchRatio = this.computeMatchRatio();
    const passed = matchRatio >= PASS_THRESHOLD;
    const points = passed
      ? Math.round(matchRatio * (SCORE_BASE + (this.round - 1) * SCORE_GROWTH_PER_ROUND))
      : 0;
    const result: RoundResult = { round: this.round, matchRatio, passed, points };
    this.lastResult = result;
    this.score += points;
    this.onRoundFinished?.(result);

    if (!passed) {
      this.lives -= 1;
      if (this.lives <= 0) {
        this.lives = 0;
        this.isOver = true;
        this.onGameOver?.({ round: this.round, score: this.score });
        return result;
      }
    }

    this.startRound(this.round + 1);
    return result;
  }

  private startRound(round: number): void {
    this.round = round;
    const sizeStep = Math.floor((round - 1) / GRID_GROWTH_EVERY_ROUNDS);
    this.width = Math.min(MAX_WIDTH, BASE_WIDTH + sizeStep);
    this.depth = this.width;
    this.height = Math.min(MAX_HEIGHT, BASE_HEIGHT + sizeStep);
    this.timeRemaining = Math.max(
      TIME_MIN_SECONDS,
      TIME_START_SECONDS - (round - 1) * TIME_DECAY_PER_ROUND,
    );
    this.voxels = new Array(this.width * this.depth * this.height).fill(true);
    this.targetMask = this.generateTargetMask();
    this.onRoundStarted?.({
      round: this.round,
      width: this.width,
      depth: this.depth,
      height: this.height,
      timeLimit: this.timeRemaining,
    });
  }

  /** 中心の床から上方向へランダムウォークで育てる、連結した塊状の目標形状を作る。 */
  private generateTargetMask(): boolean[] {
    const total = this.width * this.depth * this.height;
    const mask = new Array<boolean>(total).fill(false);
    const fillTarget = Math.max(
      4,
      Math.round(total * (FILL_RATIO_MIN + this.randomFn() * (FILL_RATIO_MAX - FILL_RATIO_MIN))),
    );

    const start = this.indexAt(Math.floor(this.width / 2), 0, Math.floor(this.depth / 2));
    mask[start] = true;
    const frontier = [start];
    let filled = 1;
    let guard = 0;

    while (filled < fillTarget && frontier.length > 0 && guard < total * 20) {
      guard++;
      const pickAt = Math.min(frontier.length - 1, Math.floor(this.randomFn() * frontier.length));
      const current = frontier[pickAt];
      const coord = indexToCoord(current, this.width, this.depth);
      const candidates = neighborIndices(coord, this.width, this.depth, this.height).filter(
        (candidate) => !mask[candidate],
      );
      if (candidates.length === 0) {
        frontier.splice(pickAt, 1);
        continue;
      }
      const next =
        candidates[
          Math.min(candidates.length - 1, Math.floor(this.randomFn() * candidates.length))
        ];
      mask[next] = true;
      filled++;
      frontier.push(next);
    }

    return mask;
  }
}

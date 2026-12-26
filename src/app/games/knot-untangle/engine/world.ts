export interface RoundClearedEvent {
  round: number;
  score: number;
}

export interface RoundFailedEvent {
  round: number;
  livesRemaining: number;
}

export interface NodeState {
  readonly id: number;
  x: number;
  y: number;
}

export type EdgeState = readonly [number, number];

/** ノード座標は正規化された [0,1] の平面上で管理する。描画側が実ピクセルへ変換する。 */
export const NODE_MARGIN = 0.12;
/** ドラッグでノードを掴める当たり判定半径(正規化座標系)。 */
export const NODE_PICK_RADIUS = 0.075;
/** 散らばせる際にノード同士が近づきすぎないようにする最小距離。 */
const MIN_NODE_DISTANCE = 0.16;

const BASE_NODE_COUNT = 5;
const NODE_GROWTH_EVERY_ROUNDS = 2;
const MAX_NODE_COUNT = 9;

const BASE_EXTRA_CHORDS = 1;
const EXTRA_CHORD_GROWTH_EVERY_ROUNDS = 3;
const MAX_EXTRA_CHORDS = 4;

const BASE_ROUND_TIME = 22;
const ROUND_TIME_SHRINK_PER_ROUND = 0.7;
const MIN_ROUND_TIME = 11;

export const START_LIVES = 3;
const ROUND_CLEAR_BASE_SCORE = 150;
const ROUND_CLEAR_SCORE_PER_ROUND = 20;
const TIME_BONUS_MULTIPLIER = 9;

const SCRAMBLE_PLACEMENT_ATTEMPTS = 60;
const SCRAMBLE_RETRY_ATTEMPTS = 20;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function nodeCountForRound(round: number): number {
  const extra = Math.floor((round - 1) / NODE_GROWTH_EVERY_ROUNDS);
  return Math.min(MAX_NODE_COUNT, BASE_NODE_COUNT + extra);
}

function extraChordCountForRound(round: number): number {
  const extra = Math.floor((round - 1) / EXTRA_CHORD_GROWTH_EVERY_ROUNDS);
  return Math.min(MAX_EXTRA_CHORDS, BASE_EXTRA_CHORDS + extra);
}

function roundTimeForRound(round: number): number {
  return Math.max(MIN_ROUND_TIME, BASE_ROUND_TIME - (round - 1) * ROUND_TIME_SHRINK_PER_ROUND);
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

/**
 * ノード x が、円環順序(0..n-1)上で a から b へ時計回りに進んだときの
 * 開区間 (a, b) に含まれるかどうかを判定する。
 */
function isBetweenCyclic(x: number, a: number, b: number, nodeCount: number): boolean {
  let i = (a + 1) % nodeCount;
  while (i !== b) {
    if (i === x) return true;
    i = (i + 1) % nodeCount;
  }
  return false;
}

/**
 * 円環順序(凸多角形)上に頂点を並べたと仮定したとき、2本の弦(辺)が交差するかどうかを判定する。
 * 実座標ではなく頂点インデックスの円環順序だけで判定できるため、平面グラフの生成に使える。
 */
function chordsCrossOnCircle(nodeCount: number, edgeA: EdgeState, edgeB: EdgeState): boolean {
  const [a, b] = edgeA;
  const [c, d] = edgeB;
  if (a === c || a === d || b === c || b === d) return false;
  const cBetween = isBetweenCyclic(c, a, b, nodeCount);
  const dBetween = isBetweenCyclic(d, a, b, nodeCount);
  return cBetween !== dBetween;
}

/**
 * 円環順序の頂点を外周サイクルで繋ぎ、交差しない弦(対角線)を追加した平面グラフを作る。
 * 円環どおりに頂点を並べれば交差ゼロになることが構造的に保証されるため、
 * どれだけ座標を散らかしても必ず解ける状態からスタートできる。
 */
function generatePlanarEdges(nodeCount: number, extraChordCount: number): EdgeState[] {
  const edges: EdgeState[] = [];
  for (let i = 0; i < nodeCount; i++) {
    edges.push([i, (i + 1) % nodeCount]);
  }

  const candidates: EdgeState[] = [];
  for (let i = 0; i < nodeCount; i++) {
    for (let j = i + 1; j < nodeCount; j++) {
      const gap = Math.min(j - i, nodeCount - (j - i));
      if (gap <= 1) continue; // 既にサイクルの辺(隣接)
      candidates.push([i, j]);
    }
  }

  for (const candidate of shuffled(candidates)) {
    if (edges.length - nodeCount >= extraChordCount) break;
    const crossesExisting = edges.some((existing) =>
      chordsCrossOnCircle(nodeCount, existing, candidate),
    );
    if (!crossesExisting) edges.push(candidate);
  }

  return edges;
}

function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function scatterNodes(nodeCount: number): NodeState[] {
  const nodes: NodeState[] = [];
  for (let id = 0; id < nodeCount; id++) {
    let x = 0.5;
    let y = 0.5;
    for (let attempt = 0; attempt < SCRAMBLE_PLACEMENT_ATTEMPTS; attempt++) {
      const candidateX = NODE_MARGIN + Math.random() * (1 - NODE_MARGIN * 2);
      const candidateY = NODE_MARGIN + Math.random() * (1 - NODE_MARGIN * 2);
      const tooClose = nodes.some(
        (placed) => distance(placed.x, placed.y, candidateX, candidateY) < MIN_NODE_DISTANCE,
      );
      x = candidateX;
      y = candidateY;
      if (!tooClose) break;
    }
    nodes.push({ id, x, y });
  }
  return nodes;
}

/** 線分 a-b と c-d が端点を共有せず厳密に交差しているかどうか。 */
function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segmentsIntersect(a: NodeState, b: NodeState, c: NodeState, d: NodeState): boolean {
  const o1 = orient(a.x, a.y, b.x, b.y, c.x, c.y);
  const o2 = orient(a.x, a.y, b.x, b.y, d.x, d.y);
  const o3 = orient(c.x, c.y, d.x, d.y, a.x, a.y);
  const o4 = orient(c.x, c.y, d.x, d.y, b.x, b.y);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

interface CrossingAnalysis {
  pairCount: number;
  edgeHasCrossing: boolean[];
}

/**
 * Knot Untangle のゲームロジック。頂点をサイクル+対角線で結んだ平面グラフを
 * ランダムに散らかした状態から始める。プレイヤーはノードをドラッグして、
 * 辺の交差(crossingCount)がゼロになるよう並べ替える。交差を解消しきれば
 * ラウンドクリア、制限時間切れが続くとライフを失い、尽きるとゲームオーバー。
 */
export class KnotUntangleWorld {
  round = 1;
  lives = START_LIVES;
  score = 0;
  isOver = false;

  nodes: NodeState[] = [];
  edges: EdgeState[] = [];
  draggingNodeId: number | null = null;

  roundTimeLimit = BASE_ROUND_TIME;
  timeRemaining = BASE_ROUND_TIME;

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

  private getCrossingAnalysis(): CrossingAnalysis {
    const edgeHasCrossing = new Array(this.edges.length).fill(false) as boolean[];
    let pairCount = 0;
    for (let i = 0; i < this.edges.length; i++) {
      for (let j = i + 1; j < this.edges.length; j++) {
        const edgeA = this.edges[i];
        const edgeB = this.edges[j];
        if (!edgeA || !edgeB) continue;
        const [a1, a2] = edgeA;
        const [b1, b2] = edgeB;
        if (a1 === b1 || a1 === b2 || a2 === b1 || a2 === b2) continue;
        const nodeA1 = this.nodes[a1];
        const nodeA2 = this.nodes[a2];
        const nodeB1 = this.nodes[b1];
        const nodeB2 = this.nodes[b2];
        if (!nodeA1 || !nodeA2 || !nodeB1 || !nodeB2) continue;
        if (segmentsIntersect(nodeA1, nodeA2, nodeB1, nodeB2)) {
          pairCount += 1;
          edgeHasCrossing[i] = true;
          edgeHasCrossing[j] = true;
        }
      }
    }
    return { pairCount, edgeHasCrossing };
  }

  get crossingCount(): number {
    return this.getCrossingAnalysis().pairCount;
  }

  get edgeCrossingFlags(): boolean[] {
    return this.getCrossingAnalysis().edgeHasCrossing;
  }

  get isSolved(): boolean {
    return this.crossingCount === 0;
  }

  /** 正規化座標(x, y)の近くにあるノードを探す。見つからなければ null。 */
  pickNode(x: number, y: number): number | null {
    let bestId: number | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const node of this.nodes) {
      const dist = distance(node.x, node.y, x, y);
      if (dist <= NODE_PICK_RADIUS && dist < bestDistance) {
        bestDistance = dist;
        bestId = node.id;
      }
    }
    return bestId;
  }

  beginDrag(nodeId: number): void {
    if (this.isOver) return;
    if (!this.nodes.some((node) => node.id === nodeId)) return;
    this.draggingNodeId = nodeId;
  }

  dragTo(x: number, y: number): void {
    if (this.isOver || this.draggingNodeId === null) return;
    const node = this.nodes.find((candidate) => candidate.id === this.draggingNodeId);
    if (!node) return;
    node.x = clamp(x, NODE_MARGIN, 1 - NODE_MARGIN);
    node.y = clamp(y, NODE_MARGIN, 1 - NODE_MARGIN);
  }

  endDrag(): void {
    this.draggingNodeId = null;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    this.timeRemaining = Math.max(0, this.timeRemaining - deltaSeconds);

    if (this.isSolved) {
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
    const nodeCount = nodeCountForRound(this.round);
    const extraChordCount = extraChordCountForRound(this.round);
    this.edges = generatePlanarEdges(nodeCount, extraChordCount);
    this.draggingNodeId = null;

    let nodes = scatterNodes(nodeCount);
    this.nodes = nodes;
    for (let attempt = 0; attempt < SCRAMBLE_RETRY_ATTEMPTS && this.isSolved; attempt++) {
      nodes = scatterNodes(nodeCount);
      this.nodes = nodes;
    }

    this.roundTimeLimit = roundTimeForRound(this.round);
    this.timeRemaining = this.roundTimeLimit;
  }
}
